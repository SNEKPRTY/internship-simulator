/**
 * Compiles the ground floor: `node plans/bake.ts <EnvironmentBuilder V2 folder>`.
 *
 * EnvironmentBuilder turns the plan and its dressing into meshes. This then works out how the visible lamps light
 * every corner, with two bounces, and packs the result into public/office/rooms.bin. The game only has to draw it.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { beyond, beyondSector } from './beyond.ts'
import floorPlan from './ground-floor.json' with { type: 'json' }
import { catalogue, lamps } from './dressing.ts'
import { findCovered, gather, lightDirectly, makeTracer, spreadLight, type Mesh } from './trace.ts'

type Vector = [number, number, number]
type Group = { finish: string, tint: number, opacity: number, emissive: number, triOffset: number, triCount: number }
type Quad = { role: string, verts: Vector[], normal: Vector, material: string, tint: number }

const longestEdge = 0.6
const finestFloor = 0.25
/** Light barely changes across a thin strip, so strips are split less. */
const thinEdge = 1.8
const thin = 0.16
const [folder] = process.argv.slice(2)

/** Which procedural texture each finish uses in the game. */
const looks: Record<string, string> = {
  concrete: 'concrete', tile: 'tile', fabric: 'fabric', plaster: 'plaster', wood: 'wood', steel: 'steel', shutter: 'brushed',
  chrome: 'steel', brass: 'steel', iron: 'paint', rubber: 'paint', enamel: 'paint', glass: 'glass', emissive: 'glow',
}

const minus = (to: Vector, from: Vector): Vector => [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
const cross = (u: Vector, v: Vector): Vector => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
const cornerOf = (list: Float32Array, index: number): Vector => [list[index * 3]!, list[index * 3 + 1]!, list[index * 3 + 2]!]

/** The room a triangle is seen from, so the game can hide a room that nobody can see. */
function roomAt(corners: Vector[], normals: Vector[]): string {
  // A little in front of its face, because two rooms share the plane of one wall.
  const [x, z] = [0, 2].map(axis => corners.reduce((sum, corner, i) => sum + corner[axis]! + normals[i]![axis]! * 0.02, 0) / 3) as [number, number]
  if (z < 0) return beyond.room
  // The backs of the outer walls lie just past the plan.
  const isInside = ({ loop }: (typeof floorPlan.sectors)[number]) =>
    Math.min(x, 26) <= Math.max(...loop.map(([at]) => at!)) && Math.min(z, 24) <= Math.max(...loop.map(([, at]) => at!))
  return (floorPlan.sectors.find(isInside) ?? floorPlan.sectors.at(-1)!).id
}

/** The lines between the rooms of every floor: an axis, and where it is crossed. */
const roomSeams = [[0, 14], [2, 12]] as const

/** Collects triangles, splitting long ones so light can change along them. */
class Shape {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly tints: number[] = []
  readonly parts = new Map<string, number[]>()
  private known = new Map<string, number>()

  private corner(p: Vector, n: Vector, tint: number, strength: number) {
    const key = [...p.map(v => Math.round(v * 5000)), ...n.map(v => Math.round(v * 100)), tint, strength].join()
    const found = this.known.get(key)
    if (found !== undefined) return found
    const index = this.positions.length / 3
    this.positions.push(...p); this.normals.push(...n)
    this.tints.push(tint >> 16 & 255, tint >> 8 & 255, tint & 255, Math.round(strength * 255))
    this.known.set(key, index)
    return index
  }

  add(look: string, corners: Vector[], normals: Vector[], tint: number, strength: number, edge = longestEdge) {
    // Cut whatever runs from one room into the next, such as a door frame. Otherwise it frays when one of the rooms is hidden.
    for (const [axis, at] of roomSeams) {
      const sides = corners.map(corner => corner[axis] - at)
      if (Math.min(...sides) > -0.002 || Math.max(...sides) < 0.002) continue
      for (const side of [1, -1]) {
        const piece = corners.flatMap((corner, i): { corner: Vector, normal: Vector }[] => {
          const next = (i + 1) % 3, [here, there] = [sides[i]!, sides[next]!]
          const kept = here * side >= 0 ? [{ corner, normal: normals[i]! }] : []
          if (here * there >= 0) return kept
          const along = here / (here - there)
          const between = (from: Vector, to: Vector) => from.map((v, each) => v + (to[each]! - v) * along) as Vector
          const cut = between(corner, corners[next]!)
          cut[axis] = at
          return [...kept, { corner: cut, normal: between(normals[i]!, normals[next]!) }]
        })
        for (let next = 1; next + 1 < piece.length; next++) {
          const three = [piece[0]!, piece[next]!, piece[next + 1]!]
          this.add(look, three.map(({ corner }) => corner), three.map(({ normal }) => normal), tint, strength, edge)
        }
      }
      return
    }
    const lengths = [0, 1, 2].map(i => Math.hypot(...corners[i]!.map((v, axis) => v - corners[(i + 1) % 3]![axis]!)))
    const longest = lengths.indexOf(Math.max(...lengths))
    const [p, q, r] = corners as [Vector, Vector, Vector]
    const area = Math.hypot(...cross(minus(q, p), minus(r, p)))
    if (lengths[longest]! > (area / lengths[longest]! < thin ? thinEdge : edge)) {
      const [a, b, c] = [longest, (longest + 1) % 3, (longest + 2) % 3]
      const half = corners[a]!.map((v, axis) => (v + corners[b]![axis]!) / 2) as Vector
      const mixed = normals[a]!.map((v, axis) => v + normals[b]![axis]!)
      const size = Math.hypot(...mixed) || 1
      const between = mixed.map(v => v / size) as Vector
      this.add(look, [corners[a]!, half, corners[c]!], [normals[a]!, between, normals[c]!], tint, strength, edge)
      this.add(look, [half, corners[b]!, corners[c]!], [between, normals[b]!, normals[c]!], tint, strength, edge)
      return
    }
    const key = `${roomAt(corners, normals)} ${look}`
    const part = this.parts.get(key) ?? []
    this.parts.set(key, part)
    part.push(...corners.map((corner, i) => this.corner(corner, normals[i]!, tint, strength)))
  }
}

async function readBuild(build: string): Promise<Shape> {
  const shape = new Shape()
  const { quads, tris } = JSON.parse(readFileSync(join(build, 'surfaces.json'), 'utf8')) as { quads: Quad[], tris: Quad[] }
  for (const { role, verts, normal, material, tint } of [...quads, ...tris]) {
    // The dressing draws its own panes and frames.
    if (role === 'portal-mid' || material === 'glass') continue
    const faces = verts.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]]
    for (const face of faces) {
      const corners = face.map(i => verts[i]!)
      const [a, b, c] = corners as [Vector, Vector, Vector]
      const facing = cross(minus(b, a), minus(c, a)).reduce((sum, value, axis) => sum + value * normal[axis]!, 0)
      if (facing < 0) corners.reverse()
      const look = role === 'floor' && material === 'concrete' ? 'screed' : looks[material]!
      shape.add(look, corners, [normal, normal, normal], tint, 0, role === 'floor' ? finestFloor : longestEdge)
    }
  }
  const codec = await import(pathToFileURL(join(resolve(folder!), 'src/anatomy/mesh-codec.ts')).href) as
    { decodeAnatomyPack(bytes: Uint8Array): { positions: Float32Array, normals: Float32Array, indices: Uint32Array, groups: Group[] } }
  const pack = codec.decodeAnatomyPack(new Uint8Array(readFileSync(join(build, 'anatomy.bin'))))
  for (const { finish, tint, opacity, emissive, triOffset, triCount } of pack.groups)
    for (let tri = triOffset; tri < triOffset + triCount; tri++) {
      const face = [0, 1, 2].map(i => pack.indices[tri * 3 + i]!)
      shape.add(looks[finish]!, face.map(i => cornerOf(pack.positions, i)), face.map(i => cornerOf(pack.normals, i)), tint, finish === 'glass' ? opacity : emissive)
    }
  return shape
}

const plus = (left: Float32Array, right: Float32Array) => left.map((value, index) => value + right[index]!)

type Job = { mesh: Mesh, pass: number, from: number, to: number, light: Float32Array }

async function share(mesh: Mesh, pass: number, light: Float32Array): Promise<Float32Array> {
  const count = mesh.positions.length / 3, workers = availableParallelism()
  const parts = await Promise.all(Array.from({ length: workers }, (_, index) => new Promise<Float32Array>((done, fail) => {
    const job: Job = { mesh, pass, light, from: Math.floor(count * index / workers), to: Math.floor(count * (index + 1) / workers) }
    new Worker(new URL(import.meta.url), { workerData: job, argv: process.argv.slice(2) }).once('message', done).once('error', fail)
  })))
  const all = new Float32Array(count * 3)
  let offset = 0
  for (const part of parts) { all.set(part, offset); offset += part.length }
  return all
}

/** Everything that changes the picture. A test compares it, so a changed plan cannot ship with an old bake. */
export const sourceHash = () => createHash('sha256').update(readFileSync(new URL('./ground-floor.json', import.meta.url)))
  .update(JSON.stringify(catalogue)).update(JSON.stringify(lamps)).update(JSON.stringify(beyondSector)).digest('hex')

async function main() {
  if (!folder) throw new Error('Use: node plans/bake.ts <EnvironmentBuilder V2 folder>')
  const work = mkdtempSync(join(tmpdir(), 'ground-floor-'))
  const [blueprints, build] = [join(work, 'blueprints'), join(work, 'build')]
  mkdirSync(blueprints)
  writeFileSync(join(blueprints, 'manifest.json'), JSON.stringify({ version: 1, replacedAssemblyPatterns: [], palette: {}, catalogs: ['rooms.json'], prefabs: [] }))
  writeFileSync(join(blueprints, 'rooms.json'), JSON.stringify(catalogue))
  // The dressing draws every piece in detail. With the plain blocks left in, the builder would remove any detailed face
  // that lies flush with one, such as a table top.
  const plan = join(work, 'plan.json')
  const { windows, ...full } = JSON.parse(readFileSync(new URL('./ground-floor.json', import.meta.url), 'utf8')) as
    { windows: object[], sectors: object[], portals: object[] }
  const view = {
    id: 'beyond-glass', kind: 'window', from: beyond.room, to: 'beyond', a: [beyond.window.x0, 0], b: [beyond.window.x1, 0],
    sill: beyond.window.sill, height: beyond.window.top - beyond.window.sill,
  }
  writeFileSync(plan, JSON.stringify({
    ...full, pieces: [], sectors: [...full.sectors, beyondSector],
    portals: [...full.portals, ...windows, view],
  }))
  execFileSync(process.execPath, [join(resolve(folder), 'tools/build.ts'), build, plan, '--anatomy', blueprints], { stdio: 'inherit' })
  const shape = await readBuild(build)
  rmSync(work, { recursive: true })

  const parts = [...shape.parts].toSorted(([left], [right]) => (left < right ? -1 : 1))
  const indices = new Uint32Array(parts.reduce((sum, [, part]) => sum + part.length, 0))
  const groups: { room: string, look: string, start: number, count: number }[] = []
  let start = 0
  for (const [key, part] of parts) {
    const [room, look] = key.split(' ') as [string, string]
    indices.set(part, start)
    groups.push({ room, look, start, count: part.length })
    start += part.length
  }
  const mesh: Mesh = {
    positions: new Float32Array(shape.positions), normals: new Float32Array(shape.normals), tints: new Uint8Array(shape.tints), indices, lamps,
    // Light passes through glass, and a lamp must not shade itself.
    through: groups.filter(({ look }) => look === 'glass' || look === 'glow').map(({ start: from, count }) => [from / 3, (from + count) / 3]),
  }
  const covered = findCovered(mesh, makeTracer(mesh))
  const direct = await share(mesh, 0, new Float32Array())
  spreadLight(mesh, covered, direct)
  const once = plus(direct, await share(mesh, 1, direct))
  spreadLight(mesh, covered, once)
  const light = plus(direct, await share(mesh, 1, once))
  spreadLight(mesh, covered, light)

  const vertices = mesh.positions.length / 3
  // A square root keeps the dark corners smooth in eight bits. The game squares it again.
  const brightest = 4
  const packedLight = new Uint8Array(vertices * 4)
  for (let i = 0; i < vertices; i++) for (let c = 0; c < 3; c++) packedLight[i * 4 + c] = Math.round(Math.sqrt(Math.min(1, light[i * 3 + c]! / brightest)) * 255)
  const packedNormals = new Int8Array(vertices * 4)
  for (let i = 0; i < vertices; i++) for (let c = 0; c < 3; c++) packedNormals[i * 4 + c] = Math.round(mesh.normals[i * 3 + c]! * 127)
  const text = JSON.stringify({ version: 2, source: sourceHash(), vertices, indices: indices.length, brightest, groups, lamps })
  const header = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  const bytes = Buffer.concat([size, header, ...[mesh.positions, packedNormals, mesh.tints, packedLight, indices].map(part => Buffer.from(part.buffer))])
  writeFileSync(new URL('../public/office/rooms.bin', import.meta.url), bytes)
  console.log(`${vertices} corners, ${indices.length / 3} triangles, ${groups.length} materials, ${(bytes.length / 1e6).toFixed(1)} MB`)
}

if (!isMainThread && workerData) {
  const { mesh, pass, from, to, light } = workerData as Job
  const tracer = makeTracer(mesh)
  const found = pass ? gather(mesh, tracer, light, from, to) : lightDirectly(mesh, tracer, from, to)
  parentPort!.postMessage(found, [found.buffer as ArrayBuffer])
} else if (process.argv[1] === new URL(import.meta.url).pathname) await main()

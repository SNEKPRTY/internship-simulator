/**
 * Compiles the building: `node plans/bake.ts <EnvironmentBuilder V2 folder>`.
 *
 * EnvironmentBuilder turns the plan and its dressing into meshes. This then works out how the visible lamps light
 * every corner, with two bounces, and packs the result into one file for each part of the building in public/office/. The game only has to draw it.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { corridor, sameRoom } from './beyond.ts'
import { catalogue, lamps } from './dressing.ts'
import { builderPlan, cutOpenings, flights, openings, overLobby, sectorOf, tiles } from './shell.ts'
import { findCovered, gather, lightDirectly, makeTracer, spreadLight, type Mesh } from './trace.ts'

type Vector = [number, number, number]
type Group = { finish: string, tint: number, opacity: number, emissive: number, triOffset: number, triCount: number }
type Quad = { role: string, verts: Vector[], normal: Vector, material: string, tint: number }

const longestEdge = 0.6
const finestFloor = 0.25
/** Light barely changes across a thin strip, so strips are split less. */
const thinEdge = 1.8
const thin = 0.16
const wide = 1.2
const [folder] = process.argv.slice(2)

/** Which procedural texture each finish uses in the game. */
const looks: Record<string, string> = {
  concrete: 'concrete', tile: 'tile', fabric: 'fabric', plaster: 'plaster', wood: 'wood', steel: 'steel', shutter: 'brushed',
  chrome: 'steel', brass: 'steel', iron: 'paint', rubber: 'paint', enamel: 'paint', glass: 'glass', emissive: 'glow',
}

const minus = (to: Vector, from: Vector): Vector => [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
const cross = (u: Vector, v: Vector): Vector => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
const cornerOf = (list: Float32Array, index: number): Vector => [list[index * 3]!, list[index * 3 + 1]!, list[index * 3 + 2]!]

/** How far a point is above the slope that runs through the steps of a flight, between their tops and their underside. */
const aboveSteps = ({ x0, x1, lower, higher }: typeof flights[number], [x, y]: Vector) =>
  y - lower.floor - (x - x0) / (x1 - x0) * (higher.floor - lower.floor) + 0.1

/** The room a triangle is seen from, so the game can hide a room that nobody can see. */
function roomAt(corners: Vector[], normals: Vector[]): string {
  // A little in front of its face, because two rooms can share the plane of one wall.
  const [x, y, z] = [0, 1, 2].map(axis => corners.reduce((sum, corner, i) => sum + corner[axis]! + normals[i]![axis]! * 0.02, 0) / 3) as Vector
  const isEast = x > 14, isSouth = z > 12
  if (z < 0 && y > 0 && y < corridor.ceiling + 0.3 && isEast) return corridor.room
  if (z > 24.2) return sameRoom.room
  // The upper half of a flight is seen from the room above, and stays when the floor below is not even loaded.
  // What is under its steps is seen from the room below, and stays when the floor above is not loaded.
  const flight = flights.find(each => {
    const { x0, x1, z0, z1, lower, higher } = each
    return x > (x0 + x1) / 2 - 0.1 && x < x1 && z > z0 && z < z1
      && y > (lower.floor + higher.floor) / 2 - 0.35 && y < higher.floor + 0.03 && aboveSteps(each, [x, y, z]) > 0
  })
  if (flight) return flight.higher.id
  if (y < sectorOf('B1').ceiling + 0.6) return isEast ? isSouth ? 'B4' : 'B2' : isSouth ? 'B3' : 'B1'
  // The space over the lobby is part of it.
  if (y < sectorOf('U1').floor - 0.25 || (!isEast && z < overLobby.z1 - 0.1)) return isEast ? isSouth ? 'G4' : 'G2' : isSouth ? 'G3' : 'G1'
  return isEast ? isSouth ? 'U3' : 'U2' : isSouth ? 'U4' : 'U1'
}

/** The lines between the rooms of every floor: an axis, and where it is crossed. */
const roomSeams = [[0, 14], [2, 12]] as const
type Seam = { side: (corner: Vector) => number, settle?: (corner: Vector) => void }
const seams: Seam[] = roomSeams.map(([axis, at]) => ({ side: corner => corner[axis] - at, settle: corner => { corner[axis] = at } }))
/** The walls beside a flight change rooms along its steps. */
function seamsOf(corners: Vector[], normals: Vector[]): Seam[] {
  if (!normals.every(normal => Math.abs(normal[2]) > 0.999)) return seams
  const beside = flights.filter(({ x0, x1, z0, z1, lower, higher }) => corners.every(([x, y, z]) =>
    x > x0 - longestEdge && x < x1 + longestEdge && z > z0 - 0.02 && z < z1 + 0.02 && y > lower.floor - 0.01 && y < higher.floor + 0.01))
  return [...seams, ...beside.map(flight => ({ side: (corner: Vector) => aboveSteps(flight, corner) }))]
}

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
    for (const { side: sideOf, settle } of seamsOf(corners, normals)) {
      const sides = corners.map(sideOf)
      if (Math.min(...sides) > -0.002 || Math.max(...sides) < 0.002) continue
      for (const side of [1, -1]) {
        const piece = corners.flatMap((corner, i): { corner: Vector, normal: Vector }[] => {
          const next = (i + 1) % 3, [here, there] = [sides[i]!, sides[next]!]
          const kept = here * side >= 0 ? [{ corner, normal: normals[i]! }] : []
          if (here * there >= 0) return kept
          const along = here / (here - there)
          const between = (from: Vector, to: Vector) => from.map((v, each) => v + (to[each]! - v) * along) as Vector
          const cut = between(corner, corners[next]!)
          settle?.(cut)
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
    const size = role === 'floor' ? finestFloor : longestEdge
    for (const piece of cutOpenings(verts).flatMap(part => tiles(part, normal, size))) for (let next = 1; next + 1 < piece.length; next++) {
      const corners = [piece[0]!, piece[next]!, piece[next + 1]!]
      const [a, b, c] = corners as [Vector, Vector, Vector]
      const facing = cross(minus(b, a), minus(c, a)).reduce((sum, value, axis) => sum + value * normal[axis]!, 0)
      if (facing < 0) corners.reverse()
      const look = role === 'floor' && material === 'concrete' ? 'screed' : role === 'wall' && material === 'plaster' ? 'painted' : looks[material]!
      shape.add(look, corners, [normal, normal, normal], tint, 0, size * 1.5)
    }
  }
  const codec = await import(pathToFileURL(join(resolve(folder!), 'src/anatomy/mesh-codec.ts')).href) as
    { decodeAnatomyPack(bytes: Uint8Array): { positions: Float32Array, normals: Float32Array, indices: Uint32Array, groups: Group[] } }
  const pack = codec.decodeAnatomyPack(new Uint8Array(readFileSync(join(build, 'anatomy.bin'))))
  for (const { finish, tint, opacity, emissive, triOffset, triCount } of pack.groups)
    for (let tri = triOffset; tri < triOffset + triCount; tri++) {
      const face = [0, 1, 2].map(i => pack.indices[tri * 3 + i]!)
      const corners = face.map(i => cornerOf(pack.positions, i)), normals = face.map(i => cornerOf(pack.normals, i))
      const strength = finish === 'glass' ? opacity : emissive
      const spans = [0, 1, 2].map(axis => Math.max(...corners.map(corner => corner[axis]!)) - Math.min(...corners.map(corner => corner[axis]!)))
      // Only large faces, such as a painted band or a long table top.
      if (spans.filter(span => span > wide / 2).length < 2 || Math.max(...spans) < wide) {
        shape.add(looks[finish]!, corners, normals, tint, strength)
        continue
      }
      const normal = normals[0]!
      for (const piece of tiles(corners, normal, wide / 3)) for (let next = 1; next + 1 < piece.length; next++)
        shape.add(looks[finish]!, [piece[0]!, piece[next]!, piece[next + 1]!], [normal, normal, normal], tint, strength)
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
export const sourceHash = () => createHash('sha256').update(readFileSync(new URL('./building.json', import.meta.url)))
  .update(JSON.stringify(catalogue)).update(JSON.stringify(lamps)).update(JSON.stringify(builderPlan())).update(JSON.stringify(openings)).digest('hex')

async function main() {
  if (!folder) throw new Error('Use: node plans/bake.ts <EnvironmentBuilder V2 folder>')
  const work = mkdtempSync(join(tmpdir(), 'building-'))
  const [blueprints, build] = [join(work, 'blueprints'), join(work, 'build')]
  mkdirSync(blueprints)
  writeFileSync(join(blueprints, 'manifest.json'), JSON.stringify({ version: 1, replacedAssemblyPatterns: [], palette: {}, catalogs: ['rooms.json'], prefabs: [] }))
  writeFileSync(join(blueprints, 'rooms.json'), JSON.stringify(catalogue))
  // The dressing draws every piece in detail. With the plain blocks left in, the builder would remove any detailed face
  // that lies flush with one, such as a table top.
  const plan = join(work, 'plan.json')
  writeFileSync(plan, JSON.stringify(builderPlan()))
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

  for (const [name, holds] of Object.entries(files)) save(name, mesh, light, groups.filter(({ room }) => holds.includes(room)))
}

/**
 * The game starts on the ground floor, which shows the gallery over the lobby too. It fetches the other files only
 * for a round that uses those floors.
 */
const files: Record<string, string[]> = {
  rooms: ['G1', 'G2', 'G3', 'G4', 'U1'], upper: ['U2', 'U3', 'U4'], basement: ['B1', 'B2', 'B3', 'B4'],
}

type Part = { room: string, look: string, start: number, count: number }
function save(name: string, mesh: Mesh, light: Float32Array, parts: Part[]) {
  // Keep only the corners that this file's triangles use.
  const numbers = new Map<number, number>()
  const indices = new Uint32Array(parts.reduce((sum, { count }) => sum + count, 0))
  const groups: Part[] = []
  let start = 0
  for (const part of parts) {
    groups.push({ ...part, start })
    for (let at = part.start; at < part.start + part.count; at++) {
      const corner = mesh.indices[at]!
      const number = numbers.get(corner) ?? numbers.size
      numbers.set(corner, number)
      indices[start++] = number
    }
  }
  const vertices = numbers.size
  // A square root keeps the dark corners smooth in eight bits. The game squares it again.
  const brightest = 4
  const positions = new Float32Array(vertices * 3), normals = new Int8Array(vertices * 4)
  const tints = new Uint8Array(vertices * 4), packedLight = new Uint8Array(vertices * 4)
  for (const [from, to] of numbers) {
    for (let c = 0; c < 3; c++) {
      positions[to * 3 + c] = mesh.positions[from * 3 + c]!
      normals[to * 4 + c] = Math.round(mesh.normals[from * 3 + c]! * 127)
      packedLight[to * 4 + c] = Math.round(Math.sqrt(Math.min(1, light[from * 3 + c]! / brightest)) * 255)
    }
    for (let c = 0; c < 4; c++) tints[to * 4 + c] = mesh.tints[from * 4 + c]!
  }
  const text = JSON.stringify({ version: 2, source: sourceHash(), vertices, indices: indices.length, brightest, groups, lamps })
  const header = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  const bytes = Buffer.concat([size, header, ...[positions, normals, tints, packedLight, indices].map(part => Buffer.from(part.buffer))])
  writeFileSync(new URL(`../public/office/${name}.bin`, import.meta.url), bytes)
  console.log(`${name}: ${vertices} corners, ${indices.length / 3} triangles, ${(bytes.length / 1e6).toFixed(1)} MB`)
}

if (!isMainThread && workerData) {
  const { mesh, pass, from, to, light } = workerData as Job
  const tracer = makeTracer(mesh)
  const found = pass ? gather(mesh, tracer, light, from, to) : lightDirectly(mesh, tracer, from, to)
  parentPort!.postMessage(found, [found.buffer as ArrayBuffer])
} else if (process.argv[1] === new URL(import.meta.url).pathname) await main()

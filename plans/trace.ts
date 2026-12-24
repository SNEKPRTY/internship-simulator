import type { Lamp } from './dressing.ts'

export type Mesh = {
  positions: Float32Array
  normals: Float32Array
  /** Red, green, blue and strength for each corner. */
  tints: Uint8Array
  indices: Uint32Array
  lamps: Lamp[]
  /** Triangle ranges that light passes through. */
  through: [from: number, to: number][]
}
export type Hit = { triangle: number, distance: number, u: number, v: number }
export type Tracer = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, hit?: Hit) => boolean

const leafSize = 4

/** A tree of boxes over the triangles, so a ray only tests the few it passes. */
export function makeTracer({ positions, indices, through }: Mesh): Tracer {
  const solid: number[] = []
  for (let tri = 0; tri < indices.length / 3; tri++) if (!through.some(([from, to]) => tri >= from && tri < to)) solid.push(tri)
  const order = new Uint32Array(solid)
  const corner = (tri: number, at: number, axis: number) => positions[indices[tri * 3 + at]! * 3 + axis]!
  const middles = new Float32Array(indices.length)
  for (const tri of solid) for (let axis = 0; axis < 3; axis++) middles[tri * 3 + axis] = (corner(tri, 0, axis) + corner(tri, 1, axis) + corner(tri, 2, axis)) / 3

  const boxes: number[] = [], links: number[] = []
  const grow = (from: number, to: number): number => {
    const node = links.length / 2
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
    for (let i = from; i < to; i++) for (let at = 0; at < 3; at++) for (let axis = 0; axis < 3; axis++) {
      const value = corner(order[i]!, at, axis)
      if (value < low[axis]!) low[axis] = value
      if (value > high[axis]!) high[axis] = value
    }
    boxes.push(...low.map(v => v - 1e-5), ...high.map(v => v + 1e-5))
    links.push(from, to - from)
    if (to - from <= leafSize) return node
    const sizes = high.map((v, axis) => v - low[axis]!)
    const axis = sizes.indexOf(Math.max(...sizes))
    order.subarray(from, to).sort((a, b) => middles[a * 3 + axis]! - middles[b * 3 + axis]!)
    const half = (from + to) >> 1
    grow(from, half)
    const right = grow(half, to)
    links[node * 2] = right
    links[node * 2 + 1] = 0
    return node
  }
  grow(0, order.length)
  const box = new Float32Array(boxes), link = new Uint32Array(links)

  // Each triangle's first corner and its two edges, in tree order.
  const faces = new Float32Array(order.length * 9)
  order.forEach((tri, i) => {
    for (let axis = 0; axis < 3; axis++) {
      const a = corner(tri, 0, axis)
      faces[i * 9 + axis] = a
      faces[i * 9 + 3 + axis] = corner(tri, 1, axis) - a
      faces[i * 9 + 6 + axis] = corner(tri, 2, axis) - a
    }
  })
  const stack = new Uint32Array(64)

  return (ox, oy, oz, dx, dy, dz, far, hit) => {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz
    let depth = 1, found = false
    stack[0] = 0
    while (depth) {
      const node = stack[--depth]!, b = node * 6
      const x0 = (box[b]! - ox) * ix, x1 = (box[b + 3]! - ox) * ix
      const y0 = (box[b + 1]! - oy) * iy, y1 = (box[b + 4]! - oy) * iy
      const z0 = (box[b + 2]! - oz) * iz, z1 = (box[b + 5]! - oz) * iz
      const near = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1))
      if (near > Math.min(far, Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))) continue
      const count = link[node * 2 + 1]!
      if (!count) {
        stack[depth++] = link[node * 2]!
        stack[depth++] = node + 1
        continue
      }
      const first = link[node * 2]!
      for (let i = first; i < first + count; i++) {
        const f = i * 9
        const ax = faces[f + 3]!, ay = faces[f + 4]!, az = faces[f + 5]!, bx = faces[f + 6]!, by = faces[f + 7]!, bz = faces[f + 8]!
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx
        const area = ax * px + ay * py + az * pz
        if (Math.abs(area) < 1e-12) continue
        const tx = ox - faces[f]!, ty = oy - faces[f + 1]!, tz = oz - faces[f + 2]!
        const u = (tx * px + ty * py + tz * pz) / area
        if (u < 0 || u > 1) continue
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax
        const v = (dx * qx + dy * qy + dz * qz) / area
        if (v < 0 || u + v > 1) continue
        const distance = (bx * qx + by * qy + bz * qz) / area
        if (distance < 1e-4 || distance >= far) continue
        if (!hit) return true
        found = true
        far = distance
        Object.assign(hit, { triangle: order[i]!, distance, u, v })
      }
    }
    return found
  }
}

export const toLinear = (value: number) => (value / 255) ** 2.2
const lift = 0.012

/**
 * Which corners another solid sits right on top of, such as a wall behind a cabinet. They get no light, and because
 * light blends between corners they would leave dark smudges on the open wall beside them.
 */
export function findCovered({ positions, normals, indices }: Mesh, blocked: Tracer): Uint8Array {
  const reach = 0.07
  const hit: Hit = { triangle: 0, distance: 0, u: 0, v: 0 }
  return Uint8Array.from({ length: positions.length / 3 }, (_, i) => {
    const [nx, ny, nz] = normals.subarray(i * 3, i * 3 + 3) as unknown as [number, number, number]
    const x = positions[i * 3]! + nx * 0.002, y = positions[i * 3 + 1]! + ny * 0.002, z = positions[i * 3 + 2]! + nz * 0.002
    if (blocked(x, y, z, nx, ny, nz, 3, hit)) {
      const facing = indices[hit.triangle * 3]! * 3
      // Seeing the back of a face means this corner is inside something solid.
      if (hit.distance < reach || nx * normals[facing]! + ny * normals[facing + 1]! + nz * normals[facing + 2]! > 0) return 1
    }
    // Two directions along the surface, each leaned towards its normal.
    const [ux, uy, uz] = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [1, 0, 0]
    const [vx, vy, vz] = [ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux]
    const hits = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([u, v]) =>
      blocked(x, y, z, nx + ux * u! + vx * v!, ny + uy * u! + vy * v!, nz + uz * u! + vz * v!, reach))
    return hits.length > 2 ? 1 : 0
  })
}

/** Gives each covered corner the light of the open corners around it. */
export function spreadLight({ indices }: Mesh, covered: Uint8Array, light: Float32Array) {
  const waiting = covered.slice()
  const isWaitingFace = (tri: number) => waiting[indices[tri]!]! + waiting[indices[tri + 1]!]! + waiting[indices[tri + 2]!]!
  for (let round = 0; round < 12; round++) {
    const sums = new Map<number, [number, number, number, number]>()
    for (let tri = 0; tri < indices.length; tri += 3) {
      const count = isWaitingFace(tri)
      if (!count || count === 3) continue
      const face = [indices[tri]!, indices[tri + 1]!, indices[tri + 2]!]
      for (const to of face.filter(i => waiting[i])) for (const from of face.filter(i => !waiting[i])) {
        const sum = sums.get(to) ?? [0, 0, 0, 0]
        for (let c = 0; c < 3; c++) sum[c]! += light[from * 3 + c]!
        sum[3]++
        sums.set(to, sum)
      }
    }
    if (!sums.size) return
    for (const [i, sum] of sums) {
      for (let c = 0; c < 3; c++) light[i * 3 + c] = sum[c]! / sum[3]
      waiting[i] = 0
    }
  }
}

/** Light straight from the lamps, softened by sampling several points on each. */
export function lightDirectly({ positions, normals, lamps }: Mesh, blocked: Tracer, from: number, to: number): Float32Array {
  const out = new Float32Array((to - from) * 3)
  const points = lamps.flatMap(({ x, y, z, width, depth, colour, power }) => {
    const [across, along] = width > 1 ? [4, 1] : depth > 1 ? [1, 4] : [2, 2]
    const tone = [colour >> 16 & 255, colour >> 8 & 255, colour & 255].map(toLinear)
    return Array.from({ length: across * along }, (_, i) => ({
      x: x + ((i % across + 0.5) / across - 0.5) * width, y, z: z + ((Math.floor(i / across) + 0.5) / along - 0.5) * depth,
      // Tubes shine down. Small lamps shine every way.
      isTube: Math.max(width, depth) > 1, tone: tone.map(value => value * power / (across * along)),
    }))
  })
  for (let i = from; i < to; i++) {
    const nx = normals[i * 3]!, ny = normals[i * 3 + 1]!, nz = normals[i * 3 + 2]!
    const x = positions[i * 3]! + nx * lift, y = positions[i * 3 + 1]! + ny * lift, z = positions[i * 3 + 2]! + nz * lift
    for (const point of points) {
      const dx = point.x - x, dy = point.y - y, dz = point.z - z
      const squared = dx * dx + dy * dy + dz * dz
      if (squared > 196) continue
      const distance = Math.sqrt(squared), facing = (dx * nx + dy * ny + dz * nz) / distance
      if (facing <= 0) continue
      const aim = point.isTube ? 0.1 + 0.9 * Math.max(0, dy / distance) : 1
      const share = facing * aim / (Math.PI * (squared + 0.1))
      if (share < 1e-4 || blocked(x, y, z, dx / distance, dy / distance, dz / distance, distance - 0.06)) continue
      for (let c = 0; c < 3; c++) out[(i - from) * 3 + c]! += point.tone[c]! * share
    }
  }
  return out
}

/** Every corner uses the same even spread of directions, so the result is smooth instead of grainy. */
const rays = Array.from({ length: 150 }, (_, index) => {
  const height = 1 - (2 * index + 1) / 150, ring = Math.sqrt(1 - height * height), turn = index * Math.PI * (3 - Math.sqrt(5))
  return [ring * Math.cos(turn), height, ring * Math.sin(turn)] as const
})

/** Light that has already bounced off something else. */
export function gather({ positions, normals, tints, indices }: Mesh, trace: Tracer, light: Float32Array, from: number, to: number): Float32Array {
  const out = new Float32Array((to - from) * 3)
  const hit: Hit = { triangle: 0, distance: 0, u: 0, v: 0 }
  const tone = Float32Array.from({ length: 256 }, (_, value) => toLinear(value))
  for (let i = from; i < to; i++) {
    const nx = normals[i * 3]!, ny = normals[i * 3 + 1]!, nz = normals[i * 3 + 2]!
    const x = positions[i * 3]! + nx * lift, y = positions[i * 3 + 1]! + ny * lift, z = positions[i * 3 + 2]! + nz * lift
    let weight = 0
    for (const [dx, dy, dz] of rays) {
      const facing = dx * nx + dy * ny + dz * nz
      if (facing <= 0.01) continue
      weight += facing
      if (!trace(x, y, z, dx, dy, dz, 40, hit)) continue
      const [a, b, c] = [indices[hit.triangle * 3]!, indices[hit.triangle * 3 + 1]!, indices[hit.triangle * 3 + 2]!]
      // The back of a face is inside something solid, and nothing lights it.
      if (dx * normals[a * 3]! + dy * normals[a * 3 + 1]! + dz * normals[a * 3 + 2]! > 0) continue
      const first = 1 - hit.u - hit.v
      for (let k = 0; k < 3; k++)
        out[(i - from) * 3 + k]! += facing * tone[tints[a * 4 + k]!]! * (light[a * 3 + k]! * first + light[b * 3 + k]! * hit.u + light[c * 3 + k]! * hit.v)
    }
    for (let k = 0; k < 3; k++) out[(i - from) * 3 + k]! /= weight || 1
  }
  return out
}

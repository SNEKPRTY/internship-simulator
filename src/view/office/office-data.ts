import type { Point } from '../../simulation/types.ts'

export type Vector = readonly [x: number, y: number, z: number]
/** Lowest corner first, then the highest corner. */
export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number]
export type Surface = {
  sector: string
  role: string
  pieceId?: string
  verts: Vector[]
  normal: Vector
  material: string
  tint: number
  exposure?: string
}
export type Portal = { id: string; from: string; to: string; a: [number, number]; b: [number, number]; height: number }
export type Piece = { id: string; bounds: Box; material: string }
export type Room = { id: string; index: number; box: Box; strips: StripRows; pieces: Piece[] }
export type Office = { rooms: Room[]; portals: Portal[]; pieces: Piece[]; surfaces: Surface[] }

/** Parallel rows of fluorescent tubes. The regular pattern lets a floor work out its own reflection of them. */
export type StripRows = {
  along: 'x' | 'z'
  first: number
  spacing: number
  count: number
  from: number
  to: number
  height: number
}

const stripRows: Record<string, StripRows> = {
  G1: { along: 'z', first: 3.6, spacing: 3.4, count: 3, from: 1.2, to: 10.8, height: 4.9 },
  G2: { along: 'x', first: 2.6, spacing: 3.4, count: 3, from: 15.6, to: 24.4, height: 3.66 },
  G3: { along: 'z', first: 2.4, spacing: 4.6, count: 3, from: 13.4, to: 22.6, height: 3.66 },
  G4: { along: 'x', first: 14, spacing: 4, count: 3, from: 15.6, to: 24.4, height: 3.5 },
}

type WorldFile = {
  sectors: { id: string; loop: [number, number][]; floor: number; ceiling: number }[]
  pieces: Piece[]
  portals: Portal[]
}
type SurfaceFile = { quads: Surface[]; tris: Surface[] }

async function readJson<T>(address: string): Promise<T> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`Could not load ${address}: ${response.status}.`)
  return await response.json() as T
}

export const contains = (box: Box, x: number, z: number) => x >= box[0] && x <= box[3] && z >= box[2] && z <= box[5]

export async function loadOffice(folder: string): Promise<Office> {
  const [world, file] = await Promise.all([
    readJson<WorldFile>(`${folder}/world.json`), readJson<SurfaceFile>(`${folder}/surfaces.json`),
  ])
  const rooms = world.sectors.map((sector, index): Room => {
    const strips = stripRows[sector.id]
    if (!strips) throw new Error(`Room ${sector.id} has no lights.`)
    const xs = sector.loop.map(corner => corner[0])
    const zs = sector.loop.map(corner => corner[1])
    const box: Box = [Math.min(...xs), sector.floor, Math.min(...zs), Math.max(...xs), sector.ceiling, Math.max(...zs)]
    const pieces = world.pieces.filter(({ bounds }) =>
      contains(box, (bounds[0] + bounds[3]) / 2, (bounds[2] + bounds[5]) / 2))
    return { id: sector.id, index, box, strips, pieces }
  })
  return { rooms, portals: world.portals, pieces: world.pieces, surfaces: [...file.quads, ...file.tris] }
}

export const roomAt = (office: Office, place: Point) => office.rooms.find(room => contains(room.box, place.x, place.z))

/** The middle of an opening and the direction its wall runs. */
export function portalPlace(portal: Portal) {
  const alongX = portal.a[1] === portal.b[1]
  return {
    x: (portal.a[0] + portal.b[0]) / 2,
    z: (portal.a[1] + portal.b[1]) / 2,
    width: Math.abs(portal.b[0] - portal.a[0]) + Math.abs(portal.b[1] - portal.a[1]),
    alongX,
  }
}

/** Where a line first enters a box, from 0 to 1, or undefined. A line that starts inside does not count. */
export function enterBox(from: Vector, to: Vector, box: Box, margin = 0): number | undefined {
  let near = 0
  let far = 1
  for (let axis = 0; axis < 3; axis += 1) {
    const start = from[axis]!
    const travel = to[axis]! - start
    const low = box[axis]! - margin
    const high = box[axis + 3]! + margin
    if (Math.abs(travel) < 1e-9) {
      if (start < low || start > high) return undefined
      continue
    }
    const first = (low - start) / travel
    const second = (high - start) / travel
    near = Math.max(near, Math.min(first, second))
    far = Math.min(far, Math.max(first, second))
    if (near > far) return undefined
  }
  return near > 0 ? near : undefined
}

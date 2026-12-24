import plan from '../../plans/ground-floor.json' with { type: 'json' }
import { isLinkOpen, type RoomId } from '../office/office.ts'
import { distance, midpoint, type Bounds } from './points.ts'
import type { Point } from './types.ts'

export type { Bounds } from './points.ts'
export type Room = { id: RoomId; bounds: Bounds }
export type Door = { id: string; between: readonly [RoomId, RoomId]; a: Point; b: Point }
export type Solid = { id: string; bounds: Bounds; height: number }

export const wallWidth = 0.3
export const internRadius = 0.35
export const sightBlockingHeight = 1.5

const toPoint = ([x, z]: number[]): Point => ({ x: x!, z: z! })

export const rooms: readonly Room[] = plan.sectors.map(({ id, loop }) => {
  const across = loop.map(corner => corner[0]!)
  const along = loop.map(corner => corner[1]!)
  return {
    id: id as RoomId,
    bounds: {
      minX: Math.min(...across), minZ: Math.min(...along), maxX: Math.max(...across), maxZ: Math.max(...along),
    },
  }
})

export const doors: readonly Door[] = plan.portals.map(({ id, from, to, a, b }) => ({
  id, between: [from as RoomId, to as RoomId], a: toPoint(a), b: toPoint(b),
}))

/** Clear glass between two rooms. It stops bodies, and only the wall under its sill hides anybody. */
export const windows: readonly Door[] = plan.windows.map(({ id, from, to, a, b }) => ({
  id, between: [from as RoomId, to as RoomId], a: toPoint(a), b: toPoint(b),
}))

export const copierPosition: Point = { x: 19.25, z: 23.4 }
/**
 * One possible way out in each of three rooms, so any three rooms that stay open have two.
 * G2 and G4 come from the design. G3 is this slice's own addition, because the other designed places are on floors it leaves out.
 */
export const exitSockets: Partial<Record<RoomId, Point>> = {
  G2: { x: 25.3, z: 1.2 }, G3: { x: 0.8, z: 22.8 }, G4: { x: 14.8, z: 23.2 },
}

/** Everything on the floor that nobody can walk through, the copier included. */
export const solids: readonly Solid[] = [
  ...plan.pieces.map(({ id, bounds }) => ({
    id, height: bounds[4]!, bounds: { minX: bounds[0]!, minZ: bounds[2]!, maxX: bounds[3]!, maxZ: bounds[5]! },
  })),
  {
    id: 'copier', height: 1.1,
    bounds: {
      minX: copierPosition.x - 0.5, minZ: copierPosition.z - 0.4,
      maxX: copierPosition.x + 0.5, maxZ: copierPosition.z + 0.4,
    },
  },
]

const thicken = (a: Point, b: Point): Bounds => ({
  minX: Math.min(a.x, b.x) - (a.x === b.x ? wallWidth / 2 : 0),
  maxX: Math.max(a.x, b.x) + (a.x === b.x ? wallWidth / 2 : 0),
  minZ: Math.min(a.z, b.z) - (a.z === b.z ? wallWidth / 2 : 0),
  maxZ: Math.max(a.z, b.z) + (a.z === b.z ? wallWidth / 2 : 0),
})

/** The parts of one straight wall left between its doors and windows. */
function wallParts(a: Point, b: Point): Bounds[] {
  const span = distance(a, b)
  const alongOf = (point: Point) => distance(a, point)
  const isOnWall = (point: Point) => Math.abs(alongOf(point) + distance(point, b) - span) < 1e-9
  const at = (metres: number): Point => ({
    x: a.x + ((b.x - a.x) * metres) / span, z: a.z + ((b.z - a.z) * metres) / span,
  })
  const gaps = [...doors, ...windows]
    .filter(gap => isOnWall(gap.a) && isOnWall(gap.b))
    .map(gap => [alongOf(gap.a), alongOf(gap.b)].toSorted((left, right) => left - right))
    .toSorted((left, right) => left[0]! - right[0]!)
  const cuts = [0, ...gaps.flat(), span]
  const parts: Bounds[] = []
  for (let index = 0; index < cuts.length; index += 2)
    if (cuts[index + 1]! > cuts[index]!) parts.push(thicken(at(cuts[index]!), at(cuts[index + 1]!)))
  return parts
}

const wallsOfEveryRoom = plan.sectors.flatMap(({ loop }) =>
  loop.flatMap((corner, index) => wallParts(toPoint(corner), toPoint(loop[(index + 1) % loop.length]!))),
)
/** Two rooms share one wall, so the plan names it twice. */
export const walls: readonly Bounds[] = wallsOfEveryRoom.filter((wall, index) =>
  wallsOfEveryRoom.findIndex(other =>
    other.minX === wall.minX && other.maxX === wall.maxX && other.minZ === wall.minZ && other.maxZ === wall.maxZ,
  ) === index)

export const roomOf = (point: Point): RoomId =>
  rooms.find(({ bounds }) =>
    point.x >= bounds.minX && point.x < bounds.maxX && point.z >= bounds.minZ && point.z < bounds.maxZ)?.id ?? 'G1'

export const doorCentre = (door: Door) => midpoint(door.a, door.b)
export const doorBetween = (from: RoomId, to: RoomId) =>
  doors.find(({ between }) => between.includes(from) && between.includes(to))

const isTall = (solid: Solid) => solid.height >= sightBlockingHeight

const glazed = windows.map(({ a, b }) => thicken(a, b))

export type Barriers = {
  key: string
  standing: readonly Bounds[]
  tall: readonly Bounds[]
  low: readonly Bounds[]
  glazed: readonly Bounds[]
}
/** The open rooms alone, or with the doors that somebody has shut between them. A whole `GameState` fits. */
export type Floor = readonly RoomId[] | SeenFloor
/** What sight and sound need. A bare list would forget the shut doors. */
export type SeenFloor = { open: readonly RoomId[]; shutDoors?: readonly string[] }
const isList = (floor: Floor): floor is readonly RoomId[] => Array.isArray(floor)
export const openRoomsOf = (floor: Floor) => (isList(floor) ? floor : floor.open)
export const shutDoorsOf = (floor: Floor): readonly string[] => (isList(floor) ? [] : floor.shutDoors ?? [])
/** The space a shut door fills. */
export const doorBounds = ({ a, b }: Door) => thicken(a, b)

const barriersByOpenRooms = new Map<string, Barriers>()

/** What stops people and sight. A door is shut for good when either side is sealed, and until it opens otherwise. */
export function barriersFor(floor: Floor): Barriers {
  const open = openRoomsOf(floor)
  const shutDoors = shutDoorsOf(floor)
  const key = shutDoors.length ? `${open.join()}|${shutDoors.join()}` : open.join()
  const known = barriersByOpenRooms.get(key)
  if (known) return known
  const openRooms = new Set(open)
  const shut = doors
    .filter(door => shutDoors.includes(door.id) || !isLinkOpen({ ends: door.between, kind: 'door' }, openRooms))
    .map(doorBounds)
  const tall = [...walls, ...shut, ...solids.filter(isTall).map(solid => solid.bounds)]
  const low = solids.filter(solid => !isTall(solid)).map(solid => solid.bounds)
  const barriers = { key, tall, low, glazed, standing: [...tall, ...low, ...glazed] }
  barriersByOpenRooms.set(key, barriers)
  return barriers
}

/** Push a body out of anything solid. */
export function keepClear(position: Point, barriers: Barriers): Point {
  let { x, z } = position
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const box of barriers.standing) {
      const nearestX = Math.min(box.maxX, Math.max(box.minX, x))
      const nearestZ = Math.min(box.maxZ, Math.max(box.minZ, z))
      const gap = { x: x - nearestX, z: z - nearestZ }
      const squared = gap.x * gap.x + gap.z * gap.z
      if (squared >= internRadius * internRadius) continue
      moved = true
      if (squared > 0) {
        const metres = Math.sqrt(squared)
        x = nearestX + (gap.x / metres) * internRadius
        z = nearestZ + (gap.z / metres) * internRadius
        continue
      }
      const sides = [x - box.minX, box.maxX - x, z - box.minZ, box.maxZ - z]
      const nearest = sides.indexOf(Math.min(...sides))
      if (nearest === 0) x = box.minX - internRadius
      else if (nearest === 1) x = box.maxX + internRadius
      else if (nearest === 2) z = box.minZ - internRadius
      else z = box.maxZ + internRadius
    }
    if (!moved) break
  }
  return { x, z }
}

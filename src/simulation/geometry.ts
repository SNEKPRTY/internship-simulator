import plan from '../../plans/building.json' with { type: 'json' }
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

/** Every copier, and how many quarter turns it stands from facing -Z. */
export const copiers = plan.copiers.map(({ room, at, turn = 0 }) => ({ room: room as RoomId, position: toPoint(at), turn }))
/** The ground floor's copier. */
export const copierPosition: Point = copiers[0]!.position
/** One possible way out in some rooms. G3 is this slice's own addition, so any three ground rooms that stay open have two. */
export const exitSockets: Partial<Record<RoomId, Point>> =
  Object.fromEntries(plan.exits.map(({ room, at }) => [room, toPoint(at)]))

/** Everything on the floor that nobody can walk through, the copier included. */
export const solids: readonly Solid[] = [
  ...plan.pieces.map(({ id, bounds }) => ({
    id, height: bounds[4]!, bounds: { minX: bounds[0]!, minZ: bounds[2]!, maxX: bounds[3]!, maxZ: bounds[5]! },
  })),
  ...copiers.map(({ room, position: { x, z } }) => ({
    id: `copier-${room}`, height: 1.1, bounds: { minX: x - 0.5, minZ: z - 0.4, maxX: x + 0.5, maxZ: z + 0.4 },
  })),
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

export const levels = plan.levels.toSorted((lower, higher) => lower.floor - higher.floor)
/** From the floor of a room to its ceiling. */
export const headroomOf = (room: RoomId) => {
  const { floor, ceiling } = plan.sectors.find(({ id }) => id === room)!
  return ceiling - floor
}
const mapWidth = Math.max(...plan.levels.map(({ x }) => x)) / 2
/** The rules lay the floors side by side in x, so people above each other are never near each other. */
export const levelAt = ({ x }: Point) => levels.findIndex(level => x >= level.x - 1 && x < level.x + mapWidth - 1)

type Stair = (typeof plan.stairs)[number]
const levelOf = (room: string) => levels.findIndex(({ id }) => plan.sectors.find(sector => sector.id === room)!.region === id)
const middleOf = ({ x0, x1 }: Stair) => (x0 + x1) / 2
const strip = ({ z0, z1 }: Stair, level: number, from: number, to: number): Bounds =>
  ({ minX: levels[level]!.x + from, maxX: levels[level]!.x + to, minZ: z0, maxZ: z1 })

/** One stair from a room to the one above it. The foot is on the lower map and the head on the higher one. */
export type Flight = {
  between: readonly [RoomId, RoomId]
  kind: 'main stair' | 'service stair'
  foot: Bounds
  head: Bounds
}
const edge = 0.15
export const flights: readonly Flight[] = plan.stairs.flatMap(stair => stair.rooms.slice(1).map((upper, index) => {
  const lower = stair.rooms[index]!
  return {
    between: [lower as RoomId, upper as RoomId] as const,
    kind: stair.id === 'main' ? 'main stair' as const : 'service stair' as const,
    foot: strip(stair, levelOf(lower), stair.x0 - edge, stair.x0 + edge),
    head: strip(stair, levelOf(upper), stair.x1 - edge, stair.x1 + edge),
  }
}))

/** What each stair blocks beside its steps: its open side, and the half with no steps on the first and last floor. */
const stairSides = (() => {
  const [tall, low]: [Bounds[], Bounds[]] = [[], []]
  // Room for a body on the other side of the seam, so nobody is pushed as they cross it.
  const landing = 0.4
  for (const stair of plan.stairs) {
    for (const [index, room] of stair.rooms.entries()) {
      const level = levelOf(room)
      const side = { ...strip(stair, level, stair.x0, stair.x1), minZ: stair.z0 - 0.1, maxZ: stair.z0 }
      const isWall = stair.walled || index === 0
      if (isWall) tall.push(side)
      else low.push(side)
      if (index === 0) tall.push(strip(stair, level, middleOf(stair) + landing, stair.x1))
      if (index === stair.rooms.length - 1) (stair.walled ? tall : low).push(strip(stair, level, stair.x0, middleOf(stair) - landing))
    }
  }
  return { tall, low }
})()
const seams = plan.stairs.flatMap(stair =>
  stair.rooms.map(room => strip(stair, levelOf(room), middleOf(stair) - 0.01, middleOf(stair) + 0.01)))

const stairAt = (point: Point, level: number) => {
  const x = point.x - levels[level]!.x
  return plan.stairs.find(stair => x > stair.x0 && x < stair.x1 && point.z > stair.z0 && point.z < stair.z1)
}

/**
 * Going up a stair past its middle continues on the next floor's map, and going down on the one below.
 * A stair to a sealed room shuts exactly there, so whoever stands on an open room's half can always walk back.
 */
export function crossSeam(from: Point, to: Point, open: readonly RoomId[]): Point {
  const level = levelAt(from)
  const stair = level < 0 ? undefined : stairAt(to, level)
  if (!stair) return to
  const seam = levels[level]!.x + middleOf(stair)
  const next = from.x < seam && to.x >= seam ? level + 1 : from.x >= seam && to.x < seam ? level - 1 : level
  if (next === level || !levels[next]) return to
  const isOpen = [level, next].every(each => open.some(room => stair.rooms.includes(room) && levelOf(room) === each))
  return isOpen ? { x: to.x + levels[next].x - levels[level]!.x, z: to.z } : { x: from.x, z: to.z }
}

/** The same place in the building, named on the map that `from` is on. Use it to head for a point past a stair's seam. */
export function onMapOf(from: Point, point: Point): Point {
  const [here, there] = [levelAt(from), levelAt(point)]
  return here === there || here < 0 || there < 0 ? point : { x: point.x + levels[here]!.x - levels[there]!.x, z: point.z }
}

/** Where a point of the rules is in the building, with its height on a floor or a step. */
export function placeInBuilding(point: Point): { x: number; y: number; z: number; level: number } {
  const level = Math.max(0, levelAt(point))
  const { x: offset, floor } = levels[level]!
  const x = point.x - offset
  const stair = stairAt(point, level)
  if (!stair) return { x, y: floor, z: point.z, level }
  const share = (x - stair.x0) / (stair.x1 - stair.x0)
  const isUp = share < 0.5
  const other = levels[isUp ? level + 1 : level - 1]
  const y = other ? floor + (other.floor - floor) * (isUp ? share : 1 - share) : floor
  return { x, y, z: point.z, level }
}

const centreOfBounds = ({ minX, maxX, minZ, maxZ }: Bounds): Point => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })

/** How much higher or lower the steps are at another place on the stair somebody stands on. Zero away from the stairs. */
export function stepsBetween(from: Point, to: Point): number {
  const level = levelAt(from)
  const stair = level < 0 ? undefined : stairAt(from, level)
  if (!stair) return 0
  const here = placeInBuilding(from)
  const { x0, x1 } = stair
  const x = Math.min(x1, Math.max(x0, to.x - levels[level]!.x))
  const isUp = here.x < middleOf(stair)
  const [lower, higher] = [levels[isUp ? level : level - 1], levels[isUp ? level + 1 : level]]
  return lower && higher ? (x - here.x) / (x1 - x0) * (higher.floor - lower.floor) : 0
}

/**
 * The stair somebody stands on, on their own map, with the floor and the ceiling of the room beside it, both measured
 * from their feet.
 */
export function stairwellAt(point: Point): { sides: Bounds; floor: number; ceiling: number } | undefined {
  const level = levelAt(point)
  const stair = level < 0 ? undefined : stairAt(point, level)
  if (!stair) return undefined
  const room = stair.rooms.find(each => levelOf(each) === level)
  if (!room) return undefined
  const floor = levels[level]!.floor - placeInBuilding(point).y
  return { sides: strip(stair, level, stair.x0, stair.x1), floor, ceiling: floor + headroomOf(room as RoomId) }
}

/** Where two joined rooms meet, on each room's own map. A door is one place. A stair has a foot and a head. */
export function crossingBetween(from: RoomId, to: RoomId): { near: Point; far: Point; metres: number; door?: Door } | undefined {
  const door = doorBetween(from, to)
  if (door) return { near: doorCentre(door), far: doorCentre(door), metres: 0, door }
  const flight = flights.find(({ between }) => between.includes(from) && between.includes(to))
  if (!flight) return undefined
  const [foot, head] = [centreOfBounds(flight.foot), centreOfBounds(flight.head)]
  const metres = distance(onMapOf(foot, head), foot)
  return flight.between[0] === from ? { near: foot, far: head, metres } : { near: head, far: foot, metres }
}

const stairHalfWidth = 0.8
/** How far somebody has to walk to be through a crossing. On its steps, that is only what is left of them. */
export function metresThrough(from: Point, { near, far, metres }: Pick<NonNullable<ReturnType<typeof crossingBetween>>, 'near' | 'far' | 'metres'>): number {
  const isOnSteps = metres > 0 && Math.abs(from.z - near.z) <= stairHalfWidth && distance(from, onMapOf(from, far)) <= metres
    && distance(from, near) <= metres / 2 + edge
  return isOnSteps ? distance(from, onMapOf(from, far)) : distance(from, near) + metres
}

const isTall = (solid: Solid) => solid.height >= sightBlockingHeight

const glazed = windows.map(({ a, b }) => thicken(a, b))

type Boxes = {
  standing: readonly Bounds[]
  tall: readonly Bounds[]
  low: readonly Bounds[]
  glazed: readonly Bounds[]
  /** Lines halfway up each stair, where one floor's map ends. Straight lines cannot cross them. */
  seams: readonly Bounds[]
}
export type Barriers = Boxes & {
  key: string
  /** The same boxes floor by floor, so nobody is checked against the walls of another floor. */
  byLevel: readonly Boxes[]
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
  const tall = [
    ...walls, ...shut, ...stairSides.tall, ...solids.filter(isTall).map(solid => solid.bounds),
  ]
  const low = [...stairSides.low, ...solids.filter(solid => !isTall(solid)).map(solid => solid.bounds)]
  const all: Boxes = { tall, low, glazed, seams, standing: [...tall, ...low, ...glazed] }
  const byLevel = levels.map((_, level): Boxes => {
    const isHere = ({ minX, maxX }: Bounds) => levelAt({ x: (minX + maxX) / 2, z: 0 }) === level
    return {
      tall: all.tall.filter(isHere), low: all.low.filter(isHere), glazed: all.glazed.filter(isHere),
      seams: all.seams.filter(isHere), standing: all.standing.filter(isHere),
    }
  })
  const barriers: Barriers = { ...all, key, byLevel }
  barriersByOpenRooms.set(key, barriers)
  return barriers
}

/** The boxes that a straight line could meet. Undefined when its ends are on different floors, where no line is straight. */
export function barriersAlong(from: Point, to: Point, barriers: Barriers): Boxes | undefined {
  const level = levelAt(from)
  if (level !== levelAt(to)) return undefined
  return barriers.byLevel[level] ?? barriers
}

/** Push a body out of anything solid. */
export function keepClear(position: Point, barriers: Barriers): Point {
  let { x, z } = position
  const { standing } = barriers.byLevel[levelAt(position)] ?? barriers
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const box of standing) {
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

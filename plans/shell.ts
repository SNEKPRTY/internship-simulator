import plan from './building.json' with { type: 'json' }
import { views } from './beyond.ts'

type Vector = [number, number, number]
type Box = { low: Vector, high: Vector }
type Corner = number[]

export const levelOf = (region: string) => plan.levels.find(({ id }) => id === region)!
export const sectorOf = (room: string) => plan.sectors.find(({ id }) => id === room)!

/** The rules lay the floors side by side. The building stacks them, so each floor moves back over the others. */
const stacked = (region: string, [x, z]: Corner): Corner => [x! - levelOf(region).x, z!]
/** A room's outline where it really stands. */
export const outlineOf = ({ region, loop }: { region: string, loop: Corner[] }) => loop.map(corner => stacked(region, corner)) as [number, number][]
/** Doors and windows, where they really are and on their floor. */
export const gapsOn = (region: string) => [...plan.portals, ...plan.windows]
  .filter(({ from }) => sectorOf(from).region === region)
  .map(gap => Object.assign({}, gap, { sill: 'sill' in gap ? Number(gap.sill) : 0, a: stacked(region, gap.a), b: stacked(region, gap.b) }))

/** How high somebody on a stair, and the camera behind them, need the ceiling to be. */
const headroom = 2.6
/** Where the slab over a floor has to open, so that nobody on the steps meets it. */
const opensFrom = ({ x0, x1 }: { x0: number, x1: number }, lower: typeof plan.sectors[number], higher: typeof plan.sectors[number]) =>
  Math.round((x0 + (x1 - x0) * (lower.ceiling - headroom - lower.floor) / (higher.floor - lower.floor)) * 100) / 100
export const flights = plan.stairs.flatMap(stair => stair.rooms.slice(1).map((upper, index) => {
  const lower = sectorOf(stair.rooms[index]!), higher = sectorOf(upper)
  return Object.assign({}, stair, {
    lower, higher, isFirst: index === 0, isLast: index === stair.rooms.length - 2, opensAt: opensFrom(stair, lower, higher),
    /** The lower floor is whole up to here. Then the flight from below comes up through it. */
    floorEndsAt: index ? opensFrom(stair, sectorOf(stair.rooms[index - 1]!), lower) : stair.x1,
  })
}))

const lobby = sectorOf('G1'), gallery = sectorOf('U1')
/** The lobby is open to the gallery's ceiling in front of its balustrade. */
export const overLobby = { x0: 0, x1: 14, z0: 0, z1: gallery.loop[0]![1]!, ceiling: gallery.ceiling }

/** Boxes with nothing in them. The builder makes whole floors, ceilings and walls, and the bake cuts these out. */
export const openings: Box[] = [
  // Just inside the walls, which run on past it.
  { low: [overLobby.x0 + 0.001, lobby.ceiling - 0.1, overLobby.z0 + 0.001], high: [overLobby.x1 - 0.001, lobby.ceiling + 0.05, overLobby.z1] },
  { low: [overLobby.x0 + 0.001, gallery.floor, overLobby.z1 - 0.1], high: [overLobby.x1 - 0.001, overLobby.ceiling - 0.001, overLobby.z1 + 0.1] },
  ...flights.map(({ opensAt, x1, z0, z1, lower, higher }): Box => ({
    low: [opensAt, lower.ceiling - 0.1, z0], high: [x1, higher.floor + 0.1, z1],
  })),
]

/** Keep the part of a flat shape on one side of a line. */
function trim(shape: Vector[], axis: number, at: number, side: 1 | -1): Vector[] {
  const kept: Vector[] = []
  shape.forEach((corner, index) => {
    const next = shape[(index + 1) % shape.length]!
    const [here, there] = [(corner[axis]! - at) * side, (next[axis]! - at) * side]
    if (here >= 0) kept.push(corner)
    if (here * there < 0) kept.push(corner.map((value, each) => value + (next[each]! - value) * here / (here - there)) as Vector)
  })
  return kept
}

const isInside = (shape: Vector[], { low, high }: Box) => [0, 1, 2].every(axis => {
  const values = shape.map(corner => corner[axis]!)
  return Math.max(...values) >= low[axis]! && Math.min(...values) <= high[axis]!
    && (Math.max(...values) > low[axis]! + 1e-6 || Math.min(...values) === Math.max(...values))
})

/** What is left of a flat shape once every opening has been cut out of it. */
export function cutOpenings(shape: Vector[]): Vector[][] {
  let pieces = [shape]
  for (const opening of openings) {
    pieces = pieces.flatMap(piece => {
      if (!isInside(piece, opening)) return [piece]
      const left: Vector[][] = []
      let rest = piece
      for (const axis of [0, 1, 2]) for (const [at, side] of [[opening.low[axis]!, -1], [opening.high[axis]!, 1]] as const) {
        const outside = trim(rest, axis, at, side)
        if (outside.length > 2 && spread(outside) > 1e-6) left.push(outside)
        rest = trim(rest, axis, at, side === 1 ? -1 : 1)
      }
      return left
    })
  }
  return pieces
}

/** Under a wall beside a stair, the light changes sharply from one side to the other. */
const besideStairs = flights.filter(({ walled, isFirst }) => walled || isFirst).flatMap(({ z0 }) => [z0 - 0.11, z0 + 0.01])
/** Cuts a flat face into even tiles. Light blends between corners, so long thin triangles would smear it. */
export function tiles(shape: Vector[], normal: Vector, size: number): Vector[][] {
  if (!normal.some(value => Math.abs(value) > 0.999)) return [shape]
  let pieces = [shape]
  for (const axis of [0, 1, 2]) {
    const values = shape.map(corner => corner[axis]!), low = Math.min(...values), high = Math.max(...values)
    const even = Array.from({ length: Math.max(0, Math.ceil(high / size) - Math.floor(low / size)) }, (_, index) => (Math.floor(low / size) + index) * size)
    const lines = axis === 2 && Math.abs(normal[1]) > 0.999 ? [...even, ...besideStairs] : even
    for (const at of lines) {
      if (at < low + 0.01 || at > high - 0.01) continue
      pieces = pieces.flatMap(piece => [trim(piece, axis, at, -1), trim(piece, axis, at, 1)].filter(part => part.length > 2 && spread(part) > 1e-6))
    }
  }
  return pieces
}

/** Twice the area, to drop slivers. */
function spread(shape: Vector[]): number {
  const [a] = shape as [Vector]
  let total = 0
  for (let index = 1; index + 1 < shape.length; index++) {
    const u = shape[index]!.map((value, axis) => value - a[axis]!), v = shape[index + 1]!.map((value, axis) => value - a[axis]!)
    total += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!)
  }
  return total
}

/** The plan for EnvironmentBuilder: rooms at their real heights, the space over the lobby, and the rooms that cannot exist. */
export function builderPlan() {
  const { levels: _levels, stairs: _stairs, copiers: _copiers, exits: _exits, windows: _windows, ...rest } = plan
  const upperLobby = {
    ...lobby, id: 'void', walkable: false, floor: lobby.ceiling, ceiling: overLobby.ceiling,
    loop: [[overLobby.x0, overLobby.z0], [overLobby.x1, overLobby.z0], [overLobby.x1, overLobby.z1], [overLobby.x0, overLobby.z1]],
  }
  return {
    ...rest, pieces: [],
    sectors: [...plan.sectors.map(sector => ({ ...sector, loop: outlineOf(sector) })), upperLobby, ...views.map(({ sector }) => sector)],
    portals: [...plan.levels.flatMap(({ id }) => gapsOn(id)), ...views.map(({ portal }) => portal)],
  }
}

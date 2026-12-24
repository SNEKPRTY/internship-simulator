import { gapTo, isShut } from '../doors/doors.ts'
import type { Gait } from '../interns/movement.ts'
import { roomIds, type RoomId } from '../office/office.ts'
import { barriersFor, crossingBetween, doors, internRadius, onMapOf, rooms } from '../simulation/geometry.ts'
import { findPath, pathLength } from '../simulation/navigation.ts'
import { direction, distance } from '../simulation/points.ts'
import { idleInput, type InternId, type Point } from '../simulation/types.ts'
import type { Warning } from './lockout.ts'
import { warningRules } from './schedule.ts'
import { createStillRound } from './still-round.ts'

/** For tests: how a severely injured, tired and slow Nia gets out of a closing room. */

const boundsOf = (room: RoomId) => rooms.find(({ id }) => id === room)!.bounds
/** Everywhere in a room that a body fits, a metre apart. */
function placesIn(room: RoomId, open: readonly RoomId[]): Point[] {
  const { minX, maxX, minZ, maxZ } = boundsOf(room)
  const { standing } = barriersFor(open)
  const places: Point[] = []
  for (let x = minX + 0.5; x < maxX; x++)
    for (let z = minZ + 0.5; z < maxZ; z++)
      if (!standing.some(box => x > box.minX - internRadius && x < box.maxX + internRadius &&
        z > box.minZ - internRadius && z < box.maxZ + internRadius)) places.push({ x, z })
  return places
}

const furthestPlaces = new Map<string, Point>()
/** The place in a room with the longest walk to the way into the next one. */
function furthestPlace(from: RoomId, to: RoomId, open: readonly RoomId[]): Point {
  const key = `${from} ${to}`
  const known = furthestPlaces.get(key)
  if (known) return known
  const { near } = crossingBetween(from, to)!
  const metresFrom = (place: Point) => {
    const path = findPath(place, near, open)
    if (!path) throw new Error(`No way from ${place.x}, ${place.z} in ${from} to ${to}.`)
    return pathLength(place, path)
  }
  const [furthest] = placesIn(from, open).map(place => ({ place, metres: metresFrom(place) }))
    .toSorted((left, right) => right.metres - left.metres)
  furthestPlaces.set(key, furthest!.place)
  return furthest!.place
}

/** A clear place in a room, near a point but not on it. */
const placeBy = (point: Point, room: RoomId, open: readonly RoomId[]) => placesIn(room, open)
  .filter(place => distance(place, point) > 0.8)
  .toSorted((left, right) => distance(left, point) - distance(right, point))[0]!

/** The way she walks, from the worst place in the first room of the route to the way into the last one. */
export function wayOut(route: readonly RoomId[], open: readonly RoomId[]) {
  const start = furthestPlace(route[0]!, route[1]!, open)
  const path: Point[] = []
  let metres = 0
  const goTo = (goal: Point) => {
    const from = path.at(-1) ?? start
    const leg = findPath(from, goal, open)
    if (!leg) throw new Error(`No way along ${route.join(' ')}.`)
    metres += pathLength(from, leg)
    path.push(...leg)
  }
  for (const [index, room] of route.slice(1).entries()) {
    const { near, far } = crossingBetween(route[index]!, room)!
    goTo(near)
    goTo(far)
  }
  const last = route.at(-1)!
  goTo(placeBy(path.at(-1)!, last, open))
  return { start, path, metres }
}

/** A moment to see that a door is shut and press the button. */
const secondsPerDoor = 1

/** Walk one closing room's route in the real rules. Returns the seconds left before the seal on reaching safety. */
export function reserveAfter({ closing, retained, routes }: Pick<Warning, 'closing' | 'retained' | 'routes'>, from: RoomId, lead: number, gait: Gait, areDoorsShut = false): number {
  const route = routes[from]!
  const open = roomIds.filter(room => closing.includes(room) || retained.includes(room))
  const { state, step } = createStillRound(5, 'severely-injured')
  const { nia } = state.interns
  const { start, path } = wayOut(route, open)
  Object.assign(state, {
    now: 10_000, open: [...open], roundRooms: open.length > 4 ? roomIds : state.roundRooms, exits: [],
    warning: { closing, retained, routes, issuedAt: 10_000, sealsAt: 10_000 + lead },
  })
  Object.assign(nia, { position: { ...start }, room: from, stamina: 0 })
  const refuge = retained[0]!
  for (const id of ['celeste', 'aaron', 'marisol'] as InternId[])
    Object.assign(state.interns[id], { position: { ...placesIn(refuge, open)[0]! }, room: refuge })
  while (state.now < 10_000 + warningRules.secondsToNotice) step(idleInput)
  if (areDoorsShut) state.shutDoors = doors.map(({ id }) => id).toSorted()
  let shutSince: number | undefined
  while (nia.room !== route.at(-1) && state.now < 10_000 + lead) {
    while (path.length > 1 && distance(nia.position, onMapOf(nia.position, path[0]!)) < 0.06) path.shift()
    const isAtShutDoor = doors.some(door => isShut(state, door) && door.between.includes(nia.room) &&
      door.between.some(room => room !== nia.room && route.includes(room)) && gapTo(door, nia.position) < 0.9)
    if (isAtShutDoor) {
      shutSince ??= state.now
      const isPressing = state.now - shutSince >= secondsPerDoor
      step({ ...idleInput, quiet: gait === 'quiet', action: isPressing })
      if (isPressing) shutSince = undefined
      continue
    }
    shutSince = undefined
    step({ ...idleInput, move: direction(nia.position, onMapOf(nia.position, path[0]!)), quiet: gait === 'quiet' })
  }
  if (nia.room !== route.at(-1)) throw new Error(`Still in ${nia.room} at the seal, on the way ${route.join(' ')}.`)
  if (nia.health !== 30) throw new Error('She was not severely injured all the way.')
  return 10_000 + lead - state.now
}

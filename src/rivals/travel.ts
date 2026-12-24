import { headingOf, isBusy } from '../combat/combat.ts'
import { gapTo, isShut, moveDoor } from '../doors/doors.ts'
import { isSeverelyInjured, movementRules, type Gait } from '../interns/movement.ts'
import { walk } from '../interns/walk.ts'
import type { RoomId } from '../office/office.ts'
import { barriersFor, doorBounds, doorCentre, doors, internRadius, onMapOf, rooms } from '../simulation/geometry.ts'
import { findPath, pathLength } from '../simulation/navigation.ts'
import { direction, distance, facingOf, segmentTouches, turnTowards } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import type { Mind } from './mind.ts'

/** Finding a way is slow, so a plan lasts for a while, a failed one included. */
const replanAfter = { moved: 0.3, same: 2 } as const
const nearDoor = 1.2
/** How long a rival needs at a shut door. A chase gains Nia this much. */
const opensDoorIn = 0.5
/** Well inside the reach of a door, or they would stand before one they cannot open. */
const opensDoorWithin = 1
const nowhere: Point = { x: 0, z: 0 }

/** Whether a sealing door could still catch them. */
export function isExposed(world: World, rival: Intern): boolean {
  const closing = world.state.warning?.closing
  if (!closing) return false
  return closing.includes(rival.room) || doors.some(door =>
    door.between.includes(rival.room) && door.between.some(room => closing.includes(room)) &&
    distance(rival.position, doorCentre(door)) < nearDoor + distance(door.a, door.b) / 2)
}

/** Where they are willing to walk. Once they are safe, a closing room is off limits. */
export const walkable = (world: World, rival: Intern): readonly RoomId[] =>
  world.state.warning && !isExposed(world, rival) ? world.state.warning.retained : world.state.open

export function stand(world: World, rival: Intern, seconds: number, towards?: Point) {
  walk(world, rival, nowhere, 'walk', seconds)
  if (!towards || isBusy(world, rival) || distance(rival.position, towards) < 0.05) return
  rival.facing = facingOf(turnTowards(headingOf(rival.facing), direction(rival.position, towards), Math.min(1, seconds * 9)))
}

/** Stop at a shut door in the way and open it. Returns whether that took the tick. */
function openDoorAhead(world: World, rival: Intern, mind: Mind, next: Point, seconds: number): boolean {
  const { state } = world
  const door = state.shutDoors?.length ? doors.find(each =>
    isShut(state, each) && gapTo(each, rival.position) < opensDoorWithin
    && segmentTouches(rival.position, next, doorBounds(each), internRadius)) : undefined
  if (!door) {
    mind.door = undefined
    return false
  }
  if (mind.door?.id !== door.id) mind.door = { id: door.id, opensAt: state.now + opensDoorIn }
  stand(world, rival, seconds, doorCentre(door))
  if (state.now >= mind.door.opensAt && moveDoor(world, rival, door, false)) mind.door = undefined
  return true
}

/** Take one step along the way. */
export function goTo(
  world: World, rival: Intern, mind: Mind, goal: Point, gait: Gait, seconds: number, within = 0.3,
): 'there' | 'moving' | 'blocked' {
  if (distance(rival.position, goal) <= within) {
    stand(world, rival, seconds)
    return 'there'
  }
  const { now } = world.state
  const open = walkable(world, rival)
  const plan = mind.walk
  const hasMoved = plan && distance(plan.goal, goal) > 0.5
  if (!plan || plan.open !== open.join() || now - plan.plannedAt >= (hasMoved ? replanAfter.moved : replanAfter.same))
    mind.walk = { goal: { ...goal }, path: findPath(rival.position, goal, open), plannedAt: now, open: open.join() }
  const { path } = mind.walk!
  if (!path) {
    stand(world, rival, seconds)
    return 'blocked'
  }
  // The next point may lie past a stair's seam, on another floor's map.
  const nextPoint = () => onMapOf(rival.position, path[0]!)
  while (path.length > 1 && distance(rival.position, nextPoint()) < 0.15) path.shift()
  const next = nextPoint()
  if (distance(rival.position, next) < 0.1) {
    // The nearest place they can stand is as close as they get.
    stand(world, rival, seconds)
    return 'there'
  }
  if (openDoorAhead(world, rival, mind, next, seconds)) return 'moving'
  walk(world, rival, direction(rival.position, next), gait, seconds)
  return 'moving'
}

export function secondsTo(world: World, rival: Intern, goal: Point): number {
  const path = findPath(rival.position, goal, world.state.open)
  const speed = movementRules.metresPerSecond.walk * (isSeverelyInjured({ ...rival, restedFor: 0 }) ? movementRules.severeSpeed : 1)
  return path ? pathLength(rival.position, path) / speed : Infinity
}

const isFree = (point: Point, open: readonly RoomId[]) =>
  !barriersFor(open).standing.some(({ minX, maxX, minZ, maxZ }) => {
    const margin = internRadius + 0.15
    return point.x > minX - margin && point.x < maxX + margin && point.z > minZ - margin && point.z < maxZ + margin
  })

/** A random place to stand in a room, clear of its furniture and doorways. */
export function spotIn({ state, random }: World, room: RoomId): Point {
  const { bounds } = rooms.find(({ id }) => id === room)!
  const middle = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
  for (let attempt = 0; attempt < 12; attempt++) {
    const spot = {
      x: bounds.minX + 1 + random() * (bounds.maxX - bounds.minX - 2),
      z: bounds.minZ + 1 + random() * (bounds.maxZ - bounds.minZ - 2),
    }
    const isClearOfDoors = doors.every(door => distance(doorCentre(door), spot) > 2.5)
    if (isClearOfDoors && isFree(spot, state.open)) return spot
  }
  return middle
}

/** A random place to stand near a point, in the same room. */
export function spotNear(world: World, at: Point, room: RoomId, metres: number): Point {
  const { bounds } = rooms.find(({ id }) => id === room)!
  for (let attempt = 0; attempt < 8; attempt++) {
    const spot = {
      x: at.x + (world.random() * 2 - 1) * metres, z: at.z + (world.random() * 2 - 1) * metres,
    }
    const isInside = spot.x > bounds.minX && spot.x < bounds.maxX && spot.z > bounds.minZ && spot.z < bounds.maxZ
    if (isInside && isFree(spot, world.state.open)) return spot
  }
  return at
}

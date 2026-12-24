import { headingOf, isBusy } from '../combat/fighters.ts'
import { offerAction } from '../player/action.ts'
import { doorBounds, doorCentre, doors, internRadius, roomOf, type Door } from '../simulation/geometry.ts'
import { canHear, canSee } from '../simulation/perception.ts'
import { distance, segmentTouches } from '../simulation/points.ts'
import type { GameState, Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, notify, type System, type World } from '../simulation/world.ts'
import { doorThing, leaveTrace } from '../traces/traces.ts'

export const doorRules = {
  /** From the nearest part of the door. */
  reach: 1.4,
  /** A door that was shut by hand shuts again this long after the last person leaves it. */
  shutsAfter: 3,
  heardWithin: 7,
  /** Moving it while creeping, or leaving it to shut by itself. */
  quietlyHeardWithin: 3,
} as const

/** How far a point is from the nearest part of a doorway. */
export const gapTo = ({ a, b }: Door, { x, z }: Point) => distance({ x, z }, {
  x: Math.min(Math.max(a.x, b.x), Math.max(Math.min(a.x, b.x), x)),
  z: Math.min(Math.max(a.z, b.z), Math.max(Math.min(a.z, b.z), z)),
})

export const isShut = ({ shutDoors }: GameState, { id }: Door) => shutDoors?.includes(id) ?? false
const isSealed = ({ open }: GameState, { between }: Door) => !between.every(room => open.includes(room))

/** Whether anybody is in the doorway. A body stays there until somebody could carry it, so it holds the door too. */
const isBlocked = (world: World, door: Door) => {
  const { minX, maxX, minZ, maxZ } = doorBounds(door)
  return internsOf(world).some(({ outcome, position: { x, z } }) =>
    outcome !== 'released' && outcome !== 'escaped'
    && x > minX - internRadius && x < maxX + internRadius && z > minZ - internRadius && z < maxZ + internRadius)
}

function setDoor(world: World, door: Door, shut: boolean, within: number, by?: Intern) {
  const { state, events } = world
  const others = (state.shutDoors ?? []).filter(id => id !== door.id)
  // Kept in order, so the same doors always make the same barriers.
  state.shutDoors = shut ? [...others, door.id].toSorted() : others
  state.doorsShutAt = { ...state.doorsShutAt }
  if (shut) delete state.doorsShutAt[door.id]
  else state.doorsShutAt[door.id] = state.now + doorRules.shutsAfter
  const position = doorCentre(door)
  events.emit('door', { door: door.id, isShut: shut, intern: by?.id, position, within })
  if (by) leaveTrace(world, doorThing(door), by.id)

  const { nia } = state.interns
  if (by === nia || !canAct(nia) || !canHear(nia, { position, room: roomOf(position) }, within, state)) return
  // The view stops short of the door, which would hide its own middle.
  const share = Math.max(0, 1 - 0.5 / Math.max(0.5, distance(nia.position, position)))
  const edge = {
    x: nia.position.x + (position.x - nia.position.x) * share, z: nia.position.z + (position.z - nia.position.z) * share,
  }
  const heading = headingOf(nia.facing)
  if (!canSee(nia.position, heading, { position: edge, isQuiet: false }, state))
    notify(world, { kind: 'sound', text: shut ? 'A door shuts.' : 'A door opens.', position })
}

/** Open or shut a door by hand. It fails out of reach, on a sealed door, or with somebody in the doorway. */
export function moveDoor(world: World, intern: Intern, door: Door, shut: boolean): boolean {
  const { state } = world
  if (!canAct(intern) || isBusy(world, intern) || isSealed(state, door) || isShut(state, door) === shut) return false
  if (gapTo(door, intern.position) > doorRules.reach || (shut && isBlocked(world, door))) return false
  setDoor(world, door, shut, intern.gait === 'quiet' ? doorRules.quietlyHeardWithin : doorRules.heardWithin, intern)
  return true
}

/** Shut an open door in reach that stands between somebody and a threat. */
export const shutDoorAgainst = (world: World, intern: Intern, threat: Point) => doors.some(door =>
  gapTo(door, intern.position) <= doorRules.reach && segmentTouches(intern.position, threat, doorBounds(door))
  && moveDoor(world, intern, door, true))

function shutLooseDoors(world: World) {
  const { state } = world
  for (const door of doors) {
    if (isSealed(state, door)) {
      // The lockout's own shutter has it from here.
      if (isShut(state, door)) state.shutDoors = state.shutDoors?.filter(id => id !== door.id)
      delete state.doorsShutAt?.[door.id]
      continue
    }
    const shutsAt = state.doorsShutAt?.[door.id]
    if (shutsAt === undefined) continue
    const isHeld = isBlocked(world, door)
      || internsOf(world).some(intern => canAct(intern) && gapTo(door, intern.position) <= doorRules.reach)
    if (isHeld) state.doorsShutAt![door.id] = state.now + doorRules.shutsAfter
    else if (state.now >= shutsAt) setDoor(world, door, true, doorRules.quietlyHeardWithin)
  }
}

export const isShutDoorInReach = ({ state }: World, { position }: Intern) =>
  doors.some(door => isShut(state, door) && !isSealed(state, door) && gapTo(door, position) <= doorRules.reach)

/** Doors stand open until somebody shuts one. It runs after the story, because every other prompt matters more. */
export const stepDoors: System = world => {
  const { state } = world
  const { nia } = state.interns
  shutLooseDoors(world)
  if (!canAct(nia) || isBusy(world, nia) || nia.finishing || nia.healProgress !== undefined || state.offer.state === 'open') return
  const door = doors.filter(each => !isSealed(state, each) && gapTo(each, nia.position) <= doorRules.reach)
    .toSorted((left, right) => gapTo(left, nia.position) - gapTo(right, nia.position))[0]
  if (!door) return
  const shut = !isShut(state, door)
  // Standing in the doorway, there is nothing to shut yet.
  if (shut && isBlocked(world, door)) return
  const prompt = { action: 'door', text: `${shut ? 'Shut' : 'Open'} the door`, label: shut ? 'Shut' : 'Open' } as const
  if (offerAction(world, prompt, door.id + shut)) moveDoor(world, nia, door, shut)
}

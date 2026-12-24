import { isBusy } from '../combat/fighters.ts'
import { barriersFor, crossSeam, keepClear, roomOf } from '../simulation/geometry.ts'
import { add, distance, dot, facingOf, length, limitLength, scale, subtract } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, type World } from '../simulation/world.ts'
import { move, movementRules, type Gait } from './movement.ts'

const strideMetres = { still: Infinity, quiet: 1.05, walk: 1.45, sprint: 1.65 } as const
/** Somebody who gets less far than this in this time is stuck behind people, and squeezes past them. */
const stuck = { metres: 0.8, seconds: 0.8 }
/** `since` is where they last made headway, and `triedFor` is how long they have walked since then. */
type Stride = { restedFor: number; walked: number; since: Point; triedFor: number }
const strides = new WeakMap<Intern, Stride>()

/** The least space between two people who are on their feet. A body on the floor can be stepped over. */
const personalSpace = 0.55
/** In a crowd, nobody steps closer to anybody than this. */
const leastSpace = 0.45
/** How far apart one step brings two people who are too close, such as after one wakes beside the other. */
const makesRoom = 0.02
/** Two people who meet head on each give way to one side, so neither stands still. */
const giveWay = 0.35

/** Whether a step ends almost inside somebody. In a crowd or against a wall, stepping around one person can do that. */
export const isSqueezed = (from: Point, to: Point, others: readonly Point[]): boolean =>
  others.some(other => distance(to, other) < Math.min(leastSpace, distance(from, other)))
export const standingBeside = (world: World, intern: Intern): Point[] =>
  internsOf(world).filter(other => other !== intern && canAct(other)).map(other => other.position)

/** Turn a step into somebody aside, around them. People who already stand closer part a little with every step. */
export function stepAround(from: Point, to: Point, others: readonly Point[], most = personalSpace): Point {
  let next = to
  for (const other of others) {
    const now = distance(from, other)
    const space = Math.min(most, now + makesRoom)
    if (now === 0 || distance(next, other) >= space) continue
    const away = scale(subtract(from, other), 1 / now)
    const side = { x: -away.z, z: away.x }
    const step = subtract(next, from)
    const along = dot(step, side)
    const slide = (along < 0 ? -1 : 1) * Math.max(Math.abs(along), length(step) * giveWay)
    const beside = subtract(add(from, scale(side, slide)), other)
    next = add(other, scale(beside, space / length(beside)))
  }
  return next
}

/** Move one intern for one tick. The player and the rivals share it, so they share every rule. */
export function walk(world: World, intern: Intern, towards: Point, wanted: Gait, seconds: number): void {
  // An attack or an evade holds the feet, and the rest before stamina returns starts after it.
  const busy = isBusy(world, intern)
  const heading = busy ? { x: 0, z: 0 } : limitLength(towards, 1)
  const push = length(heading)
  const stride = strides.get(intern) ?? { restedFor: movementRules.recoveryDelay, walked: 0, since: intern.position, triedFor: 0 }
  strides.set(intern, stride)
  const step = move({ ...intern, restedFor: busy ? 0 : stride.restedFor }, push < 0.05 ? 'still' : intern.isAiming ? 'quiet' : wanted, seconds)
  intern.gait = step.gait
  intern.stamina = step.body.stamina
  stride.restedFor = step.body.restedFor
  if (step.gait === 'still' || distance(stride.since, intern.position) > stuck.metres) Object.assign(stride, { since: intern.position, triedFor: 0 })
  if (step.gait === 'still') return
  stride.triedFor += seconds
  const others = standingBeside(world, intern)
  const space = Math.max(0, personalSpace - Math.max(0, stride.triedFor - stuck.seconds))
  const next = keepClear(
    crossSeam(intern.position, stepAround(intern.position, add(intern.position, scale(heading, step.metres)), others, space), world.state.open),
    barriersFor(world.state))
  // Somebody who has been stuck for a while may squeeze past.
  if (space < personalSpace || !isSqueezed(intern.position, next, others)) intern.position = next
  intern.facing = facingOf(heading)
  intern.room = roomOf(intern.position)
  stride.walked += step.metres * push
  if (stride.walked < strideMetres[step.gait]) return
  stride.walked = 0
  world.events.emit('step', { intern: intern.id, gait: step.gait, position: { ...intern.position } })
}

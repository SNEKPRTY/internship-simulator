import { isBusy } from '../combat/fighters.ts'
import { barriersFor, crossSeam, keepClear, roomOf } from '../simulation/geometry.ts'
import { add, facingOf, length, limitLength, scale } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { move, movementRules, type Gait } from './movement.ts'

const strideMetres = { still: Infinity, quiet: 1.05, walk: 1.45, sprint: 1.65 } as const
type Stride = { restedFor: number; walked: number }
const strides = new WeakMap<Intern, Stride>()

/** Move one intern for one tick. The player and the rivals share it, so they share every rule. */
export function walk(world: World, intern: Intern, towards: Point, wanted: Gait, seconds: number): void {
  // An attack or an evade holds the feet, and the rest before stamina returns starts after it.
  const busy = isBusy(world, intern)
  const heading = busy ? { x: 0, z: 0 } : limitLength(towards, 1)
  const push = length(heading)
  const stride = strides.get(intern) ?? { restedFor: movementRules.recoveryDelay, walked: 0 }
  strides.set(intern, stride)
  const step = move({ ...intern, restedFor: busy ? 0 : stride.restedFor }, push < 0.05 ? 'still' : wanted, seconds)
  intern.gait = step.gait
  intern.stamina = step.body.stamina
  stride.restedFor = step.body.restedFor
  if (step.gait === 'still') return
  const wantedPlace = crossSeam(intern.position, add(intern.position, scale(heading, step.metres)), world.state.open)
  intern.position = keepClear(wantedPlace, barriersFor(world.state.open))
  intern.facing = facingOf(heading)
  intern.room = roomOf(intern.position)
  stride.walked += step.metres * push
  if (stride.walked < strideMetres[step.gait]) return
  stride.walked = 0
  world.events.emit('step', { intern: intern.id, gait: step.gait, position: { ...intern.position } })
}

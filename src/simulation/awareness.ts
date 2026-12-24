import { headingOf } from '../combat/fighters.ts'
import { move } from '../interns/movement.ts'
import { onMapOf } from './geometry.ts'
import { canHear, canSee } from './perception.ts'
import { distance } from './points.ts'
import type { GameState, Intern } from './types.ts'

/** Somebody who keeps low or stands still is hidden by low furniture. */
export const isStillOrQuiet = ({ gait }: Intern) => gait === 'quiet' || gait === 'still'

/** How far this intern's footsteps carry now. */
export const stepsHeardWithin = (intern: Intern) => move({ ...intern, restedFor: 0 }, intern.gait, 0).heardWithin

const isAwake = (intern: Intern) => !intern.outcome && intern.knockedOutUntil === undefined
const rivalsOf = ({ interns }: GameState) => Object.values(interns).filter(intern => intern.id !== 'nia' && isAwake(intern))

const sees = (from: Intern, to: Intern, state: GameState) =>
  canSee(from.position, headingOf(from.facing), { position: to.position, isQuiet: isStillOrQuiet(to) }, state)

/** The rivals who are sure of somebody and have Nia in view, nearest first. One who only sees somebody else does not count. */
export function watchersOfNia(state: GameState): Intern[] {
  const { nia } = state.interns
  const metresTo = ({ position }: Intern) => distance(onMapOf(nia.position, position), nia.position)
  return rivalsOf(state)
    .filter(rival => rival.mood === 'confirmed' && sees(rival, nia, state))
    .toSorted((a, b) => metresTo(a) - metresTo(b))
}
export const isNiaWatched = (state: GameState) => watchersOfNia(state).length > 0

/** Whether Nia herself can see or hear a rival who is looking for somebody. */
export function noticesSearch(state: GameState): boolean {
  const { nia } = state.interns
  return isAwake(nia) && rivalsOf(state).some(rival =>
    (rival.mood === 'investigating' || rival.mood === 'searching') &&
    (sees(nia, rival, state) || canHear(nia, rival, stepsHeardWithin(rival), state)))
}

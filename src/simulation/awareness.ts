import { headingOf } from '../combat/fighters.ts'
import { move } from '../interns/movement.ts'
import { canHear, canSee } from './perception.ts'
import type { GameState, Intern } from './types.ts'

const isStillOrQuiet = ({ gait }: Intern) => gait === 'quiet' || gait === 'still'

/** How far this intern's footsteps carry now. */
export const stepsHeardWithin = (intern: Intern) => move({ ...intern, restedFor: 0 }, intern.gait, 0).heardWithin

const isAwake = (intern: Intern) => !intern.outcome && intern.knockedOutUntil === undefined
const rivalsOf = ({ interns }: GameState) => Object.values(interns).filter(intern => intern.id !== 'nia' && isAwake(intern))

const sees = (from: Intern, to: Intern, { open }: GameState) =>
  canSee(from.position, headingOf(from.facing), { position: to.position, isQuiet: isStillOrQuiet(to) }, open)

/** Rivals who are sure of somebody and have Nia in view. A rival who only sees somebody else does not count. */
export const watchersOfNia = (state: GameState) =>
  rivalsOf(state).filter(rival => rival.mood === 'confirmed' && sees(rival, state.interns.nia, state))
export const isNiaWatched = (state: GameState) => watchersOfNia(state).length > 0

/** Whether Nia herself can see or hear a rival who is looking for somebody. */
export function noticesSearch(state: GameState): boolean {
  const { nia } = state.interns
  return isAwake(nia) && rivalsOf(state).some(rival =>
    (rival.mood === 'investigating' || rival.mood === 'searching') &&
    (sees(nia, rival, state) || canHear(nia, rival, stepsHeardWithin(rival), state.open)))
}

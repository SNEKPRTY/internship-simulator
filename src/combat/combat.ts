import { internsOf, type System } from '../simulation/world.ts'
import { continueFinisher } from './finishers.ts'
import { showFinisherPrompt, stepPlayerCombat } from './player-combat.ts'
import { continueStrike } from './strikes.ts'

export { downedInReach, headingOf, isBusy } from './fighters.ts'
export { beginFinisher, finishingOf, stopFinisher } from './finishers.ts'
export { combatRules, type FinisherKind } from './rules.ts'
export { evade, strike } from './strikes.ts'

/** Rivals start their moves in their own step, which runs first. Everything then plays out here for everyone. */
export const stepCombat: System = (world, input, seconds) => {
  stepPlayerCombat(world, input)
  for (const intern of internsOf(world)) continueStrike(world, intern, seconds)
  for (const intern of internsOf(world)) continueFinisher(world, intern)
  showFinisherPrompt(world)
}

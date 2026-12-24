import { internsOf, type System } from '../simulation/world.ts'
import { continueFinisher } from './finishers.ts'
import { showFinisherPrompt, stepPlayerCombat } from './player-combat.ts'
import { continueStrikes } from './strikes.ts'
import { continueSurrender, answerYielding, reconsider } from './surrender.ts'
import { continueReload } from './weapons.ts'

export { blowOf, downedInReach, headingOf, isBusy } from './fighters.ts'
export { beginFinisher, finishingOf, stopFinisher } from './finishers.ts'
export { combatRules, type FinisherKind } from './rules.ts'
export { evade, strike } from './strikes.ts'
export { acceptSurrender, stepYield, surrender, withdrawSurrender } from './surrender.ts'
export { leaveRounds, takeRounds } from './rounds.ts'
export { aim, lower, reload, shoot } from './weapons.ts'

/** Rivals start their moves in their own step, which runs first. Everything then plays out here for everyone. */
export const stepCombat: System = (world, input, seconds) => {
  reconsider(world, input)
  stepPlayerCombat(world, input)
  continueStrikes(world, seconds)
  for (const intern of internsOf(world)) continueFinisher(world, intern)
  for (const intern of internsOf(world)) continueSurrender(world, intern)
  answerYielding(world)
  for (const intern of internsOf(world)) continueReload(world, intern)
  showFinisherPrompt(world, input)
}

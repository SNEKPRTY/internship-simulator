import mitt from 'mitt'
import { stepCombat, stepYield } from '../combat/combat.ts'
import { stepDoors } from '../doors/doors.ts'
import { stepExits } from '../exits/exits.ts'
import { isInGas } from '../lockout/pocket.ts'
import { stepItems } from '../items/items.ts'
import { stepLockout } from '../lockout/schedule.ts'
import { stepPlayer } from '../player/player.ts'
import { stepNiasDeals } from '../rivals/nias-deals.ts'
import { stepRivals } from '../rivals/rivals.ts'
import { isClockPaused } from '../story/missing-file.ts'
import { stepScene, stepStory } from '../story/offer.ts'
import { stepDepartures } from '../round/departures.ts'
import { stepTraces } from '../traces/traces.ts'
import { stepVault } from '../vault/vault.ts'
import { seededRandom } from './random.ts'
import { startState } from './starts.ts'
import { tickSeconds, type CreateSimulation, type GameEvents, type GameState } from './types.ts'
import type { System, World } from './world.ts'

/** The order is part of the rules. The clock comes after everyone has moved, and then Nia hears who is gone. */
const systems: readonly System[] = [stepPlayer, stepItems, stepExits, stepRivals, stepCombat, stepTraces, stepStory, stepVault, stepDoors, stepYield, stepNiasDeals, stepLockout, stepDepartures]

export function decidePhase(state: GameState) {
  const { nia } = state.interns
  if (nia.outcome === 'released' || nia.outcome === 'escaped') state.phase = 'won'
  else if (nia.outcome || state.slots === 0) {
    state.phase = 'lost'
    state.lostTo = !nia.outcome ? 'no places left' : isInGas(state, nia) ? 'gas' : 'fight'
  }
}

export const createSimulation: CreateSimulation = (seed, start) => {
  const random = seededRandom(seed)
  const world: World = { state: startState(seed, start, random), random, events: mitt<GameEvents>() }
  return {
    state: world.state,
    events: world.events,
    step(input) {
      if (world.state.phase !== 'playing') return
      stepScene(world, input, tickSeconds)
      if (isClockPaused(world.state.scenes)) return
      for (const step of systems) step(world, input, tickSeconds)
      decidePhase(world.state)
    },
  }
}

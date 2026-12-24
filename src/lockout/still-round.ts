import mitt from 'mitt'
import { stepDoors } from '../doors/doors.ts'
import { stepExits } from '../exits/exits.ts'
import { stepItems } from '../items/items.ts'
import { stepPlayer } from '../player/player.ts'
import { seededRandom } from '../simulation/random.ts'
import { decidePhase } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { tickSeconds, type CreateSimulation, type GameEvents } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { stepLockout } from './schedule.ts'

/** For tests: a round where rivals stand still and nobody fights or talks, so only lockouts and exits decide it. */
export const createStillRound: CreateSimulation = (seed, start) => {
  const random = seededRandom(seed)
  const world: World = { state: startState(seed, start, random), random, events: mitt<GameEvents>() }
  return {
    state: world.state,
    events: world.events,
    step(input) {
      if (world.state.phase !== 'playing') return
      for (const step of [stepPlayer, stepItems, stepExits, stepDoors, stepLockout]) step(world, input, tickSeconds)
      decidePhase(world.state)
    },
  }
}

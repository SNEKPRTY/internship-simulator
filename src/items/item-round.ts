import mitt from 'mitt'
import { stepPlayer } from '../player/player.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type InternId, type Item, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { stepItems } from './items.ts'

export const here = { x: 4, z: 9 }

/** For tests: a round with an empty floor, where only Nia's items and the shelves matter. */
export function itemRound(seed = 3) {
  const random = seededRandom(seed)
  const world: World = { state: startState(seed, 'normal', random), random, events: mitt<GameEvents>() }
  const { state } = world
  const { nia } = state.interns
  const place = (id: InternId, position: Point) =>
    Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      for (const step of [stepPlayer, stepItems]) step(world, { ...idleInput, ...input }, tickSeconds)
      state.now += tickSeconds
    }
  }
  const press = (input: Partial<Input>) => {
    run(tickSeconds)
    run(tickSeconds, input)
    run(tickSeconds)
  }
  const lay = (item: Item, position: Point, id = `test ${item}`) => state.pickups.push({ id, item, position: { ...position } })
  state.pickups = []
  place('nia', here)
  return { world, state, nia, place, run, press, lay }
}

import { expect, test } from 'bun:test'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput, tickSeconds } from '../simulation/types.ts'

test('rivals search shelves too, and leave Nia signs of it', () => {
  let searches = 0
  let traces = 0
  for (const seed of [1, 2, 3]) {
    const { state, events, step } = createSimulation(seed, 'normal')
    events.on('search', ({ intern, stage }) => { if (intern !== 'nia' && stage === 'finished') searches += 1 })
    for (let tick = 0; tick < 75 / tickSeconds && state.phase === 'playing'; tick++) step({ ...idleInput, sceneFinished: true })
    traces += Object.keys(state.traces ?? {}).filter(id => id.startsWith('shelf')).length
  }
  expect(searches).toBeGreaterThan(1)
  expect(traces).toBeGreaterThan(0)
}, 30_000)

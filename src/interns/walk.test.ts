import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { seededRandom } from '../simulation/random.ts'
import { distance } from '../simulation/points.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput, type Intern } from '../simulation/types.ts'
import { startState } from '../simulation/starts.ts'
import type { World } from '../simulation/world.ts'
import { stepAround, walk } from './walk.ts'

const isDown = ({ outcome, knockedOutUntil }: Intern) => outcome !== undefined || knockedOutUntil !== undefined

/** One rival at a place, with everybody but Nia out of the round. */
function lonely(position: { x: number; z: number }) {
  const random = seededRandom(1)
  const world: World = { state: startState(1, 'normal', random), random, events: mitt() }
  const { aaron, celeste, marisol } = world.state.interns
  for (const other of [celeste, marisol]) other.outcome = 'released'
  aaron.position = position
  return { world, rival: aaron }
}

test('two people who meet head on pass each other without touching', () => {
  let one = { x: 0, z: 0 }
  let two = { x: 4, z: 0 }
  let closest = Infinity
  for (let tick = 0; tick < 120; tick++) {
    one = stepAround(one, { x: one.x + 0.05, z: one.z }, [two])
    two = stepAround(two, { x: two.x - 0.05, z: two.z }, [one])
    closest = Math.min(closest, distance(one, two))
  }
  expect(closest).toBeGreaterThan(0.54)
  expect(one.x).toBeGreaterThan(4)
  expect(two.x).toBeLessThan(0)
})

test('somebody who starts too close can always walk away', () => {
  const away = stepAround({ x: 0.1, z: 0 }, { x: 0.15, z: 0 }, [{ x: 0, z: 0 }])
  expect(away.x).toBeCloseTo(0.15)
  expect(stepAround({ x: 0, z: 0 }, { x: 0.05, z: 0 }, [{ x: 0, z: 0 }])).toEqual({ x: 0.05, z: 0 })
})

test('people hardly ever overlap in whole rounds, and only to squeeze past', () => {
  let [pairs, overlaps] = [0, 0]
  /** Somebody who has just woken beside another needs a moment to step away. */
  const wake = 1.5
  for (let seed = 1; seed <= 6; seed++) {
    const { state, step } = createSimulation(seed, 'normal')
    const downAt = new Map(Object.values(state.interns).map(intern => [intern, state.now]))
    for (let tick = 0; tick < 60 * 400 && state.phase === 'playing'; tick++) {
      step({ ...idleInput, sceneFinished: true })
      for (const intern of downAt.keys()) if (isDown(intern)) downAt.set(intern, state.now)
      const up = Object.values(state.interns).filter(intern => state.now - downAt.get(intern)! > wake)
      for (const [index, one] of up.entries())
        for (const other of up.slice(index + 1)) {
            pairs++
            if (distance(one.position, other.position) < 0.25) overlaps++
          }
    }
  }
  // Eight people make 28 pairs, so this counts each pair in each tick. It equals 0.002 of all ticks for four people.
  expect(overlaps / pairs).toBeLessThan(0.002 / 6)
}, 30_000)

test('somebody who stands in a doorway does not hold a rival up for long', () => {
  // The door between the lobby and the meeting suite runs from z 2 to z 4 at x 14.
  for (const z of [2.4, 3, 3.6])
    for (const blockedAt of [2.4, 3, 3.6]) {
      const { world, rival } = lonely({ x: 13, z })
      world.state.interns.nia.position = { x: 14, z: blockedAt }
      let seconds = 0
      for (; seconds < 6 && rival.position.x < 15; seconds += 1 / 60) walk(world, rival, { x: 1, z: 0 }, 'walk', 1 / 60)
      expect(seconds).toBeLessThan(3)
    }
})

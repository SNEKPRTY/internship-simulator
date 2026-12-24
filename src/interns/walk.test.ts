import { expect, test } from 'bun:test'
import { distance } from '../simulation/points.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput, type Intern } from '../simulation/types.ts'
import { stepAround } from './walk.ts'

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

test('nobody stands inside anybody else in whole rounds', () => {
  const isUp = ({ outcome, knockedOutUntil }: Intern) => !outcome && knockedOutUntil === undefined
  let closest = Infinity
  for (let seed = 1; seed <= 6; seed++) {
    const { state, step } = createSimulation(seed, 'normal')
    for (let tick = 0; tick < 60 * 400 && state.phase === 'playing'; tick++) {
      const wasUp = new Set(Object.values(state.interns).filter(isUp))
      step({ ...idleInput, sceneFinished: true })
      const up = Object.values(state.interns).filter(intern => isUp(intern) && wasUp.has(intern))
      for (const [index, one] of up.entries())
        for (const other of up.slice(index + 1)) closest = Math.min(closest, distance(one.position, other.position))
    }
  }
  // A dodge or a wall may still press two people together, but never into each other.
  expect(closest).toBeGreaterThan(0.3)
}, 30_000)

import { expect, test } from 'bun:test'
import { barriersFor, internRadius } from './geometry.ts'
import { findPath } from './navigation.ts'
import { direction } from './points.ts'
import { createSimulation } from './simulation.ts'
import { idleInput, startKinds, tickSeconds, type Simulation } from './types.ts'

function run({ step }: Simulation, seconds: number, input = idleInput) {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(input)
}

/** Walk Nia along the public route until she is out of the closing room. */
function followRoute(simulation: Simulation) {
  const { state } = simulation
  const goal = state.warning!.routes[state.interns.nia.room]!.at(-1)!
  const target = { G1: { x: 7, z: 6 }, G2: { x: 20, z: 6 }, G3: { x: 7, z: 18 }, G4: { x: 20, z: 18 } }[goal as 'G1']
  while (state.phase === 'playing' && state.interns.nia.room !== goal && state.warning) {
    const next = findPath(state.interns.nia.position, target, state.open)?.[0]
    simulation.step({ ...idleInput, move: next ? direction(state.interns.nia.position, next) : idleInput.move })
  }
}

test('one seed and one set of inputs always give the same round', () => {
  const results = [1, 2].map(() => {
    const simulation = createSimulation(7, 'normal')
    run(simulation, 30, { ...idleInput, move: { x: 0.6, z: 0.8 } })
    run(simulation, 200)
    return JSON.stringify(simulation.state)
  })
  expect(results[0]).toBe(results[1]!)
})

test('nobody can walk through a wall', () => {
  const simulation = createSimulation(3, 'normal')
  run(simulation, 12, { ...idleInput, move: { x: -1, z: 0 } })
  const { nia } = simulation.state.interns
  expect(nia.position.x).toBeGreaterThanOrEqual(internRadius)
  expect(barriersFor(simulation.state.open).standing.length).toBeGreaterThan(4)
})

test('a severely injured player with no stamina follows the warning out in time', () => {
  for (const at of [{ x: 1, z: 1 }, { x: 25, z: 1 }, { x: 1, z: 23 }, { x: 25, z: 22 }]) {
    const simulation = createSimulation(5, 'before-warning-severe')
    simulation.state.interns.nia.position = at
    // This measures the route and the clock, so nobody interferes. Knocked-out rivals still count towards the crowd.
    for (const rival of Object.values(simulation.state.interns)) if (rival.id !== 'nia') rival.knockedOutUntil = Infinity
    run(simulation, 1 / 60)
    while (!simulation.state.warning) run(simulation, tickSeconds)
    const { sealsAt, closing } = simulation.state.warning
    if (!closing.includes(simulation.state.interns.nia.room)) continue
    run(simulation, 6)
    followRoute(simulation)
    expect(simulation.state.phase).toBe('playing')
    expect(sealsAt - simulation.state.now).toBeGreaterThan(5)
  }
})

test('staying in a sealed room is fatal, and the last two are released', () => {
  const simulation = createSimulation(5, 'normal')
  run(simulation, 60 + 45 + 45 * 2 + 200)
  const outcomes = Object.values(simulation.state.interns).map(intern => intern.outcome)
  expect(simulation.state.phase).not.toBe('playing')
  expect(outcomes.filter(outcome => outcome === 'released').length + simulation.state.slots).toBeLessThanOrEqual(2)
})

test('every start plays on without an error', () => {
  for (const start of startKinds) {
    const simulation = createSimulation(11, start)
    expect(simulation.state.phase).toBe('playing')
    run(simulation, 5)
    expect(simulation.state.now).toBeGreaterThan(4.9)
  }
})

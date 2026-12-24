import { expect, test } from 'bun:test'
import { copierPosition, roomOf } from '../simulation/geometry.ts'
import { canHear } from '../simulation/perception.ts'
import { createStillRound } from '../lockout/still-round.ts'
import { idleInput, tickSeconds, type Input, type InternId, type Point, type Simulation } from '../simulation/types.ts'
import { copierRules, runCopier } from './copier.ts'

const run = ({ step }: Simulation, seconds: number, input: Input = idleInput) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(input)
}
const press = (simulation: Simulation) => {
  run(simulation, 0.1)
  run(simulation, 0.1, { ...idleInput, action: true })
}
const place = ({ state }: Simulation, id: InternId, position: Point) =>
  Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
const runBy = ({ state, events }: Simulation, id: InternId) =>
  runCopier({ state, events, random: () => 0 }, state.interns[id])
const beside = { x: copierPosition.x, z: copierPosition.z - 0.9 }

function atCopier() {
  const simulation = createStillRound(7, 'normal')
  const sounds: Point[] = []
  simulation.events.on('diversion', ({ position }) => sounds.push(position))
  place(simulation, 'nia', beside)
  return { simulation, sounds }
}

test('Nia runs the copier once for each press, and the sound comes from the copier', () => {
  const { simulation, sounds } = atCopier()
  run(simulation, 0.1)
  expect(simulation.state.prompt?.action).toBe('diversion')
  run(simulation, 1, { ...idleInput, action: true })
  expect(sounds).toEqual([copierPosition])
  expect(simulation.state.notices.at(-1)).toMatchObject({ kind: 'sound', position: copierPosition })
})

test('the copier has to finish before it runs again', () => {
  const { simulation, sounds } = atCopier()
  press(simulation)
  expect(simulation.state.prompt).toBeUndefined()
  press(simulation)
  expect(sounds).toHaveLength(1)
  run(simulation, copierRules.runSeconds)
  press(simulation)
  expect(sounds).toHaveLength(2)
})

test('it only runs for somebody awake, beside it, in an open room', () => {
  const { simulation, sounds } = atCopier()
  const { interns } = simulation.state
  place(simulation, 'aaron', { x: 16, z: 13 })
  expect(runBy(simulation, 'aaron')).toBe(false)
  place(simulation, 'aaron', beside)
  interns.aaron.knockedOutUntil = 5
  expect(runBy(simulation, 'aaron')).toBe(false)
  interns.aaron.knockedOutUntil = undefined
  simulation.state.open = ['G1', 'G2', 'G3']
  expect(runBy(simulation, 'aaron')).toBe(false)
  simulation.state.open = ['G1', 'G2', 'G3', 'G4']
  expect(runBy(simulation, 'aaron')).toBe(true)
  expect(sounds).toHaveLength(1)
})

test('rivals can tell the tick it ran, and a rival next door can hear it', () => {
  const { simulation } = atCopier()
  runBy(simulation, 'nia')
  const { state } = simulation
  expect(state.copierRanAt).toBe(state.now)
  const copier = { position: copierPosition, room: 'G4' as const }
  expect(canHear({ position: { x: 9, z: 20 }, room: 'G3' }, copier, copierRules.heardWithin, state.open)).toBe(true)
  expect(canHear({ position: { x: 1, z: 1 }, room: 'G1' }, copier, copierRules.heardWithin, state.open)).toBe(false)
})

test('Nia only reads about a copier she could hear', () => {
  const { simulation } = atCopier()
  place(simulation, 'nia', { x: 1, z: 1 })
  place(simulation, 'aaron', beside)
  runBy(simulation, 'aaron')
  expect(simulation.state.notices).toHaveLength(0)
})

test('the last use keeps its time and its user, and no message names them', () => {
  const { simulation } = atCopier()
  const { state } = simulation
  place(simulation, 'aaron', beside)
  runBy(simulation, 'aaron')
  const ranAt = state.now
  run(simulation, 20)
  expect(state).toMatchObject({ copierRanAt: ranAt, copierRanBy: 'aaron' })
  expect(state.notices.some(({ text }) => text.includes('Aaron'))).toBe(false)
  runBy(simulation, 'nia')
  expect(state.copierRanBy).toBe('nia')
})

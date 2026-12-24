import { expect, test } from 'bun:test'
import { createSimulation } from '../simulation/simulation.ts'
import { roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { idleInput, tickSeconds, type Point } from '../simulation/types.ts'
import { itemRound } from './item-round.ts'
import { itemRules } from './rules.ts'

const { radio: rules } = itemRules

function withRadio() {
  const round = itemRound()
  const sounds: { at: number; position: Point; within?: number }[] = []
  round.world.events.on('diversion', ({ position, within }) => sounds.push({ at: round.state.now, position, within }))
  round.nia.carrying.push('radio')
  // Along the west side of the lobby, towards the entrance.
  round.place('nia', { x: 1.6, z: 9 })
  round.nia.facing = Math.PI
  return { ...round, sounds }
}

test('a radio slides ahead, waits, then sounds from where it stopped', () => {
  const { state, nia, press, run, sounds } = withRadio()
  run(tickSeconds)
  const landing = { ...state.radioLanding! }
  const start = state.now
  press({ place: true })
  expect(nia.carrying).toEqual([])
  expect(state.radios).toHaveLength(1)
  expect(state.radios![0]!.position).toEqual(landing)
  expect(distance(nia.position, landing)).toBeCloseTo(rules.metres, 1)
  run(rules.waits / 2)
  expect(sounds).toHaveLength(0)
  run(rules.waits)
  expect(sounds[0]).toMatchObject({ position: landing, within: rules.heardWithin })
  expect(sounds[0]!.at - start).toBeGreaterThanOrEqual(rules.waits)
})

test('it is used up once and falls silent', () => {
  const { state, press, run, sounds } = withRadio()
  press({ place: true })
  run(rules.waits + rules.plays + 1)
  expect(sounds).toHaveLength(rules.plays / rules.every)
  expect(state.radios).toEqual([])
  press({ place: true })
  run(rules.waits + 1)
  expect(sounds).toHaveLength(rules.plays / rules.every)
})

test('walls and furniture stop it on Nia\'s side', () => {
  const { state, nia, place, run } = withRadio()
  place('nia', { x: 7.5, z: 11 })
  nia.facing = 0
  run(tickSeconds)
  expect(state.radioLanding!.z).toBeLessThan(12)
  expect(roomOf(state.radioLanding!)).toBe('G1')
})

test('there is no landing mark without a radio', () => {
  const { state, nia, run } = withRadio()
  nia.carrying.length = 0
  run(tickSeconds)
  expect(state.radioLanding).toBeUndefined()
})

test('a rival who hears it goes to look there, away from Nia', () => {
  const simulation = createSimulation(9, 'normal')
  const { state, step } = simulation
  const put = (id: 'nia' | 'marisol', position: Point) => Object.assign(state.interns[id], { position, room: roomOf(position) })
  for (const { id } of Object.values(state.interns)) if (id !== 'nia' && id !== 'marisol') state.interns[id].outcome = 'incapacitated'
  state.slots = 1
  put('nia', { x: 20, z: 10.2 })
  put('marisol', { x: 20, z: 2 })
  state.interns.nia.carrying.push('radio')
  state.interns.nia.facing = -Math.PI / 2
  step({ ...idleInput, place: true })
  const at = state.radios![0]!.position
  const before = distance(state.interns.marisol.position, at)
  const moods = new Set<string>()
  let nearest = before
  for (let tick = 0; tick < 9 / tickSeconds; tick++) {
    step({ ...idleInput, quiet: true })
    moods.add(state.interns.marisol.mood)
    nearest = Math.min(nearest, distance(state.interns.marisol.position, at))
  }
  expect(moods.has('investigating')).toBe(true)
  expect(nearest).toBeLessThan(before - 1)
})

test('it goes where the player looks, even when Nia faces another way', () => {
  const { state, nia, run } = withRadio()
  nia.facing = 0
  run(tickSeconds, { look: { x: 0, z: -1 } })
  expect(state.radioLanding!.z).toBeLessThan(nia.position.z - 5)
})

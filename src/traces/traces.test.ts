import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { copierPosition, roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { stepTraces, traceRules, wordsFor } from './traces.ts'

const lobbyDoor = 'door G3-G1'
const besideDoor = { x: 4, z: 10.8 }

function round() {
  const random = seededRandom(3)
  const world: World = { state: startState(3, 'normal', random), random, events: mitt<GameEvents>() }
  const place = (id: InternId, position: Point) =>
    Object.assign(world.state.interns[id], { position: { ...position }, room: roomOf(position) })
  const run = (seconds: number) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      stepTraces(world, idleInput, tickSeconds)
      world.state.now += tickSeconds
    }
  }
  /** One intern goes from the lobby into visitor administration. */
  const cross = (id: InternId) => {
    place(id, { x: 4, z: 11.5 })
    run(tickSeconds)
    place(id, { x: 4, z: 12.5 })
    run(tickSeconds)
    place(id, { x: 12, z: 22 })
  }
  place('nia', { x: 1, z: 1 })
  run(tickSeconds)
  return { world, state: world.state, place, run, cross }
}

test('the same doorway reads differently with and without somebody having just moved through it', () => {
  const quiet = round()
  quiet.run(10)
  quiet.place('nia', besideDoor)
  quiet.run(2)
  expect(quiet.state.reading).toMatchObject({ thing: lobbyDoor, kind: 'door' })
  expect(quiet.state.reading!.secondsAgo).toBeUndefined()

  const used = round()
  used.cross('aaron')
  used.run(10)
  used.place('nia', besideDoor)
  used.run(2)
  expect(used.state.reading!.secondsAgo).toBeCloseTo(12, 0)
  expect(used.state.reading!.text).toBe('Someone used this door about 10 seconds ago.')
})

test('the signs never say who left them, and grow too old to read', () => {
  const { state, cross, place, run } = round()
  for (const id of ['aaron', 'celeste', 'marisol'] as const) cross(id)
  place('nia', besideDoor)
  run(1)
  expect(JSON.stringify(state.reading)).not.toMatch(/aaron|celeste|marisol/i)
  run(traceRules.fadesAfter)
  expect(state.reading!.secondsAgo).toBeUndefined()
})

test('Nia does not read her own steps', () => {
  const { state, cross, place, run } = round()
  cross('nia')
  place('nia', besideDoor)
  run(2)
  expect(state.reading!.secondsAgo).toBeUndefined()
})

test('checking takes a moment beside the thing, and running past learns nothing', () => {
  const { state, cross, place, run } = round()
  cross('aaron')
  place('nia', besideDoor)
  state.interns.nia.gait = 'sprint'
  run(3)
  expect(state.reading).toBeUndefined()
  state.interns.nia.gait = 'still'
  run(traceRules.checkSeconds / 2)
  expect(state.reading).toBeUndefined()
  run(traceRules.checkSeconds)
  expect(state.reading).toBeDefined()
  place('nia', { x: 1, z: 1 })
  run(tickSeconds)
  expect(state.reading).toBeUndefined()
})

test('she reads the thing beside her, not one behind a wall', () => {
  const { state, cross, place, run } = round()
  cross('aaron')
  // On the lobby side of the wall, a little over a metre from the door in the plan and out of its opening.
  place('nia', { x: 13.5, z: 1 })
  run(1)
  expect(state.reading?.thing).toBe('door G1-G2')
  // The copier stands behind the mailroom shelf from here.
  state.copierRuns = { G4: { at: state.now, by: 'nia' } }
  place('nia', { x: 13.6, z: 23 })
  run(1)
  expect(state.reading).toBeUndefined()
})

test('the copier shows that a rival ran it, once', () => {
  const { state, place, run, world } = round()
  const used: string[] = []
  world.events.on('used', ({ intern, kind }) => used.push(`${intern} ${kind}`))
  Object.assign(state, { copierRuns: { G4: { at: state.now, by: 'marisol' } } })
  run(1)
  expect(used).toEqual(['marisol copier'])
  place('nia', { x: copierPosition.x, z: copierPosition.z - 0.9 })
  run(1)
  expect(state.reading).toMatchObject({ kind: 'copier', text: 'Someone used this copier a few seconds ago.' })
})

test('each check is reported once for the story', () => {
  const { cross, place, run, world } = round()
  const checks: (number | undefined)[] = []
  world.events.on('inspect', ({ secondsAgo }) => checks.push(secondsAgo))
  cross('aaron')
  place('nia', besideDoor)
  run(5)
  expect(checks).toHaveLength(1)
  expect(checks[0]).toBeGreaterThan(0)
})

test('the words get vaguer with age', () => {
  expect([3, 12, 44, 80, undefined].map(seconds => wordsFor('door', seconds))).toEqual([
    'Someone used this door a few seconds ago.', 'Someone used this door about 10 seconds ago.',
    'Someone used this door about 40 seconds ago.', 'Someone used this door over a minute ago.',
    'No sign that anyone else used this door lately.',
  ])
})

test('in a whole round, rivals leave signs by walking about', () => {
  const { state, step } = createSimulation(5, 'normal')
  for (let tick = 0; tick < 40 / tickSeconds && state.phase === 'playing'; tick++) step(idleInput)
  expect(Object.keys(state.traces ?? {}).length).toBeGreaterThan(0)
})

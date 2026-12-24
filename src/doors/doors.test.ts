import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { walk } from '../interns/walk.ts'
import { stepPlayer } from '../player/player.ts'
import { doorCentre, doors, roomOf } from '../simulation/geometry.ts'
import { canHear, canSee, soundDistance } from '../simulation/perception.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { doorRules, isShut, moveDoor, stepDoors } from './doors.ts'

const door = doors.find(({ id }) => id === 'G3-G1')!
const [inLobby, inAdmin] = [{ x: 4, z: 10.8 }, { x: 4, z: 13.2 }]

function round() {
  const random = seededRandom(3)
  const world: World = { state: startState(3, 'normal', random), random, events: mitt<GameEvents>() }
  const { state } = world
  const place = (id: InternId, position: Point) =>
    Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      for (const step of [stepPlayer, stepDoors]) step(world, { ...idleInput, ...input }, tickSeconds)
      state.now += tickSeconds
    }
  }
  const press = () => {
    run(tickSeconds)
    run(tickSeconds, { action: true })
    run(tickSeconds)
  }
  place('nia', inLobby)
  return { world, state, place, run, press }
}

test('every door starts open, and one press shuts it for sight, sound and feet', () => {
  const { world, state, press, run } = round()
  run(tickSeconds)
  expect(state.shutDoors ?? []).toEqual([])
  expect(state.prompt).toMatchObject({ action: 'door', text: 'Shut the door' })
  const ahead = { x: 0, z: 1 }
  const target = { position: inAdmin, isQuiet: false }
  expect(canSee(inLobby, ahead, target, state)).toBe(true)
  const [here, there] = [{ position: inLobby, room: 'G1' as const }, { position: inAdmin, room: 'G3' as const }]
  const openly = soundDistance(here, there, state)
  press()
  expect(isShut(state, door)).toBe(true)
  expect(canSee(inLobby, ahead, target, state)).toBe(false)
  expect(soundDistance(here, there, state)).toBeGreaterThan(openly)
  expect(canHear(here, there, openly, state)).toBe(false)
  for (let tick = 0; tick < 120; tick++) walk(world, state.interns.nia, ahead, 'walk', tickSeconds)
  expect(state.interns.nia.room).toBe('G1')
})

test('another press opens it again', () => {
  const { state, press, run } = round()
  press()
  run(tickSeconds)
  expect(state.prompt).toMatchObject({ action: 'door', text: 'Open the door' })
  press()
  expect(isShut(state, door)).toBe(false)
})

test('a door that opened again shuts by itself, unless somebody stays in reach to hold it', () => {
  const { state, press, run, place } = round()
  press()
  press()
  run(doorRules.shutsAfter * 3)
  expect(isShut(state, door)).toBe(false)
  place('nia', { x: 9, z: 9 })
  run(doorRules.shutsAfter - 0.2)
  expect(isShut(state, door)).toBe(false)
  run(0.4)
  expect(isShut(state, door)).toBe(true)
})

test('a partner can hold it, and a body in the doorway keeps it open', () => {
  const { world, state, place, press, run } = round()
  press()
  press()
  place('nia', { x: 9, z: 9 })
  place('marisol', inAdmin)
  run(doorRules.shutsAfter + 1)
  expect(isShut(state, door)).toBe(false)
  place('marisol', doorCentre(door))
  state.interns.marisol.knockedOutUntil = 999
  run(doorRules.shutsAfter + 1)
  expect(isShut(state, door)).toBe(false)
  expect(moveDoor(world, state.interns.aaron, door, true)).toBe(false)
  place('nia', inLobby)
  expect(moveDoor(world, state.interns.nia, door, true)).toBe(false)
})

test('a sealed door cannot be opened and offers nothing', () => {
  const { world, state, press, run } = round()
  press()
  state.open = ['G1', 'G2', 'G4']
  run(tickSeconds)
  expect(state.prompt).toBeUndefined()
  expect(moveDoor(world, state.interns.nia, door, false)).toBe(false)
})

test('only somebody awake and in reach moves a door', () => {
  const { world, state, place } = round()
  const { aaron } = state.interns
  place('aaron', { x: 10, z: 20 })
  expect(moveDoor(world, aaron, door, true)).toBe(false)
  place('aaron', inAdmin)
  aaron.knockedOutUntil = 9
  expect(moveDoor(world, aaron, door, true)).toBe(false)
  aaron.knockedOutUntil = undefined
  expect(moveDoor(world, aaron, door, true)).toBe(true)
})

test('Nia hears a door she cannot see, without learning who moved it', () => {
  const { world, state, place } = round()
  state.interns.nia.facing = 0
  place('nia', { x: 13, z: 14 })
  place('aaron', inLobby)
  moveDoor(world, state.interns.aaron, door, true)
  expect(state.notices).toHaveLength(0)
  state.interns.nia.facing = Math.PI
  place('nia', { x: 6.8, z: 10 })
  moveDoor(world, state.interns.aaron, door, false)
  expect(state.notices).toMatchObject([{ kind: 'sound', text: 'A door opens.' }])
})

test('rivals open shut doors on their way, so no route breaks', () => {
  for (const seed of [2, 5]) {
    const { state, step, events } = createSimulation(seed, 'normal')
    state.shutDoors = doors.map(({ id }) => id)
    const visits = new Map<InternId, Set<string>>()
    const openers = new Set<InternId | undefined>()
    events.on('door', ({ isShut: shut, intern }) => { if (!shut) openers.add(intern) })
    for (let tick = 0; tick < 50 / tickSeconds && state.phase === 'playing'; tick++) {
      step({ ...idleInput, sceneFinished: true })
      for (const { id, room } of Object.values(state.interns)) visits.set(id, (visits.get(id) ?? new Set()).add(room))
    }
    expect(openers.has('nia')).toBe(false)
    for (const id of ['celeste', 'aaron', 'marisol'] as const) expect([id, visits.get(id)!.size > 1]).toEqual([id, true])
  }
})

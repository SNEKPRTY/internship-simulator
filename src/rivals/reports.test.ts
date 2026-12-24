import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepCombat } from '../combat/combat.ts'
import { issueWarning } from '../lockout/lockout.ts'
import type { RoomId } from '../office/office.ts'
import { roomOf } from '../simulation/geometry.ts'
import { setRegard } from '../simulation/regards.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { mindOf } from './mind.ts'
import { stepRivals } from './rivals.ts'

function stage(places: Partial<Record<InternId, Point>>, open: readonly RoomId[], seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'whole-office', random)
  Object.assign(state, { pickups: [], shelves: [], open: [...open] })
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    if (!place) intern.outcome = 'incapacitated'
    intern.position = { ...(place ?? { x: 1, z: 1 }) }
    intern.room = roomOf(intern.position)
  }
  return { state, random, events: mitt<GameEvents>() }
}
function run(world: World, seconds: number) {
  for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
    stepRivals(world, idleInput, tickSeconds)
    stepCombat(world, idleInput, tickSeconds)
    world.state.now += tickSeconds
  }
}
const heard = ({ state }: World, words: RegExp) => state.notices.some(({ kind, text }) => kind === 'speech' && words.test(text))

// ---- Nolan and the stairs ----

const besideStairs: Point = { x: 4, z: 9.5 }
/** The lobby closes with a long lead, and `keeps` says which rooms stay. */
function closingLobby(id: InternId, keeps: readonly RoomId[], at = besideStairs): World {
  const world = stage({ [id]: at, nia: { x: 2, z: 5 } }, ['G1', ...keeps])
  world.state.interns[id].facing = 0
  world.state.warning = { ...issueWarning(new Set(world.state.open), [], keeps.length, 0, 90), closing: ['G1'], retained: keeps, routes: { G1: ['G1', 'G2'] } }
  return world
}

test('Nolan sees from the landing that the stairs still go through, says so, and takes them at once', () => {
  const world = closingLobby('nolan', ['G2', 'U1'])
  run(world, 1)
  expect(heard(world, /Nolan: .*stairs.*Open office/)).toBe(true)
  run(world, 14)
  expect(world.state.interns.nolan.room).toBe('U1')
})

test('Nolan rules out stairs that lead to a closing room, and leaves another way at once', () => {
  const world = closingLobby('nolan', ['G2'])
  world.state.open = ['G1', 'G2', 'U1']
  world.state.warning = { ...world.state.warning!, closing: ['G1', 'U1'] }
  run(world, 1)
  expect(heard(world, /Nolan: .*dead end/)).toBe(true)
  run(world, 14)
  expect(world.state.interns.nolan.room).toBe('G2')
})

test('Nolan does not call stairs a dead end when the way out goes on through two more closing rooms', () => {
  const world = stage({ nolan: { x: 124, z: 11.2 }, nia: { x: 122, z: 5 } }, ['B1', 'G1', 'U1', 'U2'])
  const route: RoomId[] = ['B1', 'G1', 'U1', 'U2']
  world.state.interns.nolan.facing = Math.PI / 2
  world.state.warning = { ...issueWarning(new Set(world.state.open), [], 1, 0, 90), closing: route.slice(0, 3), retained: ['U2'], routes: { B1: route } }
  run(world, 1)
  expect(heard(world, /dead end/)).toBe(false)
})

test('Nolan does not call stairs a dead end when the way out leads through the closing room behind them', () => {
  const world = stage({ nolan: besideStairs, nia: { x: 2, z: 5 } }, ['G1', 'U1', 'U2'])
  world.state.interns.nolan.facing = 0
  world.state.warning = { ...issueWarning(new Set(world.state.open), [], 1, 0, 90), closing: ['G1', 'U1'], retained: ['U2'], routes: { G1: ['G1', 'U1', 'U2'] } }
  run(world, 1)
  expect(heard(world, /dead end/)).toBe(false)
})

test('nobody else reads the stairs, and neither does Nolan without a view of them', () => {
  const aaron = closingLobby('aaron', ['G2', 'U1'])
  run(aaron, 1)
  expect(mindOf(aaron.state.interns.aaron, 0).isLeavingFor).toBeUndefined()
  const hidden = closingLobby('nolan', ['G2', 'U1'], { x: 12, z: 10 })
  run(hidden, 0.1)
  expect(mindOf(hidden.state.interns.nolan, 0).isLeavingFor).toBeUndefined()
})

// ---- Ellis and old news ----

const heal = { id: 'heal-9', item: 'heal' as const, position: { x: 18.5, z: 14.5 } }
/** Ellis and Aaron talk in the client suite. Both saw a heal, and only Ellis can see that it is gone. */
function oldNews(isBlamed = false): World {
  const world = stage({ ellis: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 }, nia: { x: 19.5, z: 13.5 } }, ['G2', 'G3', 'G4'])
  const { ellis, aaron } = world.state.interns
  aaron.facing = Math.PI
  world.state.pickups.push({ ...heal, takenBy: 'celeste' })
  for (const each of [ellis, aaron]) mindOf(each, 0).heals.set(heal.id, heal.position)
  if (isBlamed) setRegard(ellis, 'aaron', 'blames')
  return world
}

test('Ellis tells somebody that a heal they remember is gone, once he has seen that himself', () => {
  const world = oldNews()
  const { aaron } = world.state.interns
  run(world, 2)
  expect(heard(world, /Ellis: Aaron, .*heal.*gone/)).toBe(true)
  expect(mindOf(aaron, 0).heals.has(heal.id)).toBe(false)
})

test('Ellis keeps it to himself when he blames them, and says nothing about a heal that is still there', () => {
  const blamed = oldNews(true)
  run(blamed, 2)
  expect(heard(blamed, /gone/)).toBe(false)
  const fresh = oldNews()
  fresh.state.pickups[0]!.takenBy = undefined
  run(fresh, 2)
  expect(heard(fresh, /gone/)).toBe(false)
  expect(mindOf(fresh.state.interns.aaron, 0).heals.has(heal.id)).toBe(true)
})

test('Ellis tells somebody that a way out they remember is used up', () => {
  const world = oldNews()
  const { ellis, aaron } = world.state.interns
  mindOf(ellis, 0).gone.set('exit G4', { what: 'way out', room: 'G4' })
  mindOf(aaron, 0).exits.set('G4', { x: 14.8, z: 23.2 })
  run(world, 2)
  expect(heard(world, /Ellis: Aaron, the way out in Mailroom.*gone/)).toBe(true)
  expect(mindOf(aaron, 0).exits.has('G4')).toBe(false)
})

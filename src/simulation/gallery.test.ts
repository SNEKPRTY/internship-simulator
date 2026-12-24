import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { bearing } from '../interface/hud.ts'
import { roomIds } from '../office/office.ts'
import { mindOf } from '../rivals/mind.ts'
import { look } from '../rivals/senses.ts'
import { watchersOfNia } from './awareness.ts'
import { canSee, hasClearView } from './perception.ts'
import { createSimulation } from './simulation.ts'
import type { Point } from './types.ts'
import type { World } from './world.ts'

const floor = { open: [...roomIds] }
const sees = (from: Point, position: Point, isQuiet = false) => hasClearView(from, { position, isQuiet }, floor)
/** At the gallery's rail, and in the open lobby in front of it. */
const [rail, lobby] = [{ x: 67, z: 5.5 }, { x: 8, z: 1.5 }]

test('somebody at the rail and somebody in the open lobby see each other', () => {
  expect([sees(rail, lobby), sees(lobby, rail)]).toEqual([true, true])
  expect(canSee(rail, { x: 0, z: -1 }, { position: lobby, isQuiet: false }, floor)).toBe(true)
  // It still matters which way they look.
  expect(canSee(rail, { x: 0, z: 1 }, { position: lobby, isQuiet: false }, floor)).toBe(false)
})

test('nobody sees through the gallery floor', () => {
  expect(sees(rail, { x: 7, z: 7.5 })).toBe(false)
  expect(sees({ x: 7, z: 7.5 }, rail)).toBe(false)
  // Far behind the rail, its edge hides the lobby.
  expect(sees({ x: 67, z: 9.4 }, { x: 8, z: 3 })).toBe(false)
  expect(sees({ x: 8, z: 3 }, { x: 67, z: 9.4 })).toBe(false)
})

test('keeping quiet hides somebody behind the rail, but not from a person above', () => {
  expect(sees(lobby, rail, true)).toBe(false)
  expect(sees(rail, lobby, true)).toBe(true)
})

test('a column hides whoever stands behind it', () => {
  expect(sees({ x: 62.45, z: 5.5 }, { x: 2.45, z: 1 })).toBe(false)
  expect(sees({ x: 62.45, z: 5.5 }, { x: 5, z: 1 })).toBe(true)
})

test('no other rooms on different floors see each other', () => {
  expect(sees(rail, { x: 20, z: 3 })).toBe(false)
  expect(sees({ x: 80, z: 5.5 }, lobby)).toBe(false)
  expect(sees(lobby, { x: 127, z: 1.5 })).toBe(false)
  expect(sees(rail, { x: 127, z: 1.5 })).toBe(false)
})

test('the screen points at somebody on the gallery, not at the other end of the map', () => {
  expect(Math.round(bearing(lobby, { x: 68, z: 5.5 }, 0))).toBe(0)
})

test('a rival at the rail notices Nia walking below, and then the screen can warn her', () => {
  const { state } = createSimulation(3, 'normal')
  const world: World = { state, random: () => 0.5, events: mitt() }
  const { nia, aaron } = state.interns
  Object.assign(state, { open: [...roomIds], roundRooms: roomIds })
  Object.assign(nia, { position: lobby, room: 'G1', gait: 'walk' })
  Object.assign(aaron, { position: rail, room: 'U1', facing: Math.PI })
  const mind = mindOf(aaron, state.now)
  for (let tick = 0; tick < 60 * 3; tick++) look(world, aaron, mind, 1 / 60)
  expect(mind.contacts.get('nia')).toMatchObject({ isConfirmed: true, isVisible: true })
  aaron.mood = 'confirmed'
  expect(watchersOfNia(state).map(({ id }) => id)).toEqual(['aaron'])
})

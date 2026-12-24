import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { endFor } from './contest.ts'
import { stepDepartures } from './departures.ts'

function shift(): World {
  const random = seededRandom(5)
  const world = { state: startState(5, 'normal', random), random, events: mitt<GameEvents>() }
  const { nia, ...others } = world.state.interns
  Object.assign(nia, { position: { x: 7, z: 1 }, facing: 0 })
  for (const other of Object.values(others)) other.position = { x: 6, z: 20.5 }
  for (const intern of [nia, ...Object.values(others)]) intern.room = roomOf(intern.position)
  stepDepartures(world, idleInput, tickSeconds)
  return world
}
const told = (world: World, ...gone: InternId[]) => {
  for (const id of gone) endFor(world, id, 'dead')
  stepDepartures(world, idleInput, tickSeconds)
  return world.state.notices.map(({ text }) => text)
}

test('Nia learns that somebody she did not see is out, but not who it was', () => {
  const world = shift()
  expect(told(world, 'yara')).toEqual(['Somebody is out of the contest. 7 interns are left.'])
  expect(told(world)).toHaveLength(1)
  expect(told(world, 'ellis', 'june')).toContain('2 interns are out of the contest. 5 interns are left.')
})

test('Nia sees who the gas takes in front of her', () => {
  const world = shift()
  Object.assign(world.state.interns.yara, { position: { x: 7, z: 3.9 }, room: roomOf({ x: 7, z: 3.9 }) })
  expect(told(world, 'yara')).toEqual(['Yara is dead. 7 interns are left.'])
})

test('nothing is said twice about somebody whose end was already reported', () => {
  const world = shift()
  const { yara } = world.state.interns
  Object.assign(yara, { position: { x: 7, z: 3.9 }, room: roomOf({ x: 7, z: 3.9 }), endedBy: { by: 'ellis', kind: 'kill' } })
  expect(told(world, 'yara')).toEqual([])
  // Combat also names somebody out of sight when Nia sees who did it.
  Object.assign(world.state.interns.ellis, { position: { x: 7, z: 3.9 }, room: roomOf({ x: 7, z: 3.9 }) })
  world.state.interns.nolan.endedBy = { by: 'ellis', kind: 'kill' }
  expect(told(world, 'nolan')).toEqual([])
  endFor(world, 'june', 'escaped')
  expect(told(world)).toEqual([])
})

import { expect, test } from 'bun:test'
import type { RoomId } from '../../office/office.ts'
import type { GameState } from '../../simulation/types.ts'
import { doorLook } from './doors.ts'

const closing = (...rooms: RoomId[]) => ({ closing: rooms }) as unknown as GameState['warning']
const open: RoomId[] = ['G1', 'G2', 'G3', 'G4']

test('out of a closing room, a door to a room that stays open says it is the way out', () => {
  const state = { open, warning: closing('G4') }
  expect(doorLook('G4', 'G2', state)).toBe('way out')
  expect(doorLook('G2', 'G4', state)).toBe('closing')
  expect(doorLook('G1', 'G2', state)).toBe('open')
})

test('a door between two closing rooms warns on both sides', () => {
  const state = { open, warning: closing('G2', 'G4') }
  expect([doorLook('G2', 'G4', state), doorLook('G4', 'G2', state)]).toEqual(['closing', 'closing'])
})

test('a door to or from a sealed room is sealed, whatever closes next', () => {
  const state = { open: open.slice(1), warning: closing('G2') }
  expect([doorLook('G2', 'G1', state), doorLook('G1', 'G2', state)]).toEqual(['sealed', 'sealed'])
})

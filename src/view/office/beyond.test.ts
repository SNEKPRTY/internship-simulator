import { expect, test } from 'bun:test'
import { isWrong } from './beyond.ts'

const roundRooms = ['G1', 'G2', 'G3', 'G4']

test('the window looks ordinary until a room has been sealed', () => {
  expect(isWrong({ roundRooms, open: roundRooms })).toBe(false)
  expect(isWrong({ roundRooms, open: ['G1', 'G2', 'G4'] })).toBe(true)
})

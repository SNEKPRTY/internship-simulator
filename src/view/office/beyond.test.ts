import { expect, test } from 'bun:test'
import { isWrong } from './beyond.ts'

test('the window looks ordinary until a room has been sealed', () => {
  expect(isWrong({ open: ['G1', 'G2', 'G3', 'G4'] })).toBe(false)
  expect(isWrong({ open: ['G1', 'G2', 'G4'] })).toBe(true)
})

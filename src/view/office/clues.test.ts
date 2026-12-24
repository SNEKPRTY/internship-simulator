import { expect, test } from 'bun:test'
import { copierPass } from './clues.ts'

test('the copier light sweeps while the copier runs and then rests', () => {
  expect(copierPass({ now: 10 })).toBeUndefined()
  expect(copierPass({ now: 10, copierRanAt: 9.25 })).toBe(0.5)
  expect(copierPass({ now: 16, copierRanAt: 10 })).toBeUndefined()
})

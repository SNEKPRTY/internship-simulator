import { expect, test } from 'bun:test'
import { copierPass, coverOf } from './clues.ts'

test('the copier light sweeps while the copier runs and then rests', () => {
  expect(copierPass({ now: 10 })).toBeUndefined()
  expect(copierPass({ now: 10, copierRanAt: 9.25 })).toBe(0.5)
  expect(copierPass({ now: 16, copierRanAt: 10 })).toBeUndefined()
})

test('the light round a hidden exit fits what covers it', () => {
  // The grille in visitor administration is under a metre tall. The others are service doors.
  expect(coverOf('G3').middle + coverOf('G3').height / 2).toBeLessThan(0.95)
  expect(coverOf('G2').height).toBeGreaterThan(2)
})

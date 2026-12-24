import { expect, test } from 'bun:test'
import { printStrength } from './trace-view.ts'

test('prints are strongest when fresh and close, and gone when old, far or never made', () => {
  expect(printStrength(1, 2)).toBeGreaterThan(printStrength(60, 2))
  expect(printStrength(1, 2)).toBeGreaterThan(printStrength(1, 6))
  expect([printStrength(undefined, 1), printStrength(500, 1), printStrength(1, 20)]).toEqual([0, 0, 0])
})

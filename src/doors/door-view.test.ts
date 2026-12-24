import { expect, test } from 'bun:test'
import { slide } from './door-view.ts'

test('a door slides shut in under half a second and never past its end', () => {
  expect(slide(0, 1, 0.1, false)).toBeGreaterThan(0)
  expect(slide(0, 1, 0.1, false)).toBeLessThan(1)
  expect(slide(0.9, 1, 0.5, false)).toBe(1)
  expect(slide(0.1, 0, 0.5, false)).toBe(0)
})

test('it is already in place on the first frame, and with less motion', () => {
  expect(slide(undefined, 1, 0.01, false)).toBe(1)
  expect(slide(0, 1, 0.01, true)).toBe(1)
})

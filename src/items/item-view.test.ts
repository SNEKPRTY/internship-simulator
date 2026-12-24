import { expect, test } from 'bun:test'
import { radioAt } from './item-view.ts'

test('a radio slides from the hand to where the rules say it stops', () => {
  const radio = { from: { x: 0, z: 0 }, position: { x: 0, z: 7 }, placedAt: 10, playsAt: 12, endsAt: 20, sounds: 0 }
  expect(radioAt(radio, 10)).toEqual({ x: 0, z: 0 })
  expect(radioAt(radio, 10.3).z).toBeGreaterThan(2)
  expect(radioAt(radio, 15)).toEqual({ x: 0, z: 7 })
})

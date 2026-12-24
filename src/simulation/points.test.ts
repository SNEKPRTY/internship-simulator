import { expect, test } from 'bun:test'
import { dot, turnTowards } from './points.ts'

test('somebody who faces exactly the wrong way still turns around', () => {
  const wanted = { x: 0, z: -1 }
  let heading = { x: 0, z: 1 }
  for (let tick = 0; tick < 60; tick++) heading = turnTowards(heading, wanted, 0.15)
  expect(dot(heading, wanted)).toBeGreaterThan(0.99)
})

import { expect, test } from 'bun:test'
import { createSimulation } from '../../simulation/simulation.ts'
import type { Intern } from '../../simulation/types.ts'
import { createMotionReader } from './motion.ts'

const nia = (change: Partial<Intern> = {}): Intern => ({ ...createSimulation(1, 'normal').state.interns.nia, ...change })
const frame = 1 / 60

test('the stride follows the ground covered, not the gait alone', () => {
  const read = createMotionReader()
  let input = read(nia(), 0, frame)
  expect(input.motion).toBe('idle')
  const { x, z } = nia().position
  for (let i = 1; i <= 60; i++) input = read(nia({ gait: 'sprint', position: { x: x + i * 5.4 * frame, z } }), i * frame, frame)
  expect(input.motion).toBe('sprint')
  expect(input.speed).toBeCloseTo(5.4, 1)
  // Pushing against a wall covers no ground.
  for (let i = 0; i < 60; i++) input = read(nia({ gait: 'sprint', position: { x: x + 5.4, z } }), 1 + i * frame, frame)
  expect(input.motion).toBe('idle')
})

test('a jump to a new start place is not a sprint', () => {
  const read = createMotionReader()
  read(nia({ position: { x: 2, z: 2 } }), 0, frame)
  expect(read(nia({ position: { x: 20, z: 18 } }), 0, frame).speed).toBe(0)
})

const attack = (heavy: boolean) => ({ attack: { heavy, landsAt: 5.2 }, attackingUntil: 5.6 })

test('the rules say whether an attack is heavy, not its length', () => {
  expect(createMotionReader()(nia(attack(false)), 5, frame).motion).toBe('light')
  expect(createMotionReader()(nia(attack(true)), 5, frame).motion).toBe('heavy')
})

test('an action keeps its first length, and the next one starts again', () => {
  const read = createMotionReader()
  const first = read(nia({ attackingUntil: 5.35 }), 5, frame)
  expect(first.motion).toBe('light')
  const later = read(nia({ attackingUntil: 5.35 }), 5.2, frame)
  expect([later.length, later.action]).toEqual([first.length, first.action])
  const next = read(nia({ attackingUntil: 6.1 }), 5.35, frame)
  expect(next.motion).toBe('heavy')
  expect(next.action).not.toBe(first.action)
  expect(read(nia({ evadingUntil: 7.4 }), 7, frame).motion).toBe('evade')
})

test('someone who is down stays down, whatever else is happening', () => {
  const read = createMotionReader()
  expect(read(nia({ knockedOutUntil: 9, attackingUntil: 9 }), 5, frame).motion).toBe('knockedOut')
  expect(read(nia({ outcome: 'dead' }), 5, frame).motion).toBe('knockedOut')
})

test('a blow, severe injury and first aid all show', () => {
  const read = createMotionReader()
  read(nia(), 5, frame)
  const hit = read(nia({ health: 30 }), 5.1, frame)
  expect([hit.motion, hit.injured]).toEqual(['hurt', true])
  expect(read(nia({ health: 30, healProgress: 0.2 }), 6, frame).motion).toBe('use')
})

test('aiming and reloading show, on the move too', () => {
  const read = createMotionReader()
  expect(read(nia({ isAiming: true, gait: 'quiet' }), 5, frame).motion).toBe('aim')
  expect(read(nia({ isAiming: true, reloadingUntil: 6 }), 5, frame).motion).toBe('use')
})

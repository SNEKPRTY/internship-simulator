import { expect, test } from 'bun:test'
import { mannequinRig } from './mannequin.ts'
import { PoseSolver, type Motion } from './pose.ts'

const motions: Motion[] = ['idle', 'walk', 'quiet', 'sprint', 'aim', 'use', 'light', 'heavy', 'evade', 'vault', 'hurt', 'knockedOut', 'surrender']
const speeds: Partial<Record<Motion, number>> = { walk: 3, quiet: 1.7, sprint: 5.4 }

function settle(motion: Motion, seconds = 2) {
  const pose = new PoseSolver(mannequinRig)
  for (let i = 0; i < seconds * 60; i++) pose.update(1 / 60, { motion, speed: speeds[motion] ?? 0, injured: false })
  return pose
}
const height = (pose: PoseSolver, joint: string) => pose.positions[pose.joint(joint) * 3 + 1]!

test('every motion stays finite and above the floor', () => {
  for (const motion of motions) {
    const pose = settle(motion)
    expect([...pose.palette].every(Number.isFinite)).toBe(true)
    for (const { name } of mannequinRig.joints) if (name !== 'root') expect(height(pose, name)).toBeGreaterThan(-0.01)
  }
})

test('silhouettes separate standing, quiet movement and lying down', () => {
  const standing = height(settle('idle'), 'head')
  expect(standing).toBeGreaterThan(1.4)
  expect(height(settle('quiet'), 'head')).toBeLessThan(standing - 0.08)
  expect(height(settle('knockedOut'), 'head')).toBeLessThan(0.35)
})

test('a second action of the same kind starts again', () => {
  const pose = new PoseSolver(mannequinRig)
  const swing = (action: number, frames: number) => {
    for (let i = 0; i < frames; i++) pose.update(1 / 60, { motion: 'light', speed: 0, injured: false, length: 0.4, action })
    return pose.positions[pose.joint('hand_r') * 3 + 2]!
  }
  const reach = swing(1, 10)
  const settled = swing(1, 60)
  expect(reach).toBeGreaterThan(settled + 0.1)
  expect(swing(2, 10)).toBeGreaterThan(settled + 0.1)
})

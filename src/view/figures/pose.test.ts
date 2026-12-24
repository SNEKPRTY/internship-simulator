import { expect, test } from 'bun:test'
import { mannequinRig } from './mannequin.ts'
import { PoseSolver, type Motion, type Pose } from './pose.ts'

const motions: Motion[] = ['idle', 'walk', 'quiet', 'sprint', 'aim', 'use', 'light', 'heavy', 'evade', 'vault', 'hurt', 'shoved', 'knockedOut', 'incapacitated', 'dead', 'surrender', 'restrain', 'finish']
const speeds: Partial<Record<Motion, number>> = { walk: 3, quiet: 1.7, sprint: 5.4 }

function settle(motion: Motion, seconds = 2) {
  const pose = new PoseSolver(mannequinRig)
  for (let i = 0; i < seconds * 60; i++) pose.update(1 / 60, { motion, speed: speeds[motion] ?? 0, injured: false })
  return pose
}
const height = (pose: PoseSolver, joint: string) => pose.positions[pose.joint(joint) * 3 + 1]!

test('halfway over a vault both knees are up', () => {
  const [over, standing] = [settle('vault', 0.27), settle('idle')]
  for (const knee of ['calf_l', 'calf_r']) {
    const ahead = (pose: PoseSolver) => pose.positions[pose.joint(knee) * 3 + 2]! - pose.positions[pose.joint('pelvis') * 3 + 2]!
    expect(ahead(over)).toBeGreaterThan(ahead(standing) + 0.2)
  }
})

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

test('a planted foot stays where it is while the body passes over it', () => {
  for (const [motion, speed] of [['walk', 3], ['walk', 1.2], ['quiet', 1.7], ['quiet', 1.19], ['sprint', 5.4]] as const) {
    const pose = new PoseSolver(mannequinRig)
    const seconds = 1 / 120
    const ankle = pose.joint('foot_l') * 3
    let slipped = 0, travelled = 0, planted = 0
    let last: { y: number; z: number } | undefined
    for (let i = 0; i < 480; i++) {
      pose.update(seconds, { motion, speed, injured: false })
      if (i < 240) continue
      travelled += speed * seconds
      const now = { y: pose.positions[ankle + 1]!, z: pose.positions[ankle + 2]! + travelled }
      const isPlanted = now.y < mannequinRig.joints[pose.joint('foot_l')]!.position[1] + 0.004
      if (isPlanted) planted++
      if (last && isPlanted) slipped += Math.abs(now.z - last.z)
      last = isPlanted ? now : undefined
    }
    expect(planted).toBeGreaterThan(50)
    expect(slipped / travelled).toBeLessThan(0.03)
  }
})

const longest = (pose: PoseSolver) => Math.hypot(...[0, 1, 2].map(axis => pose.positions[pose.joint('head') * 3 + axis]! - pose.positions[pose.joint('foot_l') * 3 + axis]!))

test('who will get up is clear from the pose, and only they breathe', () => {
  const chest = (motion: Motion) => {
    const pose = settle(motion)
    const heights = Array.from({ length: 180 }, () => {
      pose.update(1 / 60, { motion, speed: 0, injured: true })
      return height(pose, 'spine_03')
    })
    return Math.max(...heights) - Math.min(...heights)
  }
  expect(chest('knockedOut')).toBeGreaterThan(0.015)
  expect(chest('incapacitated')).toBeLessThan(0.001)
  expect(chest('dead')).toBeLessThan(0.001)
  const [out, curled, dead] = [settle('knockedOut'), settle('incapacitated'), settle('dead')]
  // One raised knee, a short curled body, and a long flat one.
  expect(height(out, 'calf_r')).toBeGreaterThan(height(dead, 'calf_r') + 0.2)
  expect(longest(curled)).toBeLessThan(longest(dead) - 0.4)
})

test('a scene can set a joint over any motion, and let go of it again', () => {
  const pose = new PoseSolver(mannequinRig)
  const hand = () => height(pose, 'hand_r')
  const lowered = hand()
  const held = { upperarm_r: [-1.5, 0, 0], lowerarm_r: [0, 0, 0] } satisfies Pose
  for (let i = 0; i < 60; i++) pose.update(1 / 60, { motion: 'idle', speed: 0, injured: false, pose: held })
  expect(hand()).toBeGreaterThan(lowered + 0.3)
  for (let i = 0; i < 60; i++) pose.update(1 / 60, { motion: 'idle', speed: 0, injured: false })
  expect(hand()).toBeCloseTo(lowered, 1)
})

test('a heavy attack waits overhead and comes down when the blow lands', () => {
  const pose = new PoseSolver(mannequinRig)
  const at: number[] = []
  for (let i = 1; i <= 69; i++) {
    pose.update(1 / 60, { motion: 'heavy', speed: 0, injured: false, length: 1.15, landsAfter: 0.55, action: 1 })
    at.push(height(pose, 'hand_r'))
  }
  const head = height(settle('idle'), 'head')
  // Raised in the middle of the wind-up, and down again by the time of the blow.
  for (const frame of [18, 21, 24]) expect(at[frame]).toBeGreaterThan(head + 0.2)
  expect(at[34]).toBeLessThan(head - 0.3)
})

test('the wind-up of a light attack shows past somebody in the way, before the blow lands', () => {
  const pose = new PoseSolver(mannequinRig)
  const head = height(settle('idle'), 'head')
  let warned = 0
  for (let i = 1; i <= 12; i++) {
    pose.update(1 / 60, { motion: 'light', speed: 0, injured: false, length: 0.6, landsAfter: 0.2, action: 1 })
    const aside = Math.abs(pose.positions[pose.joint('hand_l') * 3]!)
    if (height(pose, 'hand_r') > head + 0.1 && aside > 0.45) warned++
  }
  // About a third of the wind-up at the least.
  expect(warned).toBeGreaterThanOrEqual(4)
  expect(height(pose, 'hand_r')).toBeLessThan(head)
})

const afterResting = (injured: boolean, motion: Motion, seconds: number) => {
  const pose = new PoseSolver(mannequinRig)
  for (let i = 0; i < 120; i++) pose.update(1 / 60, { motion: 'idle', speed: 0, injured })
  for (let i = 0; i < seconds * 60; i++) pose.update(1 / 60, { motion, speed: 0, injured, length: 0.6, landsAfter: 0.4, action: 1 })
  return pose
}

test('somebody badly hurt is doubled over, but their attacks still warn', () => {
  expect(height(afterResting(true, 'idle', 1), 'head')).toBeLessThan(height(afterResting(false, 'idle', 1), 'head') - 0.04)
  const hurt = afterResting(true, 'light', 0.2), well = afterResting(false, 'light', 0.2)
  for (const hand of ['hand_l', 'hand_r']) expect(height(hurt, hand)).toBeGreaterThan(height(well, hand) - 0.15)
})

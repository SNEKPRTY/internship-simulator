import { expect, test } from 'bun:test'
import { Vector3 } from 'three/webgpu'
import { createSimulation } from '../../simulation/simulation.ts'
import { createHeldWeapon } from './held.ts'
import { mannequinRig } from './mannequin.ts'
import { PoseSolver } from './pose.ts'

const frame = 1 / 60
function scene() {
  const { nia } = createSimulation(1, 'normal').state.interns
  const pose = new PoseSolver(mannequinRig)
  const held = createHeldWeapon()
  const point = (z: number) => {
    held.object.updateMatrixWorld(true)
    return held.object.localToWorld(new Vector3(0, 0, z))
  }
  return { nia, pose, held, point }
}

test('only a weapon in the hand shows', () => {
  const { nia, pose, held } = scene()
  nia.carrying.push('stapler', 'heal')
  nia.inHand = 'heal'
  held.update(nia, mannequinRig, pose, frame)
  expect(held.object.visible).toBe(false)
  nia.inHand = 'stapler'
  held.update(nia, mannequinRig, pose, frame)
  expect(held.object.visible).toBe(true)
})

test('a raised pistol points where she faces, at shoulder height', () => {
  const { nia, pose, held, point } = scene()
  Object.assign(nia, { carrying: ['pistol'], inHand: 'pistol', loaded: 2 })
  for (let tick = 0; tick < 60; tick++) pose.update(frame, { motion: 'aim', speed: 0, injured: false })
  held.update(nia, mannequinRig, pose, frame)
  const way = point(1).sub(point(0))
  expect(way.z).toBeGreaterThan(0.93)
  expect(Math.abs(way.y)).toBeLessThan(0.2)
  expect(point(0).y).toBeGreaterThan(1.1)
})

test('a shot flashes for a moment, and picking up a pistol does not', () => {
  const { nia, pose, held } = scene()
  Object.assign(nia, { carrying: ['pistol'], inHand: 'pistol', loaded: 2 })
  held.update(nia, mannequinRig, pose, frame)
  expect(held.isFlashing).toBe(false)
  nia.loaded = 1
  held.update(nia, mannequinRig, pose, frame)
  expect(held.isFlashing).toBe(true)
  for (let tick = 0; tick < 10; tick++) held.update(nia, mannequinRig, pose, frame)
  expect(held.isFlashing).toBe(false)
})

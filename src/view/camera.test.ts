import { expect, test } from 'bun:test'
import { PerspectiveCamera } from 'three/webgpu'
import { combatRules } from '../combat/rules.ts'
import { barriersFor, keepClear, solids, walls } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { openFollowCamera } from './camera.ts'

test('the camera never enters a wall or furniture', () => {
  const { state } = createSimulation(1, 'normal')
  const barriers = barriersFor(state.open)
  const random = seededRandom(9)
  const camera = new PerspectiveCamera()
  const { nia } = state.interns
  const boxes = [...walls.map(bounds => ({ bounds, height: 9 })), ...solids]
  for (let pose = 0; pose < 4000; pose++) {
    const place = keepClear({ x: random() * 26, z: random() * 24 }, barriers)
    const isStanding = barriers.standing.every(box =>
      Math.hypot(Math.max(box.minX - place.x, 0, place.x - box.maxX), Math.max(box.minZ - place.z, 0, place.z - box.maxZ)) > 0.34)
    if (!isStanding) continue
    nia.position = place
    nia.isAiming = pose % 2 === 1
    openFollowCamera(camera).update(state, { yaw: random() * 7, pitch: random() * 1.2 - 0.6, lessMotion: false }, 0)
    const { x, y, z } = camera.position
    const inside = boxes.filter(({ bounds, height }) =>
      y < height && x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ)
    expect(inside).toEqual([])
  }
})

test('walking along a wall with a restless mouse does not throw the camera about', () => {
  const { state } = createSimulation(1, 'normal')
  const { nia } = state.interns
  const camera = new PerspectiveCamera()
  let jumps = 0
  let frames = 0
  for (const x of [0.5, 0.6, 11.25, 13.4, 14.6])
    for (const facing of [0, Math.PI]) {
      const follow = openFollowCamera(camera)
      for (let frame = 0; frame < 500; frame++) {
        const along = facing ? 11 - frame * 0.02 : 1 + frame * 0.02
        nia.position = { x, z: along }
        const last = camera.position.clone()
        follow.update(state, { yaw: facing + Math.sin(frame / 7) * 0.06, pitch: 0, lessMotion: false }, 1 / 60)
        if (frame && camera.position.distanceTo(last) > 0.8) jumps++
        frames++
      }
    }
  expect(jumps / frames).toBeLessThan(0.004)
})

test('aiming brings the camera in smoothly, beside the shoulder that shots leave from', () => {
  const { state } = createSimulation(1, 'normal')
  const { nia } = state.interns
  nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: false }
  const back = () => nia.position.x - camera.position.x
  follow.update(state, look, 1 / 60)
  const far = back()
  nia.isAiming = true
  follow.update(state, look, 1 / 60)
  expect(back()).toBeGreaterThan(far * 0.8)
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeLessThan(1.7)
  expect(camera.position.z - nia.position.z).toBeCloseTo(combatRules.pistol.shoulder)
  nia.isAiming = false
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeCloseTo(far, 1)
})

test('with less motion, aiming leaves the camera where it is', () => {
  const { state } = createSimulation(1, 'normal')
  state.interns.nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: true }
  follow.update(state, look, 1 / 60)
  const before = camera.position.clone()
  state.interns.nia.isAiming = true
  for (let frame = 0; frame < 60; frame++) follow.update(state, look, 1 / 60)
  expect(camera.position.distanceTo(before)).toBeLessThan(0.01)
})

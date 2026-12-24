import { expect, test } from 'bun:test'
import { PerspectiveCamera } from 'three/webgpu'
import { barriersFor, keepClear, solids, walls } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { followCamera } from './camera.ts'

test('the camera never enters a wall or furniture', () => {
  const { state } = createSimulation(1, 'normal')
  const barriers = barriersFor(state.open)
  const random = seededRandom(9)
  const camera = new PerspectiveCamera()
  const boxes = [...walls.map(bounds => ({ bounds, height: 9 })), ...solids]
  for (let pose = 0; pose < 4000; pose++) {
    const place = keepClear({ x: random() * 26, z: random() * 24 }, barriers)
    const isStanding = barriers.standing.every(box =>
      Math.hypot(Math.max(box.minX - place.x, 0, place.x - box.maxX), Math.max(box.minZ - place.z, 0, place.z - box.maxZ)) > 0.34)
    if (!isStanding) continue
    state.interns.nia.position = place
    followCamera(camera, state, { yaw: random() * 7, pitch: random() * 1.2 - 0.6, lessMotion: false })
    const { x, y, z } = camera.position
    const inside = boxes.filter(({ bounds, height }) =>
      y < height && x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ)
    expect(inside).toEqual([])
  }
})

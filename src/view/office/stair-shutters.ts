import * as THREE from 'three/webgpu'
import { flights, placeInBuilding } from '../../simulation/geometry.ts'
import type { ViewPart } from '../view.ts'
import { makeShutter } from './doors.ts'

const height = 2.5
const dropSeconds = 0.45

/** A shutter halfway up each flight. It comes down when the room at either end seals. */
export function openStairShutters(): ViewPart {
  const group = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x777d7a, roughness: 0.5, metalness: 0.3 })
  const all = flights.map(({ between, foot, head }) => {
    const [low, high] = [foot, head].map(({ minX, maxX, minZ, maxZ }) => placeInBuilding({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }))
    const shutter = makeShutter(foot.maxZ - foot.minZ - 0.1, height, steel)
    const at = new THREE.Group()
    at.position.set((low!.x + high!.x) / 2, (low!.y + high!.y) / 2, low!.z)
    at.rotation.y = Math.PI / 2
    at.add(shutter)
    group.add(at)
    return { between, shutter, drop: undefined as number | undefined }
  })
  return {
    group,
    update({ open }, seconds, { lessMotion }) {
      for (const each of all) {
        const goal = each.between.every(room => open.includes(room)) ? 0 : 1
        const step = seconds / dropSeconds
        each.drop = each.drop === undefined || lessMotion ? goal : each.drop + Math.max(-step, Math.min(step, goal - each.drop))
        each.shutter.visible = each.drop > 0
        each.shutter.position.y = (1 - each.drop) * height
        each.shutter.scale.y = Math.max(0.02, each.drop)
      }
    },
    dispose() {
      for (const { shutter } of all) {
        shutter.geometry.dispose()
        shutter.dispose()
      }
      steel.dispose()
    },
  }
}

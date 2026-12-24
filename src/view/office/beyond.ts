import * as THREE from 'three/webgpu'
import { beyond } from '../../../plans/beyond.ts'
import { rooms } from '../../simulation/geometry.ts'
import type { ViewPart } from '../view.ts'

const riseSeconds = 7
const slats = 13

/** The office looks ordinary until the first rooms have been sealed. After that, this window is no longer shut. */
export const isWrong = ({ open }: { open: readonly unknown[] }) => open.length < rooms.length

/** The steel shutter over the window that shows the impossible corridor. */
export function openBeyond(): ViewPart {
  const { x0, x1, sill, top } = beyond.window
  const height = top - sill
  const group = new THREE.Group()
  const slat = new THREE.BoxGeometry(x1 - x0 + 0.04, height / slats - 0.02, 0.03)
  const steel = new THREE.MeshStandardMaterial({ color: 0x59605e, roughness: 0.55, metalness: 0.3 })
  const shutter = new THREE.InstancedMesh(slat, steel, slats)
  const place = new THREE.Matrix4()
  for (let index = 0; index < slats; index++) shutter.setMatrixAt(index, place.makeTranslation(0, -(index + 0.5) * height / slats, 0))
  // Dark behind the gaps between the slats, so nothing shows too early.
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, height), new THREE.MeshBasicMaterial({ color: 0x0b1012 }))
  backing.position.set(0, -height / 2, -0.02)
  group.add(shutter, backing)
  group.position.set((x0 + x1) / 2, top, 0.13)
  let risen: number | undefined

  return {
    group,
    update(state, seconds, { lessMotion }) {
      const goal = isWrong(state) ? 1 : 0
      risen = risen === undefined || lessMotion || !goal ? goal : Math.min(1, risen + seconds / riseSeconds)
      group.visible = risen < 1
      // It rolls up into its frame.
      group.scale.y = Math.max(0.02, 1 - risen)
    },
    dispose() {
      slat.dispose()
      shutter.dispose()
      steel.dispose()
      backing.geometry.dispose()
      backing.material.dispose()
    },
  }
}

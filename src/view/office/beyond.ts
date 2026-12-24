import * as THREE from 'three/webgpu'
import { corridor, sameRoom } from '../../../plans/beyond.ts'
import type { ViewPart } from '../view.ts'

const riseSeconds = 7
const slats = 13

/** The office looks ordinary until the first rooms have been sealed. After that, this window is no longer shut. */
export const isWrong = ({ open, roundRooms }: { open: readonly unknown[]; roundRooms: readonly unknown[] }) =>
  open.length < roundRooms.length

/** The steel shutters over the two windows that show what cannot be there. */
export function openBeyond(): ViewPart {
  const group = new THREE.Group()
  const shutters = [
    makeWindowShutter(corridor.window, corridor.floor, 0.13, 0),
    makeWindowShutter(sameRoom.window, sameRoom.floor, 24 - 0.13, Math.PI),
  ]
  for (const { object } of shutters) group.add(object)
  let risen: number | undefined

  return {
    group,
    update(state, seconds, { lessMotion }) {
      const goal = isWrong(state) ? 1 : 0
      risen = risen === undefined || lessMotion || !goal ? goal : Math.min(1, risen + seconds / riseSeconds)
      group.visible = risen < 1
      // They roll up into their frames.
      for (const { object } of shutters) object.scale.y = Math.max(0.02, 1 - risen)
    },
    dispose() {
      for (const shutter of shutters) shutter.dispose()
    },
  }
}

type Opening = { x0: number; x1: number; sill: number; top: number }
function makeWindowShutter({ x0, x1, sill, top }: Opening, floor: number, z: number, turn: number) {
  const height = top - sill
  const object = new THREE.Group()
  const slat = new THREE.BoxGeometry(x1 - x0 + 0.04, height / slats - 0.02, 0.03)
  const steel = new THREE.MeshStandardMaterial({ color: 0x59605e, roughness: 0.55, metalness: 0.3 })
  const shutter = new THREE.InstancedMesh(slat, steel, slats)
  const place = new THREE.Matrix4()
  for (let index = 0; index < slats; index++) shutter.setMatrixAt(index, place.makeTranslation(0, -(index + 0.5) * height / slats, 0))
  // Dark behind the gaps between the slats, so nothing shows too early.
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, height), new THREE.MeshBasicMaterial({ color: 0x0b1012 }))
  backing.position.set(0, -height / 2, -0.02)
  object.add(shutter, backing)
  object.position.set((x0 + x1) / 2, floor + top, z)
  object.rotation.y = turn
  return {
    object,
    dispose() {
      slat.dispose()
      shutter.dispose()
      steel.dispose()
      backing.geometry.dispose()
      backing.material.dispose()
    },
  }
}

import * as THREE from 'three/webgpu'
import { rooms } from '../../simulation/geometry.ts'
import type { ViewPart } from '../view.ts'
import { openBeyond } from './beyond.ts'
import { openClues } from './clues.ts'
import { openDoors } from './doors.ts'
import { openGas } from './gas.ts'
import { makeRoomMaterials } from './room-materials.ts'
import { readRooms } from './rooms-file.ts'

const address = 'office/rooms.bin'

/** Lights for the interns, doors and items. The rooms carry their own light and ignore these. */
function lightTheInterns(group: THREE.Group) {
  group.add(new THREE.HemisphereLight(0xe2ecdc, 0x4a4438, 1.5))
  for (const { bounds } of rooms) {
    const lamp = new THREE.PointLight(0xeaf3e0, 34, 16)
    lamp.position.set((bounds.minX + bounds.maxX) / 2, 3.4, (bounds.minZ + bounds.maxZ) / 2)
    group.add(lamp)
  }
}

/** The ground floor, compiled by EnvironmentBuilder V2 and lit by plans/bake.ts. */
export async function openOffice(): Promise<ViewPart> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`Could not load ${address}: ${response.status}.`)
  const { header, geometry } = readRooms(await response.arrayBuffer())
  const looks = makeRoomMaterials(header)
  const group = new THREE.Group()
  group.add(new THREE.Mesh(geometry, looks.materials))
  lightTheInterns(group)
  const parts = [openDoors(), openBeyond(), openGas(), openClues()]
  for (const part of parts) group.add(part.group)

  return {
    group,
    update(state, seconds, look) {
      looks.warn(state, look.lessMotion)
      for (const part of parts) part.update(state, seconds, look)
    },
    dispose() {
      for (const part of parts) part.dispose()
      geometry.dispose()
      looks.dispose()
    },
  }
}

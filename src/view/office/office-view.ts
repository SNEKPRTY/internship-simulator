import * as THREE from 'three/webgpu'
import type { RoomId } from '../../office/office.ts'
import { rooms, windows } from '../../simulation/geometry.ts'
import type { GameState } from '../../simulation/types.ts'
import type { ViewPart } from '../view.ts'
import { openBeyond } from './beyond.ts'
import { openClues } from './clues.ts'
import { openDoors } from './doors.ts'
import { openGas } from './gas.ts'
import { makeRoomMaterials } from './room-materials.ts'
import { readRooms, splitByRoom } from './rooms-file.ts'

const address = 'office/rooms.bin'
/** Long enough for the shutters to come down before the room behind them goes. */
const hideAfterSeconds = 1

/** Lights for the interns, doors and items. The rooms carry their own light and ignore these. */
function lightTheInterns(group: THREE.Group) {
  group.add(new THREE.HemisphereLight(0xe2ecdc, 0x6a6254, 1.9))
  for (const { bounds } of rooms) {
    const lamp = new THREE.PointLight(0xeaf3e0, 38, 16)
    lamp.position.set((bounds.minX + bounds.maxX) / 2, 3.4, (bounds.minZ + bounds.maxZ) / 2)
    group.add(lamp)
  }
}

/** Rooms that somebody could still look into: the open ones, the one Nia is in, and any behind clear glass. */
export function roomsInView({ open, interns }: Pick<GameState, 'open' | 'interns'>): ReadonlySet<RoomId> {
  const seen = new Set<RoomId>([...open, interns.nia.room])
  for (const { between } of windows) if (between.some(room => seen.has(room))) for (const room of between) seen.add(room)
  return seen
}

/** The ground floor, compiled by EnvironmentBuilder V2 and lit by plans/bake.ts. */
export async function openOffice(): Promise<ViewPart> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`Could not load ${address}: ${response.status}.`)
  const { header, geometry } = readRooms(await response.arrayBuffer())
  const looks = makeRoomMaterials(header)
  const group = new THREE.Group()
  const shells = splitByRoom(header, geometry, looks.materials)
  const unseenFor = new Map<RoomId, number>()
  group.add(...shells.map(({ mesh }) => mesh))
  lightTheInterns(group)
  const parts = [openDoors(), openBeyond(), openGas(), openClues()]
  for (const part of parts) group.add(part.group)

  return {
    group,
    update(state, seconds, look) {
      looks.warn(state, look.lessMotion)
      const seen = roomsInView(state)
      for (const { id, mesh } of shells) {
        const unseen = seen.has(id) ? 0 : (unseenFor.get(id) ?? hideAfterSeconds) + seconds
        unseenFor.set(id, unseen)
        mesh.visible = unseen < hideAfterSeconds
      }
      for (const part of parts) part.update(state, seconds, look)
    },
    dispose() {
      for (const part of parts) part.dispose()
      for (const { mesh } of shells) mesh.geometry.dispose()
      geometry.dispose()
      looks.dispose()
    },
  }
}

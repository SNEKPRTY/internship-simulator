import * as THREE from 'three/webgpu'
import type { RoomId } from '../../office/office.ts'
import { flights, levelAt, placeInBuilding, rooms, windows } from '../../simulation/geometry.ts'
import type { GameState, Point } from '../../simulation/types.ts'
import type { ViewPart } from '../view.ts'
import { openBeyond } from './beyond.ts'
import { openClues } from './clues.ts'
import { openDoors } from './doors.ts'
import { openGas } from './gas.ts'
import { makeRoomMaterials } from './room-materials.ts'
import { readRooms, splitByRoom } from './rooms-file.ts'
import { openStairShutters } from './stair-shutters.ts'

/** The ground floor's file also holds the gallery over the lobby. The others are only fetched for rounds that use them. */
const files = {
  ground: { address: 'office/rooms.bin', holds: ['G1', 'G2', 'G3', 'G4', 'U1'] },
  upper: { address: 'office/upper.bin', holds: ['U2', 'U3', 'U4'] },
  basement: { address: 'office/basement.bin', holds: ['B1', 'B2', 'B3', 'B4'] },
} as const satisfies Record<string, { address: string; holds: readonly RoomId[] }>
/** Long enough for the shutters to come down before the room behind them goes. */
const hideAfterSeconds = 1

/** Lights for the interns, doors and items. The rooms carry their own light and ignore these. One set follows Nia from floor to floor. */
function lightTheInterns(group: THREE.Group) {
  group.add(new THREE.HemisphereLight(0xe2ecdc, 0x6a6254, 1.9))
  const lamps = ['1', '2', '3', '4'].map(() => new THREE.PointLight(0xeaf3e0, 38, 16))
  group.add(...lamps)
  let litLevel = -1
  return ({ position }: { position: Point }) => {
    const level = Math.max(0, levelAt(position))
    if (level === litLevel) return
    litLevel = level
    const here = rooms.filter(({ bounds }) => levelAt({ x: bounds.minX, z: bounds.minZ }) === level)
    for (const [index, { bounds }] of here.entries()) {
      const { x, y, z } = placeInBuilding({ x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 })
      lamps[index]?.position.set(x, y + (level === 1 ? 3.4 : 2.6), z)
    }
  }
}

const levelOfRoom = (id: RoomId) => levelAt({ x: rooms.find(room => room.id === id)!.bounds.minX, z: 0 })

/** Rooms that somebody could still look into: the open ones nearby, the one Nia is in, and any behind clear glass. */
export function roomsInView({ open, interns: { nia } }: Pick<GameState, 'open' | 'interns'>): ReadonlySet<RoomId> {
  const level = levelOfRoom(nia.room)
  const seen = new Set<RoomId>([...open.filter(room => levelOfRoom(room) === level), nia.room])
  for (const { between } of windows) if (between.some(room => seen.has(room))) for (const room of between) seen.add(room)
  // From a stair people see the room it leads to. The lobby and the gallery above it are one space.
  for (const { between, kind } of flights)
    if (between.includes(nia.room) && between.every(room => open.includes(room))) for (const room of between) seen.add(room)
    else if (kind === 'main stair' && between.includes('U1') && between.some(room => seen.has(room))) for (const room of between) seen.add(room)
  return seen
}

/** The building, compiled by EnvironmentBuilder V2 and lit by plans/bake.ts. */
export async function openOffice(): Promise<ViewPart> {
  const group = new THREE.Group()
  const shells: { id: RoomId; mesh: THREE.Mesh }[] = []
  const shapes: THREE.BufferGeometry[] = []
  const unseenFor = new Map<RoomId, number>()
  const asked = new Set<string>()
  let looks: ReturnType<typeof makeRoomMaterials> | undefined
  let isOpen = true

  async function load(address: string) {
    asked.add(address)
    const response = await fetch(address)
    if (!response.ok) throw new Error(`Could not load ${address}: ${response.status}.`)
    const { header, geometry } = readRooms(await response.arrayBuffer())
    if (!isOpen) return geometry.dispose()
    looks ??= makeRoomMaterials(header)
    const more = splitByRoom(header, geometry, looks.materialsFor(header))
    shapes.push(geometry)
    shells.push(...more)
    group.add(...more.map(({ mesh }) => mesh))
  }
  await load(files.ground.address)
  const light = lightTheInterns(group)
  const parts = [openDoors(), openStairShutters(), openBeyond(), openGas(), openClues()]
  for (const part of parts) group.add(part.group)

  return {
    group,
    update(state, seconds, look) {
      for (const { address, holds } of Object.values(files))
        if (!asked.has(address) && holds.some(room => state.roundRooms.includes(room)))
          // A later frame asks again, so a dropped connection does not leave a floor missing for good.
          load(address).catch(() => setTimeout(() => asked.delete(address), 2000))
      looks?.warn(state, look.lessMotion)
      light(state.interns.nia)
      const seen = roomsInView(state)
      for (const { id, mesh } of shells) {
        const unseen = seen.has(id) ? 0 : (unseenFor.get(id) ?? hideAfterSeconds) + seconds
        unseenFor.set(id, unseen)
        mesh.visible = unseen < hideAfterSeconds
      }
      for (const part of parts) part.update(state, seconds, look)
    },
    dispose() {
      isOpen = false
      for (const part of parts) part.dispose()
      for (const { mesh } of shells) mesh.geometry.dispose()
      for (const shape of shapes) shape.dispose()
      looks?.dispose()
    },
  }
}

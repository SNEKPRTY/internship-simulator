import * as THREE from 'three/webgpu'
import { roomNames, type RoomId } from '../../office/office.ts'
import { doors, headroomOf, roomOf } from '../../simulation/geometry.ts'
import type { GameState } from '../../simulation/types.ts'
import { standAt } from '../place.ts'
import type { ViewPart } from '../view.ts'

type DoorLook = 'open' | 'way out' | 'closing' | 'sealed'
const doorHeight = 2.6
const wallDepth = 0.34
const dropSeconds = 0.45
const signColours: Record<DoorLook, number> = { open: 0x2f7d4b, 'way out': 0x52c97c, closing: 0xffa331, sealed: 0xd8402f }

/** Words as well as colour, so the state never depends on telling amber from red. */
function makeSign(words: string, colour: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 72
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('This browser cannot draw the door signs.')
  pen.fillStyle = '#0d0f0e'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.fillStyle = `#${colour.toString(16).padStart(6, '0')}`
  pen.fillRect(0, 0, canvas.width, 5)
  pen.fillRect(0, canvas.height - 5, canvas.width, 5)
  pen.font = '700 48px "Arial Narrow", Arial, sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText(words, canvas.width / 2, canvas.height / 2 + 3)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: picture })
}

/** The room on the other side, painted on a pale plate over the doorway. */
function makeNamePlate(name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 112
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('This browser cannot draw the door signs.')
  pen.fillStyle = '#c9c6b8'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.fillStyle = '#23302f'
  pen.font = '700 66px "Arial Narrow", Arial, sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText(name.toUpperCase(), canvas.width / 2, canvas.height / 2 + 4, canvas.width - 60)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 4
  return new THREE.MeshBasicMaterial({ map: picture })
}

export function makeShutter(width: number, height: number, material: THREE.Material) {
  const slats = 17
  const slat = new THREE.BoxGeometry(width, height / slats - 0.012, 0.05)
  const mesh = new THREE.InstancedMesh(slat, material, slats)
  const place = new THREE.Matrix4()
  for (let index = 0; index < slats; index++)
    mesh.setMatrixAt(index, place.makeTranslation(0, (index + 0.5) * height / slats, index % 2 ? 0.006 : -0.006))
  return mesh
}

/** How a door looks from one side. Out of a closing room, the door to a room that stays open is the way to safety. */
export function doorLook(from: RoomId, ahead: RoomId, { open, warning }: Pick<GameState, 'open' | 'warning'>): DoorLook {
  if (!open.includes(from) || !open.includes(ahead)) return 'sealed'
  if (warning?.closing.includes(ahead)) return 'closing'
  return warning?.closing.includes(from) ? 'way out' : 'open'
}

/** Shutters, signs and indicator lights for every doorway. The rules decide which are shut. */
export function openDoors(): ViewPart {
  const group = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x777d7a, roughness: 0.5, metalness: 0.3 })
  const signs = {
    'way out': makeSign('WAY OUT', signColours['way out']),
    closing: makeSign('CLOSING', signColours.closing), sealed: makeSign('SEALED', signColours.sealed),
  }
  const plate = new THREE.PlaneGeometry(1.5, 0.2)
  const namePlate = new THREE.PlaneGeometry(2.4, 0.2625)
  const names: THREE.MeshBasicMaterial[] = []
  const slot = new THREE.BoxGeometry(0.05, 0.74, 0.01)

  const all = doors.map(({ between, a, b }) => {
    const door = new THREE.Group()
    const centre = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    standAt(door, centre)
    door.rotation.y = a.x === b.x ? -Math.PI / 2 : 0
    const width = Math.abs(a.x - b.x) + Math.abs(a.z - b.z)
    const shutter = makeShutter(width, doorHeight, steel)
    const sides: { from: RoomId; ahead: RoomId; sign: THREE.Mesh; lamp: THREE.MeshBasicMaterial }[] = []
    for (const side of [1, -1]) {
      // Both signs are in use from the start, so neither has to be prepared when a room seals.
      const sign = new THREE.Mesh(plate, side > 0 ? signs.closing : signs.sealed)
      sign.position.set(0, doorHeight + 0.11, side * (wallDepth / 2 + 0.012))
      sign.rotation.y = side > 0 ? 0 : Math.PI
      const lamp = new THREE.MeshBasicMaterial()
      const light = new THREE.Mesh(slot, lamp)
      light.position.set(width / 2 + 0.11, 1.6, side * (wallDepth / 2 + 0.018))
      const reader = a.x === b.x ? { x: a.x - side, z: centre.z } : { x: centre.x, z: a.z + side }
      const from = roomOf(reader), ahead = between.find(room => room !== from)!
      sides.push({ from, ahead, sign, lamp })
      const name = new THREE.Mesh(namePlate, makeNamePlate(roomNames[ahead]))
      names.push(name.material)
      // Upstairs the ceiling is lower, so a smaller plate fits between it and the sign.
      const room = Math.min(...between.map(headroomOf)) - doorHeight, size = Math.min(1, (room - 0.2) / 0.2625)
      name.scale.setScalar(size)
      name.position.set(0, doorHeight + Math.min(0.42, room - 0.13 * size - 0.01), side * 0.03)
      name.rotation.y = side > 0 ? 0 : Math.PI
      door.add(sign, light, name)
    }
    door.add(shutter)
    group.add(door)
    return { between, shutter, sides, drop: undefined as number | undefined }
  })

  return {
    group,
    update(state, seconds, { lessMotion }) {
      for (const door of all) {
        const goal = door.between.every(room => state.open.includes(room)) ? 0 : 1
        const step = seconds / dropSeconds
        // The first frame of a round shows each door as it already is.
        door.drop = door.drop === undefined || lessMotion
          ? goal : door.drop + Math.max(-step, Math.min(step, goal - door.drop))
        door.shutter.visible = door.drop > 0
        door.shutter.position.y = (1 - door.drop) * doorHeight
        door.shutter.scale.y = Math.max(0.02, door.drop)
        for (const { from, ahead, sign, lamp } of door.sides) {
          const look = doorLook(from, ahead, state)
          sign.visible = look !== 'open'
          if (look !== 'open') sign.material = signs[look]
          const isDim = look === 'closing' && !lessMotion && state.now % 1 > 0.55
          lamp.color.setHex(signColours[look]).multiplyScalar(isDim ? 0.25 : 1)
        }
      }
    },
    dispose() {
      for (const { shutter, sides } of all) {
        shutter.geometry.dispose()
        shutter.dispose()
        for (const { lamp } of sides) lamp.dispose()
      }
      for (const sign of [...Object.values(signs), ...names]) {
        sign.map?.dispose()
        sign.dispose()
      }
      steel.dispose()
      plate.dispose()
      namePlate.dispose()
      slot.dispose()
    },
  }
}

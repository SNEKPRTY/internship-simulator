import * as THREE from 'three/webgpu'
import { doors, rooms, solids, walls, type Bounds } from '../../simulation/geometry.ts'
import type { RoomId } from '../../office/office.ts'
import type { GameState } from '../../simulation/types.ts'
import type { ViewPart } from '../view.ts'

const wallHeight = 3.4
const doorHeight = 2.6
const floorColours: Partial<Record<RoomId, number>> = { G1: 0x6d7469, G2: 0x5b6572, G3: 0x74705f, G4: 0x62584d }

const paint = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra })

function box(bounds: Bounds, low: number, high: number, material: THREE.Material) {
  const { minX, minZ, maxX, maxZ } = bounds
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, high - low, maxZ - minZ), material)
  mesh.position.set((minX + maxX) / 2, (low + high) / 2, (minZ + maxZ) / 2)
  return mesh
}

/** Stand-in: plain boxes from the collision shapes. The rooms thread draws public/office here instead. */
export async function openOffice(): Promise<ViewPart> {
  const group = new THREE.Group()
  const [wall, prop, shut, warned] = [paint(0x8d9288), paint(0x4a5247), paint(0x7a2f27), paint(0xd98a2b)]
  const gas = paint(0x9db84a, { transparent: true, opacity: 0.35, depthWrite: false })
  group.add(new THREE.HemisphereLight(0xe8f0e4, 0x20241f, 1.6))
  for (const bounds of walls) group.add(box(bounds, 0, wallHeight, wall))
  for (const solid of solids) group.add(box(solid.bounds, 0, solid.height, prop))

  const fills = new Map<RoomId, THREE.Mesh>()
  for (const { id, bounds } of rooms) {
    group.add(box(bounds, -0.1, 0, paint(floorColours[id] ?? 0x666666)))
    const lamp = new THREE.PointLight(0xf2f6e6, 40, 16)
    lamp.position.set((bounds.minX + bounds.maxX) / 2, 3.1, (bounds.minZ + bounds.maxZ) / 2)
    const fill = box(bounds, 0, wallHeight - 0.2, gas)
    fill.visible = false
    fills.set(id, fill)
    group.add(lamp, fill)
  }
  const panels = doors.map(({ between, a, b }) => {
    const across = { minX: Math.min(a.x, b.x) - 0.04, maxX: Math.max(a.x, b.x) + 0.04, minZ: Math.min(a.z, b.z) - 0.04, maxZ: Math.max(a.z, b.z) + 0.04 }
    const panel = box(across, 0, doorHeight, shut)
    const sign = box(across, doorHeight, doorHeight + 0.25, warned)
    group.add(panel, sign)
    return { between, panel, sign }
  })

  return {
    group,
    update({ open, warning }: GameState) {
      for (const [id, fill] of fills) fill.visible = !open.includes(id)
      for (const { between, panel, sign } of panels) {
        panel.visible = !between.every(room => open.includes(room))
        sign.visible = between.some(room => warning?.closing.includes(room))
      }
    },
    dispose() {
      group.traverse(each => {
        if (!(each instanceof THREE.Mesh)) return
        each.geometry.dispose()
        each.material.dispose()
      })
    },
  }
}

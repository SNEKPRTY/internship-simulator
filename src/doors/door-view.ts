import * as THREE from 'three/webgpu'
import { doorCentre, doors } from '../simulation/geometry.ts'
import type { ViewPart } from '../view/view.ts'
import { isShut } from './doors.ts'

const height = 2.58
const slideSeconds = 0.35
/** How much of each leaf still shows beside an open doorway, so it is plain that there is a door. */
const lip = 0.07

/** How far shut the leaves are, from 0 to 1. The first frame of a round shows each door as it already is. */
export function slide(before: number | undefined, goal: number, seconds: number, lessMotion: boolean): number {
  if (before === undefined || lessMotion) return goal
  const step = seconds / slideSeconds
  return before + Math.max(-step, Math.min(step, goal - before))
}

/** Two office doors that fold back into the frame. Their frosted panes let light through and nothing else. */
export function openDoorLeaves(): ViewPart {
  const group = new THREE.Group()
  const frame = new THREE.MeshStandardMaterial({ color: 0x596560, roughness: 0.45, metalness: 0.4 })
  const pane = new THREE.MeshStandardMaterial({ color: 0xc3d0c8, roughness: 0.9, emissive: 0x2a332f })
  const metal = new THREE.MeshStandardMaterial({ color: 0xd9d4c2, roughness: 0.35, metalness: 0.6 })
  const bar = new THREE.BoxGeometry(1, 1, 1)
  const piece = (material: THREE.Material, size: [number, number, number], at: [number, number, number]) => {
    const mesh = new THREE.Mesh(bar, material)
    mesh.scale.set(...size)
    mesh.position.set(...at)
    return mesh
  }

  /** `side` is where the leaf folds away: -1 on the left of the doorway, 1 on the right. */
  function makeLeaf(width: number, side: number) {
    const leaf = new THREE.Group()
    leaf.add(
      piece(pane, [width - 0.2, height - 0.5, 0.03], [0, height / 2 + 0.1, 0]),
      piece(frame, [0.1, height, 0.06], [-width / 2 + 0.05, height / 2, 0]),
      piece(frame, [0.1, height, 0.06], [width / 2 - 0.05, height / 2, 0]),
      piece(frame, [width - 0.2, 0.15, 0.06], [0, height - 0.075, 0]),
      piece(frame, [width - 0.2, 0.35, 0.06], [0, 0.175, 0]),
      piece(metal, [0.03, 0.5, 0.13], [-side * (width / 2 - 0.05), 1.1, 0]),
    )
    return leaf
  }

  const all = doors.map(door => {
    const { a, b } = door
    const width = Math.abs(a.x - b.x) + Math.abs(a.z - b.z)
    const place = new THREE.Group()
    const centre = doorCentre(door)
    place.position.set(centre.x, 0, centre.z)
    place.rotation.y = a.x === b.x ? -Math.PI / 2 : 0
    const leaves = [-1, 1].map(side => ({ side, leaf: makeLeaf(width / 2, side) }))
    for (const { leaf } of leaves) place.add(leaf)
    group.add(place)
    return { door, width, leaves, shut: undefined as number | undefined }
  })

  return {
    group,
    update(state, seconds, { lessMotion }) {
      for (const each of all) {
        each.shut = slide(each.shut, isShut(state, each.door) ? 1 : 0, seconds, lessMotion)
        const whole = each.width / 2
        const shown = lip + each.shut * (whole - lip)
        for (const { side, leaf } of each.leaves) {
          // The walls have no inside to slide into, so each leaf folds into its side of the frame.
          leaf.scale.x = shown / whole
          leaf.position.x = side * (whole - shown / 2)
        }
      }
    },
    dispose() {
      bar.dispose()
      for (const material of [frame, pane, metal]) material.dispose()
    },
  }
}

import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const pieces: [colour: number, size: [number, number, number], place: [number, number, number], round?: number][] = [
  [0x9b9184, [0.34, 0.2, 0.15], [0, 0.1, 0], 0.035],
  [0x9a4038, [0.344, 0.05, 0.154], [0, 0.1, 0], 0.024],
  [0x26282a, [0.31, 0.012, 0.022], [-0.01, 0.2, 0]],
  [0x26282a, [0.012, 0.07, 0.022], [-0.171, 0.155, 0]],
  [0x4b4f50, [0.012, 0.06, 0.018], [-0.178, 0.095, 0.004]],
]

/** The soft grey canvas pouch from the props sheet: a faded red band, and a zip over the top with a hanging pull. */
export function makePouch(): THREE.Group {
  const pouch = new THREE.Group()
  for (const [color, size, place, round = 0.004] of pieces) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 3, round), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))
    mesh.position.set(...place)
    pouch.add(mesh)
  }
  return pouch
}

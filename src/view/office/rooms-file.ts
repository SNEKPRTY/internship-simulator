import * as THREE from 'three/webgpu'
import type { RoomId } from '../../office/office.ts'

/** A light that people can see on the ceiling, a desk or a wall. */
export type Lamp = { x: number; y: number; z: number; width: number; depth: number; colour: number; power: number }
export type RoomsHeader = {
  version: 2
  /** Fingerprint of the plan and dressing this was made from. */
  source: string
  vertices: number
  indices: number
  /** The light level that a full byte stands for, before squaring. */
  brightest: number
  groups: { room: RoomId; look: string; start: number; count: number }[]
  lamps: Lamp[]
}

export function readHeader(bytes: ArrayBuffer): { header: RoomsHeader; end: number } {
  const size = new DataView(bytes).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))) as RoomsHeader
  if (header.version !== 2) throw new Error(`Rooms version ${String(header.version)} is not supported.`)
  return { header, end: 4 + size }
}

/** Reads the packed rooms that plans/bake.ts writes. One geometry holds everything, with a group per room and material. */
export function readRooms(bytes: ArrayBuffer): { header: RoomsHeader; geometry: THREE.BufferGeometry } {
  const { header, end } = readHeader(bytes)
  const { vertices, indices, groups } = header
  if (bytes.byteLength !== end + vertices * 24 + indices * 4) throw new Error('The rooms file is incomplete.')
  const geometry = new THREE.BufferGeometry()
  let at = end
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes, at, vertices * 3), 3))
  at += vertices * 12
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes, at, vertices * 4), 4, true))
  at += vertices * 4
  geometry.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(bytes, at, vertices * 4), 4, true))
  at += vertices * 4
  geometry.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(bytes, at, vertices * 4), 4, true))
  at += vertices * 4
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes, at, indices), 1))
  for (const [index, { start, count }] of groups.entries()) geometry.addGroup(start, count, index)
  return { header, geometry }
}

/** One mesh for each room, all sharing the same corners, so a room that nobody can see costs nothing to draw. */
export function splitByRoom({ groups }: RoomsHeader, whole: THREE.BufferGeometry, materials: readonly THREE.Material[]) {
  return [...new Set(groups.map(({ room }) => room))].map(id => {
    const geometry = new THREE.BufferGeometry()
    for (const [name, attribute] of Object.entries(whole.attributes)) geometry.setAttribute(name, attribute)
    geometry.setIndex(whole.index)
    // Every room uses every corner's list, so its real size has to be worked out from its own triangles.
    const box = new THREE.Box3(), corner = new THREE.Vector3()
    for (const [index, { room, start, count }] of groups.entries()) {
      if (room !== id) continue
      geometry.addGroup(start, count, index)
      for (let at = start; at < start + count; at++)
        box.expandByPoint(corner.fromBufferAttribute(whole.getAttribute('position'), whole.index!.getX(at)))
    }
    geometry.boundingBox = box
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    return { id, mesh: new THREE.Mesh(geometry, [...materials]) }
  })
}

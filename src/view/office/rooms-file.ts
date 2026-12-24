import * as THREE from 'three/webgpu'

/** A light that people can see on the ceiling, a desk or a wall. */
export type Lamp = { x: number; y: number; z: number; width: number; depth: number; colour: number; power: number }
export type RoomsHeader = {
  version: 1
  /** Fingerprint of the plan and dressing this was made from. */
  source: string
  vertices: number
  indices: number
  /** The light level that a full byte stands for, before squaring. */
  brightest: number
  groups: { look: string; start: number; count: number }[]
  lamps: Lamp[]
}

export function readHeader(bytes: ArrayBuffer): { header: RoomsHeader; end: number } {
  const size = new DataView(bytes).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))) as RoomsHeader
  if (header.version !== 1) throw new Error(`Rooms version ${String(header.version)} is not supported.`)
  return { header, end: 4 + size }
}

/** Reads the packed rooms that plans/bake.ts writes. One geometry holds everything, with a group per material. */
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

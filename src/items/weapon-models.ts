import * as THREE from 'three/webgpu'
import type { Item } from '../simulation/types.ts'

type Size = [number, number, number]
const surface = (colour: number, roughness = 0.6) => new THREE.MeshStandardMaterial({ color: colour, roughness })
const box = (size: Size, colour: number, at: Size, roughness?: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), surface(colour, roughness))
  mesh.position.set(...at)
  return mesh
}
/** A round bar along Z, from `start` to `start + length`. */
const bar = (radii: [number, number], length: number, colour: number, start: number, sides = 12) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radii[1], radii[0], length, sides), surface(colour))
  mesh.rotation.x = Math.PI / 2
  mesh.position.z = start + length / 2
  return mesh
}

function makeStapler() {
  const arm = box([0.045, 0.035, 0.27], 0xa8322a, [0, 0.055, 0.07])
  arm.rotation.x = -0.09
  return [box([0.05, 0.014, 0.29], 0x2b2c2e, [0, 0, 0.07]), arm, box([0.05, 0.05, 0.045], 0x2b2c2e, [0, 0.026, -0.05])]
}

function makeUmbrella() {
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 16, Math.PI), surface(0x6b4326))
  hook.rotation.set(0, Math.PI / 2, Math.PI)
  hook.position.set(0, 0.045, -0.1)
  return [hook, bar([0.012, 0.012], 0.2, 0x6b4326, -0.1), bar([0.042, 0.016], 0.62, 0x1f2f4d, 0.1, 8), bar([0.008, 0.004], 0.1, 0xb5b7b8, 0.72)]
}

function makePistol() {
  const grip = box([0.03, 0.12, 0.048], 0x2a2522, [0, -0.025, -0.012], 0.85)
  grip.rotation.x = 0.2
  return [grip, box([0.032, 0.04, 0.2], 0x3b3e43, [0, 0.055, 0.055], 0.35), box([0.012, 0.012, 0.012], 0xe8e2cc, [0, 0.081, 0.145])]
}

function makeAmmo() {
  const rounds = [-0.03, 0, 0.03].map(x => {
    const round = bar([0.009, 0.007], 0.05, 0xc79a45, 0)
    round.rotation.x = 0
    round.position.set(x, 0.085, 0)
    return round
  })
  return [box([0.12, 0.07, 0.08], 0x8d6b42, [0, 0.035, 0], 0.9), box([0.122, 0.025, 0.082], 0xd9cfae, [0, 0.035, 0], 0.9), ...rounds]
}

const makers: Partial<Record<Item, () => THREE.Object3D[]>> = {
  stapler: makeStapler, umbrella: makeUmbrella, pistol: makePistol, ammo: makeAmmo,
}
/** The hand holds the origin. A weapon points along +Z, with its top along +Y. */
export function makeWeapon(item: Item): THREE.Group | undefined {
  const parts = makers[item]?.()
  return parts && new THREE.Group().add(...parts)
}

/** The same model as it lies on the floor. The pistol lies on its side. */
export function makeLyingWeapon(item: Item): THREE.Group | undefined {
  const weapon = makeWeapon(item)
  if (!weapon) return undefined
  if (item === 'pistol') weapon.rotation.z = Math.PI / 2
  const heights: Partial<Record<Item, number>> = { stapler: 0.01, umbrella: 0.045, pistol: 0.02 }
  weapon.position.y = heights[item] ?? 0
  weapon.position.z = item === 'umbrella' ? -0.3 : 0
  return new THREE.Group().add(weapon)
}

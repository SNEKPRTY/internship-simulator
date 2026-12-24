import * as THREE from 'three/webgpu'
import { distance } from '../simulation/points.ts'
import type { GameState, Item, Point, Radio } from '../simulation/types.ts'
import type { ViewPart } from '../view/view.ts'
import { makeLyingWeapon } from './weapon-models.ts'
import { nearestSpot } from './shelves.ts'

const slideSeconds = 0.7
const shelfSeenWithin = 4

/** Where a radio is on its way across the floor. It slows down as it slides. */
export function radioAt({ from, position, placedAt }: Radio, now: number): Point {
  const share = Math.min(1, Math.max(0, (now - placedAt) / slideSeconds))
  const eased = 1 - (1 - share) ** 2
  return { x: from.x + (position.x - from.x) * eased, z: from.z + (position.z - from.z) * eased }
}

const box = (size: [number, number, number], colour: number, at: [number, number, number]) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75 }))
  mesh.position.set(...at)
  return mesh
}

/** The small beige radio: a speaker grille, a dial, a handle and an aerial. */
function makeRadio() {
  const radio = new THREE.Group()
  radio.add(
    box([0.34, 0.2, 0.1], 0xcdbd98, [0, 0.11, 0]), box([0.17, 0.13, 0.008], 0x4a4338, [-0.065, 0.11, 0.052]),
    box([0.1, 0.03, 0.008], 0xe9dfc4, [0.1, 0.16, 0.052]), box([0.26, 0.02, 0.025], 0x6b604d, [0, 0.255, 0]),
    box([0.02, 0.05, 0.025], 0x6b604d, [-0.12, 0.235, 0]), box([0.02, 0.05, 0.025], 0x6b604d, [0.12, 0.235, 0]),
  )
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.014, 20), new THREE.MeshStandardMaterial({ color: 0x3a342b }))
  dial.rotation.x = Math.PI / 2
  dial.position.set(0.1, 0.085, 0.054)
  const aerial = box([0.008, 0.3, 0.008], 0xb9b9b2, [0.2, 0.32, -0.03])
  aerial.rotation.z = -0.45
  radio.add(dial, aerial)
  return radio
}

/** Models for things that lie on the floor. The heal is drawn with the office's other clues. */
const models: Partial<Record<Item, () => THREE.Group>> = {
  radio: makeRadio,
  ...Object.fromEntries((['stapler', 'umbrella', 'pistol', 'ammo'] as const).map(item => [item, () => makeLyingWeapon(item)!])),
}

const flat = (inner: number, outer: number, colour: number, opacity: number) => {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 36),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.02
  return mesh
}

/** Things to carry, radios at work, and the marks that show what Nia could do with them. */
export function openItems(): ViewPart {
  const group = new THREE.Group()
  const lying = new Map<string, THREE.Group>()
  const placed: { radio: THREE.Group; wave: THREE.Mesh }[] = []
  const landing = flat(0.2, 0.26, 0xcdbd98, 0.6)
  const comeDown = flat(0.3, 0.4, 0xf3e2b8, 0.8)
  // What Nia is about to vault would hide it.
  ;(comeDown.material as THREE.MeshBasicMaterial).depthTest = false
  comeDown.renderOrder = 5
  const spots = new Map<string, THREE.Mesh>()
  group.add(landing, comeDown)

  function showLying({ pickups }: GameState) {
    for (const model of lying.values()) model.visible = false
    for (const { id, item, position, takenBy } of pickups) {
      const make = models[item]
      if (takenBy || !make) continue
      let model = lying.get(id)
      if (!model) {
        model = make()
        model.add(flat(0.3, 0.34, 0xf3e2b8, 0.55))
        lying.set(id, model)
        group.add(model)
      }
      model.position.set(position.x, 0, position.z)
      model.visible = true
    }
  }

  function showRadios({ radios = [], now }: GameState, lessMotion: boolean) {
    while (placed.length < radios.length) {
      const pair = { radio: makeRadio(), wave: flat(0.94, 1, 0xf3e2b8, 0.5) }
      placed.push(pair)
      group.add(pair.radio, pair.wave)
    }
    for (const [index, { radio, wave }] of placed.entries()) {
      const each = radios[index]
      radio.visible = each !== undefined
      wave.visible = each !== undefined && now >= each.playsAt
      if (!each) continue
      const at = radioAt(each, now)
      radio.position.set(at.x, 0, at.z)
      radio.rotation.y = lessMotion ? 0.4 : 0.4 + Math.min(slideSeconds, now - each.placedAt) * 5
      wave.position.set(at.x, 0.02, at.z)
      const pulse = lessMotion ? 0.5 : (now - each.playsAt) % 1
      wave.scale.setScalar(0.3 + pulse * 1.3)
      ;(wave.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - pulse)
    }
  }

  return {
    group,
    update(state, _seconds, { lessMotion }) {
      showLying(state)
      showRadios(state, lessMotion)
      const { nia } = state.interns
      landing.visible = state.radioLanding !== undefined && nia.outcome === undefined
      if (state.radioLanding) landing.position.set(state.radioLanding.x, 0.02, state.radioLanding.z)
      comeDown.visible = state.vaultLanding !== undefined
      if (state.vaultLanding) comeDown.position.set(state.vaultLanding.x, 0.02, state.vaultLanding.z)
      for (const shelf of state.shelves ?? []) {
        const { id, checkedBy } = shelf
        const position = nearestSpot(shelf, nia.position)
        const spot = spots.get(id) ?? flat(0.16, 0.2, 0xe6e8e0, 0.4)
        if (!spots.has(id)) {
          spots.set(id, spot)
          group.add(spot)
        }
        spot.position.set(position.x, 0.02, position.z)
        spot.visible = !checkedBy.includes('nia') && distance(nia.position, position) < shelfSeenWithin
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

import * as THREE from 'three/webgpu'
import type { Actor } from '../figures/figures.ts'
import { makePouch } from '../office/pouch.ts'

/** The first aid pouch from the floor, small enough for one hand. */
export function openHeldHeal() {
  const object = new THREE.Group()
  const pouch = makePouch()
  pouch.scale.setScalar(0.62)
  pouch.position.y = -0.062
  object.add(pouch)
  const parts = pouch.children.filter(part => part instanceof THREE.Mesh)
  for (const part of parts) part.castShadow = true
  const wrist = new THREE.Vector3()
  const elbow = new THREE.Vector3()
  return {
    object,
    /** Put it in the right hand, past the wrist along the forearm. */
    holdBy(actor: Actor) {
      actor.jointAt('hand_r', wrist)
      actor.jointAt('lowerarm_r', elbow)
      object.position.copy(wrist).addScaledVector(elbow.subVectors(wrist, elbow).normalize(), 0.11)
      object.position.y += 0.05
      object.rotation.y = actor.object.rotation.y
      object.visible = true
    },
    dispose() {
      for (const { geometry, material } of parts) {
        geometry.dispose()
        material.dispose()
      }
    },
  }
}

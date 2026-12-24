import * as THREE from 'three/webgpu'
import type { Actor } from '../figures/figures.ts'

/** The first aid pouch from the floor, small enough for one hand. */
export function openHeldHeal() {
  const object = new THREE.Group()
  const parts = ([[0x9b9184, [0.2, 0.13, 0.08], 0], [0xb23a30, [0.204, 0.036, 0.084], 0], [0x26282a, [0.12, 0.012, 0.02], 0.07]] as const)
    .map(([color, size, y]) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshLambertMaterial({ color }))
      mesh.position.y = y
      mesh.castShadow = true
      object.add(mesh)
      return mesh
    })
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

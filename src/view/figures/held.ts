import * as THREE from 'three/webgpu'
import { handOf } from '../../items/inventory.ts'
import { makeWeapon } from '../../items/weapon-models.ts'
import type { Intern, Item } from '../../simulation/types.ts'
import type { Rig } from './pack.ts'
import type { PoseSolver } from './pose.ts'

const flashSeconds = 0.06
/** How far each weapon tips from the line of the forearm towards the front of a hanging hand, in radians. */
const tips: Partial<Record<Item, number>> = { pistol: 0, stapler: 0.7, umbrella: 0.8 }

function makeFlash() {
  const flash = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.2, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }))
  flash.rotation.x = -Math.PI / 2
  flash.position.set(0, 0.055, 0.25)
  return flash
}

/** The weapon in an intern's right hand. Add `object` beside the figure, and update it after the pose. */
export function createHeldWeapon() {
  const object = new THREE.Group()
  object.name = 'held weapon'
  object.matrixAutoUpdate = false
  object.visible = false
  const models = new Map<Item, THREE.Group>()
  const flash = makeFlash()
  object.add(flash)
  const [rest, posed] = [new THREE.Matrix4(), new THREE.Matrix4()]
  const [along, up, across] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let loaded: number | undefined
  let flashLeft = 0

  function place(rig: Rig, pose: PoseSolver, item: Item) {
    const hand = pose.joint('hand_r')
    const wrist = new THREE.Vector3(...rig.joints[hand]!.position)
    along.copy(wrist).sub(new THREE.Vector3(...rig.joints[pose.joint('lowerarm_r')]!.position)).normalize()
    // The front of the body, squared to the forearm.
    up.set(0, 0, 1).addScaledVector(along, -along.z).normalize()
    across.crossVectors(up, along)
    const palm = wrist.addScaledVector(along, 0.07)
    const tip = tips[item] ?? 0
    along.applyAxisAngle(across, -tip)
    up.applyAxisAngle(across, -tip)
    rest.makeBasis(across, up, along).setPosition(palm)
    const m = pose.palette
    const at = hand * 12
    posed.set(m[at]!, m[at + 1]!, m[at + 2]!, m[at + 3]!, m[at + 4]!, m[at + 5]!, m[at + 6]!, m[at + 7]!, m[at + 8]!, m[at + 9]!, m[at + 10]!, m[at + 11]!, 0, 0, 0, 1)
    object.matrix.multiplyMatrices(posed, rest)
    object.matrixWorldNeedsUpdate = true
  }

  return {
    object,
    get isFlashing() {
      return flash.visible
    },
    update(intern: Intern | undefined, rig: Rig, pose: PoseSolver, seconds: number) {
      const hand = intern && handOf(intern)
      const item = hand && hand in tips ? hand : undefined
      const isShot = item === 'pistol' && loaded !== undefined && intern?.loaded === loaded - 1
      loaded = item === 'pistol' ? intern?.loaded : undefined
      flashLeft = isShot ? flashSeconds : Math.max(0, flashLeft - seconds)
      flash.visible = flashLeft > 0 && item === 'pistol'
      object.visible = item !== undefined
      if (!item) return
      if (!models.has(item)) {
        const model = makeWeapon(item)!
        models.set(item, model)
        object.add(model)
      }
      for (const [each, model] of models) model.visible = each === item
      place(rig, pose, item)
    },
    dispose() {
      object.removeFromParent()
      object.traverse(each => {
        if (!(each instanceof THREE.Mesh)) return
        each.geometry.dispose()
        each.material.dispose()
      })
    },
  }
}

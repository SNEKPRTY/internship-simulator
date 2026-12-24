import * as THREE from 'three/webgpu'
import { uv } from 'three/tsl'
import { createSplatFigure } from '#look'
import type { GameState, Intern, InternId } from '../../simulation/types.ts'
import { liftAt } from '../../vault/vault.ts'
import { openHeldHeal } from '../story/held-heal.ts'
import { standAt } from '../place.ts'
import type { ViewPart } from '../view.ts'
import { createHeldWeapon } from './held.ts'
import { createMannequin, mannequinRig, type Outfit } from './mannequin.ts'
import { isBehindWall } from './hidden.ts'
import { createMotionReader } from './motion.ts'
import { openPack, type CharacterPack, type Rig } from './pack.ts'
import type { PoseInput } from './pose.ts'
import type { Figure } from './splat-figure.ts'

const outfits: Record<InternId, Outfit> = {
  nia: { skin: 0x8f5434, hair: 0x211d20, jacket: 0x2f6466, trousers: 0x343136, shoes: 0x262122, accent: 0xefe2cd, style: 'bun' },
  celeste: { skin: 0xad6c43, hair: 0x231d20, jacket: 0x6d2a55, trousers: 0x322d33, shoes: 0x1f1b1e, accent: 0xf3e8d6, style: 'bob' },
  aaron: { skin: 0xd99a6c, hair: 0x28211f, jacket: 0xaab0ca, trousers: 0x403d3f, shoes: 0x1f1c1d, accent: 0x2c4a86, style: 'short' },
  marisol: { skin: 0xcf8558, hair: 0x35241f, jacket: 0xa24b49, trousers: 0x4a403e, shoes: 0x33251f, accent: 0xf1e3d3, style: 'ponytail' },
  june: { skin: 0xefbb98, hair: 0x8c3d20, jacket: 0x474550, trousers: 0x38343a, shoes: 0x2a2325, accent: 0xa7a4a4, style: 'bob' },
  nolan: { skin: 0xb87446, hair: 0x2a2324, jacket: 0x36494b, trousers: 0x4b423f, shoes: 0x42291e, accent: 0x85807f, style: 'bun' },
  yara: { skin: 0xdba27a, hair: 0x35261f, jacket: 0x9c4a26, trousers: 0x37343a, shoes: 0x221e20, accent: 0x343236, style: 'bun' },
  ellis: { skin: 0xa2663f, hair: 0x241d1c, jacket: 0x2b282c, trousers: 0x4d4b56, shoes: 0x1e1b1c, accent: 0xead9bd, style: 'short' },
}

/** A soft spot under each intern, so they stand on the floor without a shadow map. */
function createShadeMaterial() {
  const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false })
  material.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().clamp().mul(0.5)
  return material
}

type LoadPack = () => Promise<CharacterPack | null>
let sharedPack: ReturnType<LoadPack> | undefined
/** The round and every scene read the pack once between them. */
const loadOnce: LoadPack = () => (sharedPack ??= openPack('characters/'))

export type Actor = {
  /** Stands on the floor at its own origin and faces +Z. */
  readonly object: THREE.Group
  update(seconds: number, input: PoseInput): void
  /** Show the weapon in this intern's hand, or nothing. Call it after `update`. */
  hold(intern: Intern | undefined, seconds: number): void
  /** Where a joint is, in the space the object stands in. */
  jointAt(name: string, into: THREE.Vector3): THREE.Vector3
  dispose(): void
}

/**
 * One intern, for the round or for a scene. The finished interns are a private pack at `characters/`, which only
 * protected previews serve. Everyone starts as a mannequin, and the finished figure takes over once it has loaded.
 * Only somebody who stands in the real rooms may hide behind their walls.
 */
export const openActor = (id: InternId, isInRound = false, load = loadOnce): Actor => openPerson(id, outfits[id], isInRound, load)

/** Somebody who only appears in a scene. The pack may hold a finished figure for them too. */
export function openPerson(id: string, outfit: Outfit, isInRound = false, load = loadOnce): Actor {
  const object = new THREE.Group()
  let figure: Figure = createMannequin(outfit)
  let rig: Rig = mannequinRig
  const held = createHeldWeapon()
  object.add(figure.object)
  let isOpen = true

  async function finish(pack: CharacterPack) {
    const actor = pack.actors.get(id)
    if (!actor) return
    const cloud = await pack.load(id)
    if (!isOpen) return
    const finished = createSplatFigure(actor.rig, cloud, isInRound ? isBehindWall : undefined)
    figure.dispose()
    figure = finished
    rig = actor.rig
    object.add(figure.object)
  }
  // Waiting here would hold up the round, and a missing or damaged pack must not stop it.
  load().then(pack => pack && finish(pack)).catch((error: unknown) => console.warn(`Keeping the stand-in for ${id}.`, error))

  return {
    object,
    update: (seconds, input) => figure.update(seconds, input),
    hold(intern, seconds) {
      held.update(intern, rig, figure.pose, seconds)
      if (held.object.visible) object.add(held.object)
    },
    jointAt(name, into) {
      object.updateMatrix()
      return into.fromArray(figure.pose.positions, figure.pose.joint(name) * 3).applyMatrix4(object.matrix)
    },
    dispose() {
      isOpen = false
      figure.dispose()
      held.dispose()
    },
  }
}

const shadeHeight = 0.012

export async function openFigures(load?: LoadPack): Promise<ViewPart> {
  const group = new THREE.Group()
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), createShadeMaterial())
  spot.position.y = shadeHeight
  const figures = (Object.keys(outfits) as InternId[]).map(id => {
    const actor = openActor(id, true, load)
    const shade = spot.clone()
    actor.object.add(shade)
    group.add(actor.object)
    return { id, actor, shade, read: createMotionReader() }
  })
  const heal = openHeldHeal()
  group.add(heal.object)

  return {
    group,
    update({ interns, now }: GameState, seconds, { poses, healHeldBy }) {
      heal.object.visible = false
      for (const { id, actor, shade, read } of figures) {
        const intern = interns[id]
        actor.object.visible = intern.outcome !== 'escaped'
        const lift = liftAt(intern.vault, now)
        standAt(actor.object, intern.position, lift)
        shade.position.y = shadeHeight - lift
        actor.object.rotation.y = intern.facing
        const motion = read(intern, now, seconds, intern.lastHit && interns[intern.lastHit.by].position)
        actor.update(seconds, poses?.[id] ? { ...motion, pose: poses[id] } : motion)
        // A scene decides what the hands do.
        actor.hold(poses?.[id] ? undefined : intern, seconds)
        if (id === healHeldBy) heal.holdBy(actor)
      }
    },
    dispose() {
      for (const { actor } of figures) actor.dispose()
      heal.dispose()
      spot.geometry.dispose()
      spot.material.dispose()
    },
  }
}

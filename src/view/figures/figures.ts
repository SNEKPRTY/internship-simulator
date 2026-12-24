import * as THREE from 'three/webgpu'
import { uv } from 'three/tsl'
import type { GameState, InternId } from '../../simulation/types.ts'
import type { ViewPart } from '../view.ts'
import { createMannequin, type Outfit } from './mannequin.ts'
import { isBehindWall } from './hidden.ts'
import { createMotionReader } from './motion.ts'
import { openPack, type CharacterPack } from './pack.ts'
import { createSplatFigure, type Figure } from './splat-figure.ts'

const outfits: Record<InternId, Outfit> = {
  nia: { skin: 0x8f5434, hair: 0x211d20, jacket: 0x2f6466, trousers: 0x343136, shoes: 0x262122, accent: 0xefe2cd, style: 'bun' },
  celeste: { skin: 0xad6c43, hair: 0x231d20, jacket: 0x6d2a55, trousers: 0x322d33, shoes: 0x1f1b1e, accent: 0xf3e8d6, style: 'bob' },
  aaron: { skin: 0xd99a6c, hair: 0x28211f, jacket: 0xaab0ca, trousers: 0x403d3f, shoes: 0x1f1c1d, accent: 0x2c4a86, style: 'short' },
  marisol: { skin: 0xcf8558, hair: 0x35241f, jacket: 0xa24b49, trousers: 0x4a403e, shoes: 0x33251f, accent: 0xf1e3d3, style: 'ponytail' },
}

/** A soft spot under each intern, so they stand on the floor without a shadow map. */
function createShadeMaterial() {
  const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false })
  material.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().clamp().mul(0.5)
  return material
}

/**
 * The finished interns are a private pack at `characters/`, which only protected previews serve.
 * Everyone starts as a mannequin, and each finished figure replaces its mannequin once it has loaded.
 */
export async function openFigures(load: () => Promise<CharacterPack | null> = () => openPack('characters/')): Promise<ViewPart> {
  const group = new THREE.Group()
  const shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), createShadeMaterial())
  shade.position.y = 0.012
  const figures = (Object.keys(outfits) as InternId[]).map(id => {
    const holder = new THREE.Group()
    const figure: Figure = createMannequin(outfits[id])
    holder.add(figure.object, shade.clone())
    group.add(holder)
    return { id, holder, figure, read: createMotionReader() }
  })
  let isOpen = true

  async function finish(pack: CharacterPack) {
    await Promise.all(figures.map(async slot => {
      const actor = pack.actors.get(slot.id)
      if (!actor) return
      try {
        const cloud = await pack.load(slot.id)
        if (!isOpen) return
        const finished = createSplatFigure(actor.rig, cloud, isBehindWall)
        slot.figure.dispose()
        slot.figure = finished
        slot.holder.add(finished.object)
      } catch (error) {
        console.warn(`Keeping the stand-in for ${slot.id}.`, error)
      }
    }))
  }
  // Waiting here would hold up the round, and a missing or damaged pack must not stop it.
  load().then(pack => pack && finish(pack))
    .catch((error: unknown) => console.warn('Keeping the stand-in interns.', error))

  return {
    group,
    update({ interns, now }: GameState, seconds) {
      for (const { id, holder, figure, read } of figures) {
        const intern = interns[id]
        holder.visible = intern.outcome !== 'escaped'
        holder.position.set(intern.position.x, 0, intern.position.z)
        holder.rotation.y = intern.facing
        figure.update(seconds, read(intern, now, seconds, intern.lastHit && interns[intern.lastHit.by].position))
      }
    },
    dispose() {
      isOpen = false
      for (const { figure } of figures) figure.dispose()
      shade.geometry.dispose()
      shade.material.dispose()
    },
  }
}

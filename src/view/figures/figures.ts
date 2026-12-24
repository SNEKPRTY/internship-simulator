import * as THREE from 'three/webgpu'
import type { GameState, InternId } from '../../simulation/types.ts'
import type { ViewPart } from '../view.ts'

const jackets: Record<InternId, number> = { nia: 0x2f6f8f, celeste: 0xb0563f, aaron: 0x5f7f45, marisol: 0x8a5a9a }

/** Stand-in: capsules with a nose that shows the facing. The characters thread draws the finished figures here. */
export async function openFigures(): Promise<ViewPart> {
  const group = new THREE.Group()
  const body = new THREE.CapsuleGeometry(0.28, 1.1, 6, 16)
  const nose = new THREE.BoxGeometry(0.12, 0.1, 0.2)
  const figures = (Object.keys(jackets) as InternId[]).map(id => {
    const material = new THREE.MeshStandardMaterial({ color: jackets[id], roughness: 0.8 })
    const figure = new THREE.Group()
    const [torso, face] = [new THREE.Mesh(body, material), new THREE.Mesh(nose, material)]
    torso.position.y = 0.83
    face.position.set(0, 1.45, 0.3)
    figure.add(torso, face)
    group.add(figure)
    return { id, figure, material }
  })
  return {
    group,
    update({ interns }: GameState) {
      for (const { id, figure } of figures) {
        const { position, facing, outcome, knockedOutUntil } = interns[id]
        const isDown = knockedOutUntil !== undefined || outcome === 'dead' || outcome === 'incapacitated'
        figure.visible = outcome !== 'escaped'
        figure.position.set(position.x, isDown ? 0.3 : 0, position.z)
        figure.rotation.set(isDown ? -Math.PI / 2 : 0, facing, 0, 'YXZ')
      }
    },
    dispose() {
      body.dispose()
      nose.dispose()
      for (const { material } of figures) material.dispose()
    },
  }
}

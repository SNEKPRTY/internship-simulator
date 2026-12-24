import * as THREE from 'three/webgpu'
import type { GameState } from '../simulation/types.ts'
import { openFollowCamera, type Look } from './camera.ts'
import { openFigures } from './figures/figures.ts'
import { openOffice } from './office/office-view.ts'

export type View = {
  draw(state: GameState, seconds: number, look: Look): void
  resize(): void
  dispose(): void
  /** Which graphics system the browser gave us. */
  backend: 'webgpu' | 'webgl2'
}
/** One part of the picture. The view adds its group to the scene and updates it once a frame. */
export type ViewPart = {
  group: THREE.Group
  update(state: GameState, seconds: number, look: Look): void
  dispose(): void
}

/**
 * Compile everything a round can show, hidden or not, while the title is up. Otherwise the first gas, shutter or
 * sign would stop the picture for a moment just as a room seals.
 */
async function prepareAll(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const hidden: THREE.Object3D[] = []
  const culled: THREE.Object3D[] = []
  scene.traverse(each => {
    if (!each.visible) hidden.push(each)
    if (each.frustumCulled) culled.push(each)
  })
  for (const each of hidden) each.visible = true
  for (const each of culled) each.frustumCulled = false
  await renderer.compileAsync(scene, camera)
  // Drawing once, too small to see, also sends every picture and shape to the graphics card.
  const target = new THREE.RenderTarget(4, 4)
  renderer.setRenderTarget(target)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  target.dispose()
  for (const each of hidden) each.visible = false
  for (const each of culled) each.frustumCulled = true
}

export async function openView(canvas: HTMLCanvasElement): Promise<View> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
  await renderer.init()
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80)
  const follow = openFollowCamera(camera)
  const parts: ViewPart[] = await Promise.all([openOffice(), openFigures()])
  for (const part of parts) scene.add(part.group)
  scene.background = new THREE.Color(0x070a09)
  await prepareAll(renderer, scene, camera)

  return {
    backend: 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2',
    draw(state, seconds, look) {
      for (const part of parts) part.update(state, seconds, look)
      follow(state, look, seconds)
      renderer.render(scene, camera)
    },
    resize() {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    },
    dispose() {
      for (const part of parts) part.dispose()
      renderer.dispose()
    },
  }
}

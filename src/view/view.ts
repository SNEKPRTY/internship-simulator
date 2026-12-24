import * as THREE from 'three/webgpu'
import type { GameState } from '../simulation/types.ts'
import { openFollowCamera, type Look } from './camera.ts'
import { openFigures } from './figures/figures.ts'
import { openOffice } from './office/office-view.ts'
import { openDoorLeaves } from '../doors/door-view.ts'
import { openItems } from '../items/item-view.ts'
import { openTraces } from '../traces/trace-view.ts'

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

export async function openView(canvas: HTMLCanvasElement): Promise<View> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
  await renderer.init()
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80)
  const follow = openFollowCamera(camera)
  const parts: ViewPart[] = await Promise.all([openOffice(), openFigures(), openItems(), openTraces(), openDoorLeaves()])
  for (const part of parts) scene.add(part.group)
  scene.background = new THREE.Color(0x070a09)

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

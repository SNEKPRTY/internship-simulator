// How the picture is finished on its way to the screen, how a finished intern is drawn,
// and what the rooms are made of.
// A private build puts its own look in place of this file (see vite.config.ts), so keep these names and types.
import type * as THREE from 'three/webgpu'

export { createSplatFigure } from './figures/splat-figure.ts'
export { makeRoomMaterials } from './office/room-materials.ts'

export type Finish = {
  /** Where scenes are drawn first, or null when they go straight to the canvas. */
  readonly target: THREE.RenderTarget | null
  /** `isPage` says that the picture is something to read. */
  paint(scene: THREE.Scene, camera: THREE.PerspectiveCamera, isPage?: boolean): void
  /** Call it after the renderer has its new size. */
  resize(): void
  dispose(): void
}

export function openFinish(renderer: THREE.WebGPURenderer): Finish {
  return {
    target: null,
    paint: (scene, camera) => void renderer.render(scene, camera),
    resize() {},
    dispose() {},
  }
}

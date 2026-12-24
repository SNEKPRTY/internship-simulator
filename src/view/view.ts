import * as THREE from 'three/webgpu'
import { openFinish, type Finish } from '#look'
import type { GameState } from '../simulation/types.ts'
import { openFollowCamera, playFov, type Look } from './camera.ts'
import { openFigures } from './figures/figures.ts'
import { openOffice } from './office/office-view.ts'
import { openDoorLeaves } from '../doors/door-view.ts'
import { openItems } from '../items/item-view.ts'
import { openTraces } from '../traces/trace-view.ts'
import { placeInBuilding } from '../simulation/geometry.ts'
import { placeCamera, type Place, type Shot } from './story/film.ts'

export type View = {
  draw(state: GameState, seconds: number, look: Look): void
  /** Draw a set of its own instead of the office. */
  drawStage(stage: Stage, seconds: number): void
  resize(): void
  dispose(): void
  /** Which graphics system the browser gave us. */
  backend: 'webgpu' | 'webgl2'
}
/** A film set with its own camera, for scenes that do not happen in the round. */
export type Stage = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** Whether the picture is a page to read, which a finish must keep sharp. */
  readonly isPage?: boolean
  update(seconds: number): void
  resize(aspect: number): void
  dispose(): void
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
async function prepareAll(renderer: THREE.WebGPURenderer, finish: Finish, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const hidden: THREE.Object3D[] = []
  const culled: THREE.Object3D[] = []
  scene.traverse(each => {
    if (!each.visible) hidden.push(each)
    if (each.frustumCulled) culled.push(each)
  })
  for (const each of hidden) each.visible = true
  for (const each of culled) each.frustumCulled = false
  // The finish may draw into a picture of its own, which needs programs of its own.
  renderer.setRenderTarget(finish.target)
  await renderer.compileAsync(scene, camera)
  // Drawing once, too small to see, also sends every picture and shape to the graphics card.
  const target = finish.target ? undefined : new THREE.RenderTarget(4, 4)
  renderer.setRenderTarget(finish.target ?? target!)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  target?.dispose()
  for (const each of hidden) each.visible = false
  for (const each of culled) each.frustumCulled = true
}

/** Scenes plan their shots on the map of Nia's floor. */
function onFloorOf({ interns }: GameState, shot: Shot): Shot {
  const { position } = interns.nia
  const { x, y } = placeInBuilding(position)
  const move = ([atX, atY, atZ]: Place): Place => [atX - position.x + x, atY + y, atZ]
  return { ...shot, from: move(shot.from), at: move(shot.at) }
}

export async function openView(canvas: HTMLCanvasElement): Promise<View> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
  await renderer.init()
  const finish = openFinish(renderer)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(playFov, 1, 0.05, 80)
  const follow = openFollowCamera(camera)
  const parts: ViewPart[] = await Promise.all([openOffice(), openFigures(), openItems(), openTraces(), openDoorLeaves()])
  for (const part of parts) scene.add(part.group)
  scene.background = new THREE.Color(0x070a09)
  await prepareAll(renderer, finish, scene, camera)
  let stageBefore: Stage | undefined

  return {
    backend: 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2',
    draw(state, seconds, look) {
      for (const part of parts) part.update(state, seconds, look)
      if (look.shot) {
        placeCamera(camera, onFloorOf(state, look.shot))
        follow.reset()
      } else {
        if (camera.view) camera.clearViewOffset()
        follow.update(state, look, seconds)
      }
      finish.paint(scene, camera, look.shot?.fits)
    },
    drawStage(stage, seconds) {
      if (stage !== stageBefore) {
        stage.resize(camera.aspect)
        stageBefore = stage
      }
      stage.update(seconds)
      finish.paint(stage.scene, stage.camera, stage.isPage)
    },
    resize() {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      renderer.setSize(width, height, false)
      finish.resize()
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      stageBefore?.resize(camera.aspect)
    },
    dispose() {
      for (const part of parts) part.dispose()
      finish.dispose()
      renderer.dispose()
    },
  }
}

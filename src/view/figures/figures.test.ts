import { expect, spyOn, test } from 'bun:test'
import * as THREE from 'three/webgpu'
import { createSimulation } from '../../simulation/simulation.ts'
import { openFigures } from './figures.ts'
import { isBehindWall } from './hidden.ts'
import { mannequinRig } from './mannequin.ts'
import { FLOATS_PER_SPLAT, type CharacterPack, type Rig, type SplatCloud } from './pack.ts'
import { createSplatFigure, shareAt } from './splat-figure.ts'

const cloud: SplatCloud = { count: 1000, data: new Float32Array(1000 * FLOATS_PER_SPLAT) }
const packWith = (rig: Rig): CharacterPack => ({
  actors: new Map(['nia', 'aaron'].map(id => [id, { id, resource: id, rig: id === 'nia' ? rig : mannequinRig }])),
  load: async () => cloud,
})
const settle = () => new Promise(resolve => { setTimeout(resolve, 5) })
const look = { yaw: 0, pitch: 0, lessMotion: false }

const hasMannequin = (actor: THREE.Object3D) => actor.children.some(child => child instanceof THREE.Group && child.name !== 'held weapon')

test('an intern whose finished figure cannot be built keeps their mannequin', async () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  const broken = { ...mannequinRig, joints: mannequinRig.joints.filter(({ name }) => name !== 'ball_l') }
  const figures = await openFigures(async () => packWith(broken))
  await settle()
  const [nia, , aaron] = figures.group.children
  expect(hasMannequin(nia!)).toBe(true)
  expect(hasMannequin(aaron!)).toBe(false)
  figures.update(createSimulation(1, 'normal').state, 1 / 60, look)
  expect(warn).toHaveBeenCalledTimes(1)
  warn.mockRestore()
  figures.dispose()
})

test('closing a figure frees its splats', () => {
  const { object, dispose } = createSplatFigure(mannequinRig, cloud)
  let freed = 0
  ;(object as THREE.Mesh).geometry.addEventListener('dispose', () => freed++)
  dispose()
  expect(freed).toBe(1)
})

test('distance and walls lower the number of splats', () => {
  expect([shareAt(1), shareAt(1000)]).toEqual([1, 0.15])
  let isHidden = false
  const { object } = createSplatFigure(mannequinRig, cloud, () => isHidden)
  const { geometry } = object as THREE.Mesh<THREE.InstancedBufferGeometry>
  const camera = new THREE.PerspectiveCamera()
  const drawnFrom = (metres: number) => {
    camera.position.set(0, 0.9, metres)
    camera.updateMatrixWorld()
    object.onBeforeRender(undefined as never, undefined as never, camera, geometry, undefined as never, undefined as never)
    return geometry.instanceCount
  }
  expect(drawnFrom(1)).toBe(1000)
  expect(drawnFrom(8)).toBeLessThan(350)
  isHidden = true
  expect(drawnFrom(1)).toBe(0)
})

test('walls hide an intern in another room, but not one in the same room or in a doorway', () => {
  const camera = { x: 4, y: 1.6, z: 9 }
  expect(isBehindWall(camera, { x: 24, z: 20 })).toBe(true)
  expect(isBehindWall(camera, { x: 9, z: 9 })).toBe(false)
  expect(isBehindWall({ ...camera, y: 3 }, { x: 24, z: 20 })).toBe(false)
})

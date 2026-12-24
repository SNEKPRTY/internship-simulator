// Draws one intern as lit, skinned splats: camera-facing discs with real depth.
import * as THREE from 'three/webgpu'
import { Fn, attribute, cameraViewMatrix, floor, mat3, modelWorldMatrix, mod, positionGeometry, sRGBTransferEOTF, transformNormalToView, uniform, uniformArray, uv, varying, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { FLOATS_PER_SPLAT, type Rig, type SplatCloud } from './pack.ts'
import { PoseSolver, type PoseInput } from './pose.ts'

export type Figure = {
  readonly object: THREE.Object3D
  readonly pose: PoseSolver
  update(dt: number, input: PoseInput): void
  dispose(): void
}

/** The share of the splats that a figure needs at this many metres. */
export const shareAt = (metres: number) => Math.min(1, Math.max(0.15, 1.6 / metres))

function createGeometry(cloud: SplatCloud) {
  const quad = new THREE.InstancedBufferGeometry()
  quad.instanceCount = cloud.count
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  const buffer = new THREE.InstancedInterleavedBuffer(cloud.data, FLOATS_PER_SPLAT)
  for (const [name, offset] of [['splatPoint', 0], ['splatNormal', 4], ['splatJoints', 8], ['splatWeights', 12]] as const) {
    quad.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, offset))
  }
  // Large enough for a figure lying down in any direction.
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.1)
  return quad
}

/** `isHidden` says whether something solid stands between a camera and this figure. */
export function createSplatFigure(rig: Rig, cloud: SplatCloud, isHidden?: (camera: THREE.Vector3, figure: THREE.Vector3) => boolean): Figure {
  const pose = new PoseSolver(rig)
  const rows = Array.from({ length: rig.joints.length * 3 }, () => new THREE.Vector4())
  const palette = uniformArray(rows, 'vec4')
  const upload = () => rows.forEach((row, i) => row.fromArray(pose.palette, i * 4))
  upload()

  const point = attribute('splatPoint', 'vec4'), normal = attribute('splatNormal', 'vec4')
  const joints = attribute('splatJoints', 'vec4'), weights = attribute('splatWeights', 'vec4')
  const row = (r: number) => {
    const at = (joint: Node<'float'>, weight: Node<'float'>) =>
      vec4(palette.element(joint.mul(3).add(r + 0.5).toInt()) as unknown as Node<'vec4'>).mul(weight)
    return at(joints.x, weights.x).add(at(joints.y, weights.y)).add(at(joints.z, weights.z)).add(at(joints.w, weights.w)).toVar()
  }
  const [r0, r1, r2] = [row(0), row(1), row(2)]
  const rest = vec4(point.xyz, 1), restNormal = normal.xyz

  // Fewer splats have to be larger to cover the same body.
  const spread = uniform(1.3)
  const material = new THREE.MeshLambertNodeMaterial()
  material.positionNode = Fn(() => {
    const skinned = vec3(r0.dot(rest), r1.dot(rest), r2.dot(rest))
    // Turn the quad towards whichever camera is drawing, including shadow cameras.
    const toView = mat3(cameraViewMatrix.mul(modelWorldMatrix))
    const offset = vec3(positionGeometry.xy, 0).mul(point.w).mul(spread)
    return skinned.add(offset.mul(toView))
  })()
  material.normalNode = varying(transformNormalToView(vec3(r0.xyz.dot(restNormal), r1.xyz.dot(restNormal), r2.xyz.dot(restNormal)))).normalize()
  const packed = normal.w
  const srgb: Node<'vec3'> = vec3(floor(packed.div(65536)), mod(floor(packed.div(256)), 256), mod(packed, 256)).div(255)
  material.colorNode = varying(vec3(sRGBTransferEOTF(srgb) as Node<'vec3'>))
  material.maskNode = uv().sub(0.5).length().lessThan(0.5)

  // A shadow camera sees the quads from the side three would normally cull.
  material.shadowSide = THREE.DoubleSide

  const geometry = createGeometry(cloud)
  const object = new THREE.Mesh(geometry, material)
  const [eye, place] = [new THREE.Vector3(), new THREE.Vector3()]
  object.onBeforeRender = (_renderer, _scene, camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld)
    place.setFromMatrixPosition(object.matrixWorld)
    const share = shareAt(eye.distanceTo(place.setY(place.y + 0.9)))
    geometry.instanceCount = isHidden?.(eye, place) ? 0 : Math.ceil(cloud.count * share)
    spread.value = 1.3 / Math.sqrt(share)
  }
  object.castShadow = true
  return {
    object, pose,
    update(dt, input) {
      pose.update(dt, input)
      upload()
    },
    dispose() {
      object.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

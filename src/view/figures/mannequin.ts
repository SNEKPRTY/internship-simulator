// The public stand-in: a jointed office mannequin that moves exactly like the finished interns.
import * as THREE from 'three/webgpu'
import type { Rig } from './pack.ts'
import { PoseSolver } from './pose.ts'
import type { Figure } from './splat-figure.ts'

type Vec3 = [number, number, number]
const sides = (name: string, parent: string, [x, y, z]: Vec3): [string, string, Vec3][] =>
  [[`${name}_l`, parent.replace('*', 'l'), [x, y, z]], [`${name}_r`, parent.replace('*', 'r'), [-x, y, z]]]

const plan: [string, string, Vec3][] = [
  ['root', '', [0, 0, 0]], ['pelvis', 'root', [0, 0.94, 0]],
  ['spine_01', 'pelvis', [0, 1.02, 0]], ['spine_02', 'spine_01', [0, 1.08, 0]], ['spine_03', 'spine_02', [0, 1.14, 0]],
  ['spine_04', 'spine_03', [0, 1.2, 0]], ['spine_05', 'spine_04', [0, 1.28, 0]], ['neck_01', 'spine_05', [0, 1.42, 0]], ['head', 'neck_01', [0, 1.5, 0]],
  ...sides('upperarm', 'spine_05', [0.18, 1.36, 0]), ...sides('lowerarm', 'upperarm_*', [0.27, 1.12, 0]), ...sides('hand', 'lowerarm_*', [0.35, 0.89, 0]),
  ...sides('thigh', 'pelvis', [0.09, 0.9, 0]), ...sides('calf', 'thigh_*', [0.1, 0.5, 0]), ...sides('foot', 'calf_*', [0.11, 0.1, -0.03]),
  ...sides('ball', 'foot_*', [0.11, 0.04, 0.1]),
]
export const mannequinRig: Rig = {
  height: 1.72,
  joints: plan.map(([name, parent, position]) => ({ name, position, parent: plan.findIndex(([other]) => other === parent) })),
}

type Colours = { skin: number; hair: number; jacket: number; trousers: number; shoes: number; accent: number }
export type HairStyle = 'bun' | 'ponytail' | 'bob' | 'short' | 'cropped'
export type Outfit = Colours & { style: HairStyle }
const faceColours = { white: 0xf2ede4, dark: 0x1c1718, lips: 0x8a4038 }
type Part = keyof Colours | keyof typeof faceColours

const limbs: [from: string, to: string, radius: number, part: Part][] = [
  ['pelvis', 'spine_03', 0.13, 'jacket'], ['spine_03', 'spine_05', 0.15, 'jacket'], ['neck_01', 'head', 0.05, 'skin'],
  ...(['l', 'r'] as const).flatMap(side => [
    ['spine_05', `upperarm_${side}`, 0.075, 'jacket'], [`upperarm_${side}`, `lowerarm_${side}`, 0.055, 'jacket'], [`lowerarm_${side}`, `hand_${side}`, 0.045, 'jacket'],
    [`thigh_${side}`, `calf_${side}`, 0.08, 'trousers'], [`calf_${side}`, `foot_${side}`, 0.06, 'trousers'], [`foot_${side}`, `ball_${side}`, 0.05, 'shoes'],
  ] as [string, string, number, Part][]),
]

export function createMannequin(outfit: Outfit): Figure {
  const pose = new PoseSolver(mannequinRig)
  const { style, ...worn } = outfit
  const colours: Record<Part, number> = { ...worn, ...faceColours }
  const object = new THREE.Group()
  const geometries: THREE.BufferGeometry[] = []
  const materials = new Map<Part, THREE.MeshLambertMaterial>()
  const rest = (name: string) => new THREE.Vector3(...mannequinRig.joints[pose.joint(name)]!.position)
  const joints = new Map<string, THREE.Group>()

  function add(joint: string, geometry: THREE.BufferGeometry, part: Part) {
    let holder = joints.get(joint)
    if (!holder) {
      holder = new THREE.Group()
      holder.matrixAutoUpdate = false
      joints.set(joint, holder)
      object.add(holder)
    }
    let material = materials.get(part)
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color: colours[part] })
      materials.set(part, material)
    }
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    geometries.push(geometry)
    holder.add(mesh)
    return mesh
  }
  for (const [from, to, radius, part] of limbs) {
    const [a, b] = [rest(from), rest(to)]
    const mesh = add(from, new THREE.CapsuleGeometry(radius, a.distanceTo(b), 4, 12), part)
    mesh.position.lerpVectors(a, b, 0.5)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize())
  }
  /** A ball on the head or chest, squashed to size. */
  const ball = (joint: string, part: Part, at: Vec3, size: Vec3) => {
    const mesh = add(joint, new THREE.SphereGeometry(1, 16, 12), part)
    mesh.position.set(...at)
    mesh.scale.set(...size)
  }
  ball('head', 'skin', [0, 1.6, 0.01], [0.1, 0.12, 0.108])
  ball('head', 'skin', [0, 1.585, 0.118], [0.014, 0.02, 0.016])
  ball('head', 'lips', [0, 1.543, 0.099], [0.026, 0.007, 0.012])
  for (const x of [-0.038, 0.038]) {
    ball('head', 'white', [x, 1.612, 0.1], [0.019, 0.012, 0.012])
    ball('head', 'dark', [x, 1.612, 0.109], [0.009, 0.01, 0.006])
    ball('head', 'hair', [x, 1.637, 0.105], [0.023, 0.005, 0.01])
  }
  const cap = add('head', new THREE.SphereGeometry(0.118, 18, 14, 0, Math.PI * 2, 0, 1.75), 'hair')
  cap.position.set(0, 1.62, -0.006)
  cap.rotation.x = -0.65
  if (style === 'bun') ball('head', 'hair', [0, 1.76, -0.06], [0.075, 0.065, 0.075])
  if (style === 'ponytail') {
    ball('head', 'hair', [0, 1.57, -0.13], [0.045, 0.045, 0.045])
    ball('head', 'hair', [0, 1.45, -0.16], [0.05, 0.12, 0.045])
  }
  if (style === 'bob') {
    ball('head', 'hair', [0, 1.57, -0.05], [0.13, 0.11, 0.09])
    for (const x of [-0.105, 0.105]) ball('head', 'hair', [x, 1.57, 0.015], [0.03, 0.09, 0.06])
  }
  if (style === 'short') ball('head', 'hair', [0.02, 1.715, 0.07], [0.07, 0.03, 0.05])
  ball('pelvis', 'trousers', [0, 0.92, 0], [0.155, 0.12, 0.137])
  // A shirt front, so front and back never look the same.
  ball('spine_05', 'accent', [0, 1.33, 0.125], [0.045, 0.1, 0.035])
  for (const side of ['l', 'r']) add(`hand_${side}`, new THREE.SphereGeometry(0.05, 12, 10), 'skin').position.copy(rest(`hand_${side}`)).add(new THREE.Vector3(0, -0.04, 0))

  const holders = [...joints].map(([name, holder]) => ({ holder, offset: pose.joint(name) * 12 }))
  function place() {
    const m = pose.palette
    for (const { holder, offset: o } of holders) {
      holder.matrix.set(m[o]!, m[o + 1]!, m[o + 2]!, m[o + 3]!, m[o + 4]!, m[o + 5]!, m[o + 6]!, m[o + 7]!, m[o + 8]!, m[o + 9]!, m[o + 10]!, m[o + 11]!, 0, 0, 0, 1)
      holder.matrixWorldNeedsUpdate = true
    }
  }
  place()
  return {
    object, pose,
    update(seconds, input) {
      pose.update(seconds, input)
      place()
    },
    dispose() {
      object.removeFromParent()
      for (const each of [...geometries, ...materials.values()]) each.dispose()
    },
  }
}

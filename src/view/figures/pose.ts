// Procedural animation. No imported clips: every pose is a function of the
// motion state, the distance walked and the time spent in that state.
import type { Rig } from './pack.ts'

export type Motion =
  | 'idle' | 'walk' | 'quiet' | 'sprint' | 'aim' | 'use'
  | 'light' | 'heavy' | 'evade' | 'vault' | 'hurt' | 'knockedOut' | 'surrender'

export type PoseInput = {
  motion: Motion
  /** Metres per second over the ground. */
  speed: number
  /** Severe injury: a limp and a hand held to the ribs. */
  injured: boolean
  /** Seconds a one-shot action takes. It has a natural length when this is missing. */
  length?: number
  /** Differs between two actions in a row, so the second one starts again. */
  action?: number
  /** Joints that a scene holds, written over everything else. */
  pose?: Pose
}

type Vec3 = [number, number, number]
/** Joint rotations in radians, applied X then Y then Z in the parent's frame. */
export type Pose = Record<string, Vec3>

const STRIDE = { quiet: 0.95, walk: 1.35, sprint: 2.5 }
const LENGTH: Partial<Record<Motion, number>> = { light: 0.38, heavy: 0.75, evade: 0.45, vault: 0.6, hurt: 0.4 }
const { sin, cos, PI, min, max, exp } = Math
const clamp01 = (x: number) => max(0, min(1, x))
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
/** Rises to 1 at `peak` and returns to 0 at 1. */
const beat = (t: number, peak: number) => t < peak ? ease(t / peak) : 1 - ease((t - peak) / (1 - peak))

function standing(time: number): Pose {
  const breath = sin(time * 1.7)
  return {
    spine_03: [0.012 * breath, 0, 0], head: [-0.01 * breath, 0.05 * sin(time * 0.43), 0],
    upperarm_l: [0.04, 0, -0.1 + 0.01 * breath], upperarm_r: [0.04, 0, 0.1 - 0.01 * breath],
    lowerarm_l: [-0.22, 0, 0], lowerarm_r: [-0.22, 0, 0],
  }
}

function gait(phase: number, kind: keyof typeof STRIDE): Pose {
  const a = phase * 2 * PI
  const k = { quiet: { leg: 0.42, knee: 0.55, crouch: 0.42, arm: 0.12, elbow: 0.75, lean: 0.34 },
    walk: { leg: 0.42, knee: 0.75, crouch: 0.05, arm: 0.36, elbow: 0.3, lean: 0.04 },
    sprint: { leg: 0.85, knee: 1.35, crouch: 0.22, arm: 0.85, elbow: 1.45, lean: 0.26 } }[kind]
  const leg = (offset: number) => {
    const s = sin(a + offset), swing = max(0, cos(a + offset))
    const thigh = -k.leg * s - k.crouch, calf = k.crouch * 1.9 + k.knee * swing * swing + 0.06
    return { thigh, calf, foot: -(thigh + calf) * 0.8 + 0.3 * max(0, -s) }
  }
  const l = leg(0), r = leg(PI), s = sin(a)
  return {
    pelvis: [0, -0.09 * s, 0.03 * cos(a)],
    spine_01: [k.lean * 0.5, 0.05 * s, 0], spine_04: [k.lean * 0.5, 0.12 * s, 0], head: [-k.lean * 0.8, -0.07 * s, 0],
    thigh_l: [l.thigh, 0, 0], calf_l: [l.calf, 0, 0], foot_l: [l.foot, 0, 0],
    thigh_r: [r.thigh, 0, 0], calf_r: [r.calf, 0, 0], foot_r: [r.foot, 0, 0],
    upperarm_l: [k.arm * s, 0, -0.12], upperarm_r: [-k.arm * s, 0, 0.12],
    lowerarm_l: [-k.elbow - 0.2 * k.arm * s, 0, 0], lowerarm_r: [-k.elbow + 0.2 * k.arm * s, 0, 0],
  }
}

function action(motion: Motion, t: number, time: number): Pose {
  switch (motion) {
    case 'aim': return { spine_04: [0.04, 0.12, 0], upperarm_r: [-1.42, -0.12, 0.1], lowerarm_r: [-0.08, 0, 0],
      upperarm_l: [-1.2, -0.5, -0.05], lowerarm_l: [-0.55, 0, 0], thigh_l: [-0.22, 0, 0], calf_l: [0.3, 0, 0], thigh_r: [0.12, 0, 0] }
    case 'use': return { spine_03: [0.24, 0, 0], head: [0.2, 0, 0], upperarm_r: [-0.85 + 0.06 * sin(time * 7), -0.15, 0.1],
      lowerarm_r: [-0.75, 0, 0], upperarm_l: [-0.7, 0.15, -0.1], lowerarm_l: [-0.95 + 0.06 * sin(time * 7), 0, 0] }
    case 'light': { const h = beat(t, 0.4); return { spine_04: [0.1 * h, 0.5 * h - 0.12, 0], upperarm_r: [-1.45 * h - 0.2, -0.25 * h, 0.1],
      lowerarm_r: [-1.6 + 1.45 * h, 0, 0], upperarm_l: [-0.5, 0, -0.1], lowerarm_l: [-1.7, 0, 0], thigh_l: [-0.35 * h, 0, 0], calf_l: [0.35 * h, 0, 0], thigh_r: [0.25 * h, 0, 0] } }
    case 'heavy': { const up = beat(clamp01(t / 0.62), 0.75), hit = beat(clamp01((t - 0.4) / 0.6), 0.35)
      return { spine_04: [-0.22 * up + 0.5 * hit, -0.5 * up + 0.55 * hit, 0], upperarm_r: [-2.6 * up - 1.0 * hit, 0, 0.15], lowerarm_r: [-1.2 * up - 0.15, 0, 0],
        upperarm_l: [-0.6, 0, -0.2], lowerarm_l: [-1.4, 0, 0], thigh_l: [-0.5 * hit, 0, 0], calf_l: [0.6 * hit, 0, 0], thigh_r: [0.35 * hit, 0, 0] } }
    case 'evade': { const h = beat(t, 0.35); return { spine_01: [0.45 * h, 0, 0.28 * h], thigh_l: [-0.95 * h, 0, 0], calf_l: [1.35 * h, 0, 0], foot_l: [-0.4 * h, 0, 0],
      thigh_r: [-0.35 * h, 0, 0.25 * h], calf_r: [0.8 * h, 0, 0], foot_r: [-0.35 * h, 0, 0], upperarm_l: [-0.9 * h, 0, -0.1], lowerarm_l: [-1.6 * h, 0, 0], upperarm_r: [-0.7 * h, 0, 0.1], lowerarm_r: [-1.6 * h, 0, 0] } }
    // One hand down on the obstacle, both knees up and through.
    case 'vault': { const h = beat(t, 0.45); return { spine_01: [0.55 * h, 0, 0.2 * h], head: [-0.3 * h, 0, 0], upperarm_l: [-0.95 * h, 0, -0.35 * h], lowerarm_l: [-0.15, 0, 0],
      upperarm_r: [0.5 * h, 0, 0.6 * h], lowerarm_r: [-0.9 * h, 0, 0], thigh_l: [-1.5 * h, 0, 0], calf_l: [1.6 * h, 0, 0], thigh_r: [-1.25 * h, 0, 0.35 * h], calf_r: [1.7 * h, 0, 0] } }
    case 'hurt': { const h = beat(t, 0.2); return { spine_03: [-0.3 * h, 0.25 * h, 0], head: [0.3 * h, 0.2 * h, 0], upperarm_l: [-0.6 * h, 0, -0.1], lowerarm_l: [-1.2 * h, 0, 0], upperarm_r: [0.3 * h, 0, 0.25 * h] } }
    case 'surrender': return { spine_03: [0.05, 0, 0], upperarm_l: [-0.25, 0, 1.25], lowerarm_l: [-0.2, 0, 1.45], upperarm_r: [-0.25, 0, -1.25], lowerarm_r: [-0.2, 0, -1.45] }
    // Lying on the back with one knee raised, so it never reads as standing.
    case 'knockedOut': return { pelvis: [-PI / 2, 0, 0], head: [0.05, 0.6, 0], upperarm_l: [-0.05, 0, 0.75], lowerarm_l: [-0.12, 0, 0.5],
      upperarm_r: [-0.05, 0, -0.35], lowerarm_r: [-0.12, 0, 0], thigh_r: [-0.75, 0, -0.1], calf_r: [1.35, 0, 0], foot_r: [-0.1, 0, 0], thigh_l: [0, 0, 0.12] }
    default: return {}
  }
}

/** Quaternion for X, then Y, then Z rotations about fixed axes. */
function quaternion([x, y, z]: Vec3): [number, number, number, number] {
  const cx = cos(x / 2), sx = sin(x / 2), cy = cos(y / 2), sy = sin(y / 2), cz = cos(z / 2), sz = sin(z / 2)
  return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz]
}

export class PoseSolver {
  /** Three vec4 rows per joint, mapping the rest cloud to the posed figure. */
  readonly palette: Float32Array
  /** Posed joint positions in figure space, for attaching props and effects. */
  readonly positions: Float32Array
  private readonly rig: Rig
  private readonly rotation: Float32Array
  private readonly angles: Float32Array
  private readonly target: Float32Array
  private readonly index: Map<string, number>
  private readonly floor: { joint: number, radius: number }[]
  private motion: Motion = 'idle'
  private action: number | undefined
  private elapsed = 0
  private time = 0
  private phase = 0

  constructor(rig: Rig) {
    this.rig = rig
    const n = rig.joints.length
    this.palette = new Float32Array(n * 12)
    this.positions = new Float32Array(n * 3)
    this.rotation = new Float32Array(n * 9)
    this.angles = new Float32Array(n * 3)
    this.target = new Float32Array(n * 3)
    this.index = new Map(rig.joints.map((j, i) => [j.name, i]))
    const contact = (name: string, radius?: number) => {
      const joint = this.joint(name)
      return { joint, radius: radius ?? rig.joints[joint]!.position[1] }
    }
    this.floor = [contact('ball_l'), contact('ball_r'), contact('foot_l'), contact('foot_r'),
      contact('pelvis', 0.13), contact('spine_05', 0.13), contact('head', 0.1), contact('hand_l', 0.04), contact('hand_r', 0.04)]
    this.update(0, { motion: 'idle', speed: 0, injured: false })
  }

  joint(name: string): number {
    const i = this.index.get(name)
    if (i === undefined) throw new Error(`The rig has no ${name} joint`)
    return i
  }

  update(dt: number, input: PoseInput): void {
    if (input.motion !== this.motion || input.action !== this.action) {
      this.motion = input.motion
      this.action = input.action
      this.elapsed = 0
    }
    this.time += dt
    this.elapsed += dt
    const moving = input.speed > 0.05
    const kind = input.motion === 'quiet' || input.motion === 'sprint' ? input.motion : 'walk'
    if (moving) this.phase = (this.phase + input.speed * dt / STRIDE[kind]) % 1

    this.target.fill(0)
    this.write(standing(this.time))
    const upright = input.motion !== 'knockedOut'
    if (upright && (moving || input.motion === 'quiet')) {
      const pose = gait(moving ? this.phase : 0.25, kind)
      // Slow travel shortens the step rather than moonwalking.
      this.write(pose, moving ? min(1, 0.45 + input.speed / (STRIDE[kind] * 1.6)) : 0.75)
    }
    const length = LENGTH[input.motion] && (input.length ?? LENGTH[input.motion])
    if (!length || this.elapsed < length) this.write(action(input.motion, length ? this.elapsed / length : 1, this.time))
    if (input.injured && upright) this.limp()
    if (input.pose) this.write(input.pose)

    const rate = input.motion === 'light' || input.motion === 'heavy' || input.motion === 'evade' || input.motion === 'hurt' ? 30 : input.motion === 'knockedOut' ? 7 : 13
    const blend = dt > 0 ? 1 - exp(-rate * dt) : 1
    for (let i = 0; i < this.angles.length; i++) this.angles[i]! += (this.target[i]! - this.angles[i]!) * blend
    this.solve()
  }

  private write(pose: Pose, amount = 1): void {
    for (const name in pose) {
      const i = this.index.get(name)
      if (i === undefined) continue
      for (let k = 0; k < 3; k++) {
        const o = i * 3 + k
        this.target[o]! += (pose[name]![k]! - this.target[o]!) * amount
      }
    }
  }

  private limp(): void {
    const add = (name: string, x: number, y: number, z: number) => {
      const o = this.joint(name) * 3
      this.target[o]! += x
      this.target[o + 1]! += y
      this.target[o + 2]! += z
    }
    const dip = 0.5 + 0.5 * sin(this.phase * 2 * PI)
    add('spine_02', 0.26, 0, 0.1 + 0.08 * dip)
    add('head', -0.12, 0, -0.08)
    add('calf_r', 0.22, 0, 0)
    add('thigh_r', -0.14, 0, 0)
    this.write({ upperarm_l: [-0.35, 0, -0.22], lowerarm_l: [-1.35, -0.95, 0] })
  }

  private solve(): void {
    const { joints } = this.rig, R = this.rotation, P = this.positions, M = this.palette
    for (let i = 0; i < joints.length; i++) {
      const { parent, position: rest } = joints[i]!
      const [x, y, z, w] = quaternion([this.angles[i * 3]!, this.angles[i * 3 + 1]!, this.angles[i * 3 + 2]!])
      const L = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
        2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
      if (parent < 0) {
        R.set(L, i * 9)
        P.set(rest, i * 3)
        continue
      }
      const q = parent * 9, from = joints[parent]!.position
      const [dx, dy, dz] = [rest[0] - from[0], rest[1] - from[1], rest[2] - from[2]]
      for (let r = 0; r < 3; r++) {
        P[i * 3 + r] = P[parent * 3 + r]! + R[q + r * 3]! * dx + R[q + r * 3 + 1]! * dy + R[q + r * 3 + 2]! * dz
        for (let c = 0; c < 3; c++) R[i * 9 + r * 3 + c] = R[q + r * 3]! * L[c]! + R[q + r * 3 + 1]! * L[3 + c]! + R[q + r * 3 + 2]! * L[6 + c]!
      }
    }
    // Rest the lowest contact on the floor, so crouches and falls stay grounded.
    let lowest = Infinity
    for (const { joint, radius } of this.floor) lowest = min(lowest, P[joint * 3 + 1]! - radius)
    for (let i = 0; i < joints.length; i++) {
      P[i * 3 + 1]! -= lowest
      const rest = joints[i]!.position
      for (let r = 0; r < 3; r++) {
        const a = R[i * 9 + r * 3]!, b = R[i * 9 + r * 3 + 1]!, c = R[i * 9 + r * 3 + 2]!, o = i * 12 + r * 4
        M[o] = a; M[o + 1] = b; M[o + 2] = c
        M[o + 3] = P[i * 3 + r]! - (a * rest[0] + b * rest[1] + c * rest[2])
      }
    }
  }
}

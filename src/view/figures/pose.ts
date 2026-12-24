// Procedural animation. No imported clips: every pose is a function of the
// motion state, the distance walked and the time spent in that state.
import type { Rig } from './pack.ts'

export type Motion =
  | 'idle' | 'walk' | 'quiet' | 'sprint' | 'aim' | 'use'
  | 'light' | 'heavy' | 'evade' | 'vault' | 'hurt' | 'shoved' | 'knockedOut' | 'incapacitated' | 'dead' | 'surrender'
  | 'restrain' | 'finish'

export type PoseInput = {
  motion: Motion
  /** Metres per second over the ground. */
  speed: number
  /** Severe injury: a limp and a hand held to the ribs. */
  injured: boolean
  /** Seconds a one-shot action takes. It has a natural length when this is missing. */
  length?: number
  /** Seconds from the start of an attack until its blow lands. */
  landsAfter?: number
  /** Differs between two actions in a row, so the second one starts again. */
  action?: number
  /** Joints that a scene sets itself, over whatever the motion does. */
  pose?: Pose
}

type Vec3 = [number, number, number]
/** Joint rotations in radians, applied X then Y then Z in the parent's frame. */
export type Pose = Record<string, Vec3>

type GaitKind = 'quiet' | 'walk' | 'sprint'
/**
 * `stride` is the ground one full cycle covers at `speed`. Each foot stays planted for the `planted` share of a cycle.
 * `crouch` and `lift` are metres, and the rest are radians.
 */
const GAITS = {
  quiet: { speed: 1.7, stride: 0.95, planted: 0.6, crouch: 0.17, lift: 0.08, toe: 0.2, arm: 0.12, elbow: 0.75, lean: 0.34 },
  walk: { speed: 3, stride: 1.35, planted: 0.48, crouch: 0.06, lift: 0.13, toe: 0.55, arm: 0.36, elbow: 0.3, lean: 0.06 },
  sprint: { speed: 5.4, stride: 2.5, planted: 0.32, crouch: 0.1, lift: 0.3, toe: 0.8, arm: 0.85, elbow: 1.45, lean: 0.26 },
}
/** Slower travel takes shorter steps as well as fewer. */
const strideAt = (kind: GaitKind, speed: number) =>
  GAITS[kind].stride * max(0.45, min(1.1, 0.45 + 0.55 * speed / GAITS[kind].speed))
const LENGTH: Partial<Record<Motion, number>> = { light: 0.6, heavy: 1.15, evade: 0.4, vault: 0.6, hurt: 0.45, shoved: 0.45, finish: 2 }
/** The share of an attack that is wind-up, when the rules do not say. */
const LANDS: Partial<Record<Motion, number>> = { light: 0.33, heavy: 0.48 }
const { sin, cos, acos, atan2, sqrt, PI, min, max, exp } = Math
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

type Leg = { thigh: [y: number, z: number]; calf: [y: number, z: number] }
/** How far a bone hangs from straight down, in the direction that a positive X rotation turns it. */
const swingOf = (y: number, z: number) => atan2(-z, -y)

/** Bends a leg so its ankle reaches a point below and in front of the hip. */
function reach({ thigh, calf }: Leg, y: number, z: number, pitch: number) {
  const a = sqrt(thigh[0] ** 2 + thigh[1] ** 2), b = sqrt(calf[0] ** 2 + calf[1] ** 2)
  const far = min(sqrt(y * y + z * z), (a + b) * 0.9995), aim = swingOf(y, z)
  const upper = aim - acos((a * a + far * far - b * b) / (2 * a * far)) - swingOf(...thigh)
  const lower = aim + acos((b * b + far * far - a * a) / (2 * b * far)) - swingOf(...calf)
  return { thigh: upper, calf: lower - upper, foot: pitch - lower }
}

function gait(phase: number, kind: GaitKind, legs: { l: Leg, r: Leg }, stride: number): Pose {
  const k = GAITS[kind], half = stride * k.planted / 2
  const step = (leg: Leg, at: number) => {
    const down = leg.thigh[0] + leg.calf[0] + k.crouch, rest = leg.thigh[1] + leg.calf[1]
    // A planted foot moves back exactly as fast as the body moves forward.
    if (at < k.planted) return reach(leg, down, rest + half - at * stride, 0)
    const t = (at - k.planted) / (1 - k.planted), slope = -stride * (1 - k.planted)
    // It leaves and meets the floor at that same speed.
    const forward = -half * (2 * t ** 3 - 3 * t * t + 1) + slope * (t ** 3 - 2 * t * t + t) + half * (3 * t * t - 2 * t ** 3) + slope * (t ** 3 - t * t)
    return reach(leg, down + k.lift * sin(PI * t), rest + forward, k.toe * sin(PI * t) * (1 - t))
  }
  const l = step(legs.l, phase), r = step(legs.r, (phase + 0.5) % 1), s = cos((phase - k.planted / 2 + 0.25) * 2 * PI)
  return {
    spine_01: [k.lean * 0.5, 0.05 * s, 0], spine_04: [k.lean * 0.5, 0.12 * s, 0], head: [-k.lean * 0.8, -0.07 * s, 0],
    thigh_l: [l.thigh, 0, 0], calf_l: [l.calf, 0, 0], foot_l: [l.foot, 0, 0],
    thigh_r: [r.thigh, 0, 0], calf_r: [r.calf, 0, 0], foot_r: [r.foot, 0, 0],
    upperarm_l: [k.arm * s, 0, -0.12], upperarm_r: [-k.arm * s, 0, 0.12],
    lowerarm_l: [-k.elbow - 0.2 * k.arm * s, 0, 0], lowerarm_r: [-k.elbow + 0.2 * k.arm * s, 0, 0],
  }
}

/** An attack in two parts: how far it is drawn back, and how far it has gone through. The blow lands at `lands`. */
function swing(t: number, lands: number, release: number) {
  const go = ease((t - lands * release) / (lands * (1 - release)))
  return { back: ease(t / (lands * release * 0.7)) * (1 - go), through: go * (1 - ease((t - lands - 0.15) / (0.85 - lands))) }
}

/** A steady stance for aiming on the spot. Walking keeps the steps. */
const aimStance: Pose = { thigh_l: [-0.22, 0, 0], calf_l: [0.3, 0, 0], thigh_r: [0.12, 0, 0] }

function action(motion: Motion, t: number, time: number, lands: number): Pose {
  switch (motion) {
    case 'aim': return { spine_04: [0.04, 0.12, 0], upperarm_r: [-1.42, -0.12, 0.1], lowerarm_r: [-0.08, 0, 0],
      upperarm_l: [-1.2, -0.5, -0.05], lowerarm_l: [-0.55, 0, 0] }
    case 'use': return { spine_03: [0.24, 0, 0], head: [0.2, 0, 0], upperarm_r: [-0.85 + 0.06 * sin(time * 7), -0.15, 0.1],
      lowerarm_r: [-0.75, 0, 0], upperarm_l: [-0.7, 0.15, -0.1], lowerarm_l: [-0.95 + 0.06 * sin(time * 7), 0, 0] }
    // One arm goes up and the other out to the side, so the warning shows past somebody who stands in the way.
    case 'light': { const { back, through } = swing(t, lands, 0.65)
      return { pelvis: [0, -0.2 * back + 0.25 * through, 0], spine_01: [0.05 * back + 0.2 * through, 0, 0], spine_04: [0.12 * through, -0.3 * back + 0.75 * through, 0], head: [-0.15 * through, 0.2 * back - 0.6 * through, 0],
        upperarm_r: [-1.5 * through, 0, -2.4 * back - 0.25 * through], lowerarm_r: [-0.35 * back - 0.25 * through, 0, 0],
        upperarm_l: [-0.7 * (1 - back) + 0.8 * through, 0, 1.45 * back - 0.15 - 0.3 * through], lowerarm_l: [-1.8 + 1.5 * back, 0, 0],
        thigh_l: [-0.2 * back - 0.75 * through, 0, 0], calf_l: [0.3 * back + 0.75 * through, 0, 0], thigh_r: [0.05 * back + 0.5 * through, 0, 0], calf_r: [0.15, 0, 0], foot_r: [0.2 * through, 0, 0] } }
    // Both fists go up over one shoulder with the body turned away and wait there, which is the warning. Level hands in
    // front would look like giving up. Then the whole body comes round and down.
    case 'heavy': { const { back, through } = swing(t, lands, 0.8)
      return { pelvis: [0, -0.35 * back + 0.15 * through, 0], spine_01: [-0.15 * back + 0.4 * through, -0.25 * back + 0.15 * through, 0], spine_04: [-0.15 * back + 0.4 * through, -0.5 * back + 0.2 * through, -0.12 * back], head: [0.2 * back - 0.45 * through, 0.9 * back - 0.35 * through, 0],
        upperarm_r: [-2.75 * back - 0.95 * through, 0, 0.12 - 0.55 * back], lowerarm_r: [-0.55 * back - 0.2 * through, 0, 0], upperarm_l: [-2.45 * back - 0.95 * through, 0, -0.12 - 0.6 * back], lowerarm_l: [-0.7 * back - 0.2 * through, 0, 0],
        thigh_l: [-0.55 * back - 0.95 * through, 0, 0], calf_l: [0.45 * back + 1.15 * through, 0, 0], foot_l: [-0.2 * through, 0, 0],
        thigh_r: [0.3 * back + 0.35 * through, 0, 0], calf_r: [0.25 * back + 0.5 * through, 0, 0], foot_r: [-0.3 * back - 0.3 * through, 0, 0] } }
    // Down on one knee, pressing with both hands.
    case 'restrain': { const push = 0.5 + 0.5 * sin(time * 5)
      return { spine_01: [0.4, 0, 0], spine_04: [0.3 + 0.1 * push, 0, 0], head: [0.1, 0.12 * sin(time * 1.3), 0], thigh_l: [-1.45, 0, 0], calf_l: [1.5, 0, 0], foot_l: [-0.05, 0, 0],
        thigh_r: [0.1, 0, 0], calf_r: [1.5, 0, 0], foot_r: [0.7, 0, 0], upperarm_l: [-1.05 + 0.12 * push, 0, 0.12], lowerarm_l: [-0.25 - 0.2 * push, 0, 0], upperarm_r: [-1.05 + 0.12 * push, 0, -0.12], lowerarm_r: [-0.25 - 0.2 * push, 0, 0] } }
    // Standing over somebody, with one slow, final blow.
    case 'finish': { const up = ease(t / 0.45), down = ease((t - 0.84) / 0.1), high = up * (1 - down)
      return { spine_01: [0.15 - 0.3 * high + 0.55 * down, 0, 0], spine_04: [-0.15 * high + 0.4 * down, 0, 0], head: [0.35 * high, 0, 0],
        upperarm_r: [-2.8 * high - 0.8 * down, 0, 0.15], lowerarm_r: [-0.6 * high - 0.1, 0, 0], upperarm_l: [-2.8 * high - 0.8 * down, 0, -0.15], lowerarm_l: [-0.6 * high - 0.1, 0, 0],
        thigh_l: [-0.4 - 0.9 * down, 0, 0], calf_l: [0.5 + 0.9 * down, 0, 0], foot_l: [-0.1, 0, 0], thigh_r: [0.15 - 0.1 * down, 0, 0], calf_r: [0.2 + 1.1 * down, 0, 0], foot_r: [-0.35 + 0.2 * down, 0, 0] } }
    case 'evade': { const h = beat(t, 0.35); return { spine_01: [0.45 * h, 0, 0.28 * h], thigh_l: [-0.95 * h, 0, 0], calf_l: [1.35 * h, 0, 0], foot_l: [-0.4 * h, 0, 0],
      thigh_r: [-0.35 * h, 0, 0.25 * h], calf_r: [0.8 * h, 0, 0], foot_r: [-0.35 * h, 0, 0], upperarm_l: [-0.9 * h, 0, -0.1], lowerarm_l: [-1.6 * h, 0, 0], upperarm_r: [-0.7 * h, 0, 0.1], lowerarm_r: [-1.6 * h, 0, 0] } }
    // One hand down on the obstacle, both knees up and through.
    case 'vault': { const h = beat(t, 0.45); return { spine_01: [0.55 * h, 0, 0.2 * h], head: [-0.3 * h, 0, 0], upperarm_l: [-0.95 * h, 0, -0.35 * h], lowerarm_l: [-0.15, 0, 0],
      upperarm_r: [0.5 * h, 0, 0.6 * h], lowerarm_r: [-0.9 * h, 0, 0], thigh_l: [-1.5 * h, 0, 0], calf_l: [1.6 * h, 0, 0], thigh_r: [-1.25 * h, 0, 0.35 * h], calf_r: [1.7 * h, 0, 0] } }
    // Knocked back on the heels with the arms thrown open.
    case 'hurt': { const h = beat(t, 0.22)
      return { spine_01: [-0.25 * h, 0, 0], spine_03: [-0.35 * h, 0.35 * h, 0], head: [-0.35 * h, 0.35 * h, 0.15 * h], upperarm_l: [-0.7 * h, 0, 0.9 * h - 0.1], lowerarm_l: [-0.9 * h, 0, 0],
        upperarm_r: [-0.4 * h, 0, 0.1 - 1 * h], lowerarm_r: [-0.9 * h, 0, 0], thigh_l: [-0.55 * h, 0, 0], calf_l: [0.35 * h, 0, 0], thigh_r: [0.3 * h, 0, 0], calf_r: [0.45 * h, 0, 0] } }
    // Struck from behind: thrown forward over the front foot.
    case 'shoved': { const h = beat(t, 0.22)
      return { spine_01: [0.35 * h, 0, 0], spine_04: [0.3 * h, -0.2 * h, 0], head: [-0.5 * h, 0, 0], upperarm_l: [0.5 * h, 0, 0.6 * h - 0.1], lowerarm_l: [-0.7 * h, 0, 0],
        upperarm_r: [0.5 * h, 0, 0.1 - 0.7 * h], lowerarm_r: [-0.7 * h, 0, 0], thigh_l: [-0.8 * h, 0, 0], calf_l: [0.8 * h, 0, 0], thigh_r: [0.35 * h, 0, 0], calf_r: [0.3 * h, 0, 0] } }
    case 'surrender': return { spine_03: [0.05, 0, 0], upperarm_l: [-0.25, 0, 1.25], lowerarm_l: [-0.2, 0, 1.45], upperarm_r: [-0.25, 0, -1.25], lowerarm_r: [-0.2, 0, -1.45] }
    // On the back with one knee up and a heaving chest: this one will get up again.
    case 'knockedOut': { const breath = 0.5 + 0.5 * sin(time * 2.6)
      return { pelvis: [-PI / 2, 0, 0], spine_01: [-0.2 * breath, 0, 0], spine_03: [0.4 * breath, 0, 0], spine_05: [-0.2 * breath, 0, 0],
        head: [0.05, 0.6, 0], upperarm_l: [-0.05, 0, 0.75], lowerarm_l: [-0.12, 0, 0.5], upperarm_r: [-0.3, 0, 0.12], lowerarm_r: [-1.5 - 0.12 * breath, 0.9, 0],
        thigh_r: [-1.05, 0, -0.05], calf_r: [1.95, 0, 0], foot_r: [0.6, 0, 0], thigh_l: [0, 0, 0.12] } }
    // Curled up on one side and still: alive, but out of the round.
    case 'incapacitated': return { pelvis: [0, 0, PI / 2], spine_01: [0.3, 0, 0], spine_03: [0.35, 0, 0], neck_01: [0.3, 0, 0], head: [0.3, 0, 0],
      thigh_l: [-1.5, 0, 0], calf_l: [1.7, 0, 0], thigh_r: [-1.25, 0, 0], calf_r: [1.5, 0, 0],
      upperarm_l: [-0.9, 0, 0], lowerarm_l: [-1.7, 0, 0], upperarm_r: [-0.7, 0, 0], lowerarm_r: [-1.8, 0, 0] }
    // Flat on the face with the limbs thrown out, and nothing moves.
    case 'dead': return { pelvis: [PI / 2, 0, 0], head: [0, 0.9, 0], foot_l: [0.9, 0, 0], foot_r: [0.9, 0, 0], thigh_l: [0, 0, 0.3], thigh_r: [0, 0, -0.2],
      upperarm_l: [0, 0, 2.3], lowerarm_l: [0, 0, 0.5], upperarm_r: [0, 0, -1.1], lowerarm_r: [0, 0, -0.9], calf_r: [0.12, 0, 0] }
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
  /** What is left of the change from the pose before this one. It fades, so a steady motion has no lag. */
  private readonly carried: Float32Array
  private readonly index: Map<string, number>
  private readonly floor: { joint: number, radius: number }[]
  private motion: Motion = 'idle'
  private action: number | undefined
  private shape = ''
  private scene: Pose | undefined
  private readonly legs: { l: Leg, r: Leg }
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
    this.carried = new Float32Array(n * 3)
    this.index = new Map(rig.joints.map((j, i) => [j.name, i]))
    const contact = (name: string, radius?: number) => {
      const joint = this.joint(name)
      return { joint, radius: radius ?? rig.joints[joint]!.position[1] }
    }
    const bone = (from: string, to: string): [number, number] => {
      const [a, b] = [rig.joints[this.joint(from)]!.position, rig.joints[this.joint(to)]!.position]
      return [b[1] - a[1], b[2] - a[2]]
    }
    const leg = (side: 'l' | 'r'): Leg => ({ thigh: bone(`thigh_${side}`, `calf_${side}`), calf: bone(`calf_${side}`, `foot_${side}`) })
    this.legs = { l: leg('l'), r: leg('r') }
    this.floor = [contact('ball_l'), contact('ball_r'), contact('foot_l'), contact('foot_r'),
      contact('pelvis', 0.13), contact('spine_05', 0.13), contact('head', 0.1), contact('hand_l', 0.04), contact('hand_r', 0.04),
      contact('upperarm_l', 0.07), contact('upperarm_r', 0.07), contact('calf_l', 0.06), contact('calf_r', 0.06)]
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
    const { motion, speed, injured } = input
    const isDown = motion === 'knockedOut' || motion === 'incapacitated' || motion === 'dead'
    const moving = speed > 0.05 && !isDown
    const kind = motion === 'quiet' || motion === 'sprint' ? motion : 'walk'
    const stride = strideAt(kind, speed)
    if (moving) this.phase = (this.phase + speed * dt / stride) % 1

    this.target.fill(0)
    if (motion !== 'dead' && motion !== 'incapacitated') this.write(standing(this.time))
    if (moving) this.write(gait(this.phase, kind, this.legs, stride))
    // Waiting quietly is a crouch with one foot ahead.
    else if (motion === 'quiet') this.write(gait(0.05, kind, this.legs, 0.4))
    const length = LENGTH[motion] && (input.length ?? LENGTH[motion])
    const acting = !length || this.elapsed < length
    const lands = length && input.landsAfter ? min(0.8, max(0.1, input.landsAfter / length)) : LANDS[motion] ?? 0.4
    if (acting) this.write(action(motion, length ? this.elapsed / length : 1, this.time, lands))
    if (motion === 'aim' && !moving) this.write(aimStance)
    if (injured && !isDown) this.limp(moving, motion === 'idle' || motion in GAITS || !acting)
    if (input.pose) this.write(input.pose)

    const shape = `${motion} ${input.action} ${moving} ${acting} ${injured}`
    const hasChanged = shape !== this.shape || input.pose !== this.scene
    this.shape = shape
    this.scene = input.pose
    const rate = LENGTH[motion] ? 30 : isDown ? 7 : 13
    const left = dt > 0 ? exp(-rate * dt) : 0
    for (let i = 0; i < this.angles.length; i++) {
      if (hasChanged) this.carried[i] = this.angles[i]! - this.target[i]!
      this.carried[i]! *= left
      this.angles[i] = this.target[i]! + this.carried[i]!
    }
    this.solve()
  }

  private write(pose: Pose): void {
    for (const name in pose) {
      const i = this.index.get(name)
      if (i !== undefined) this.target.set(pose[name]!, i * 3)
    }
  }

  /** Doubled over with a hand on the ribs. Anybody busy with their hands keeps them, so an attack still warns. */
  private limp(moving: boolean, handsFree: boolean): void {
    const add = (name: string, x: number, y: number, z: number) => {
      const o = this.joint(name) * 3
      this.target[o]! += x
      this.target[o + 1]! += y
      this.target[o + 2]! += z
    }
    if (!handsFree) {
      add('spine_02', 0.14, 0, 0.08)
      return
    }
    const dip = 0.5 + 0.5 * sin(this.phase * 2 * PI), breath = sin(this.time * 3.4)
    add('spine_02', 0.4 + 0.05 * breath, 0, 0.12 + 0.08 * dip)
    add('head', 0.02 - 0.05 * breath, 0, -0.04)
    // The free arm hangs straight down, clear of the hip.
    add('upperarm_r', -0.36, 0, -0.2)
    // The stride already places both feet while moving.
    if (!moving) {
      for (const [side, bend] of [['l', 0.22], ['r', 0.34]] as const) {
        add(`thigh_${side}`, -bend, 0, 0)
        add(`calf_${side}`, bend * 1.9, 0, 0)
        add(`foot_${side}`, -bend * 0.9, 0, 0)
      }
    }
    this.write({ upperarm_l: [0.12, 0, -0.24], lowerarm_l: [-1.6, -0.95, 0] })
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

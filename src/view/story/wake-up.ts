// Nia wakes on the lobby floor. The last shot ends where the game's own camera begins.
import type { GameState } from '../../simulation/types.ts'
import type { Pose } from '../figures/pose.ts'
import type { Look } from '../camera.ts'
import { ease, openFilm, type Beat, type Place } from './film.ts'

/** The PA's recording is over by then. */
export const announcedFor = 10
const riseSeconds = 2.6
/** Aaron crosses the next doorway while she gets up, on his way to where he starts. */
const passing = { after: 1.5, seconds: 3.2, from: { x: 1.9, z: 15 } }

/** Written around Nia's place. Yaw 0 looks along +Z, which is how every round starts. */
function wakeUpBeats({ x, z }: { x: number; z: number }): Beat[] {
  const promise = 'Two of you will receive return offers today. Have a productive shift!'
  const near = (right: number, up: number, ahead: number): Place => [x - right, up, z + ahead]
  return [
    {
      shot: { from: near(0, 0.32, -0.75), at: near(0.1, 6, 0.2), fov: 62 },
      to: { from: near(0, 0.42, -0.7), at: near(0.1, 3.2, 4), fov: 62 },
      speaker: 'PA', line: 'Good morning, interns! Thank you for completing your onboarding.', seconds: 5.1, cue: 'eyes',
    },
    {
      shot: { from: near(-1.7, 3.6, -2.4), at: near(-0.1, 0.1, 0.1), fov: 44, width: 2.1, rise: 0.1 },
      to: { from: near(-1.4, 3, -2), at: near(-0.1, 0.1, 0.1), fov: 44, width: 2.1, rise: 0.1 },
      speaker: 'PA', line: promise, waits: true, cue: 'lying',
    },
    {
      shot: { from: near(-2.3, 1, -1.3), at: near(0, 0.75, 0.1), fov: 48 },
      to: { from: near(0.45, 1.9, -2.9), at: near(0.45, 1.55, 2.1), fov: 62 }, seconds: passing.after + passing.seconds + 0.3, cue: 'rising',
      speaker: 'PA', line: promise,
    },
  ]
}

const lying: Pose = {
  pelvis: [-Math.PI / 2, 0, 0], head: [0.05, 0.5, 0], spine_03: [0, 0, 0],
  upperarm_l: [-0.05, 0, 0.6], lowerarm_l: [-0.12, 0, 0.5], upperarm_r: [-0.05, 0, -0.35], lowerarm_r: [-0.12, 0, 0],
  thigh_l: [0, 0, 0.12], calf_l: [0, 0, 0], thigh_r: [-0.75, 0, -0.1], calf_r: [1.35, 0, 0], foot_l: [0, 0, 0], foot_r: [-0.1, 0, 0],
}
const sitting: Pose = {
  pelvis: [-0.45, 0, 0], head: [0.25, 0, 0], spine_03: [0.4, 0, 0],
  upperarm_l: [0.75, 0, 0.15], lowerarm_l: [-0.1, 0, 0], upperarm_r: [0.75, 0, -0.15], lowerarm_r: [-0.1, 0, 0],
  thigh_l: [-1.2, 0, 0.1], calf_l: [0.6, 0, 0], thigh_r: [-1.75, 0, -0.1], calf_r: [1.9, 0, 0], foot_l: [0, 0, 0], foot_r: [0, 0, 0],
}
const kneeling: Pose = {
  pelvis: [0.4, 0, 0], head: [0, 0, 0], spine_03: [0.35, 0, 0],
  upperarm_l: [-0.5, 0, 0], lowerarm_l: [-0.5, 0, 0], upperarm_r: [-0.9, 0, 0], lowerarm_r: [-0.6, 0, 0],
  thigh_l: [-0.45, 0, 0], calf_l: [1.75, 0, 0], thigh_r: [-1.85, 0, 0], calf_r: [1.55, 0, 0], foot_l: [0.5, 0, 0], foot_r: [-0.1, 0, 0],
}
const upright: Pose = Object.fromEntries(Object.keys(lying).map(joint => [joint, [0, 0, 0]]))
upright.lowerarm_l = [-0.22, 0, 0]
upright.lowerarm_r = [-0.22, 0, 0]
const steps = [lying, sitting, kneeling, upright]

/** Between the floor at 0 and her feet at 1. */
export function risingPose(share: number): Pose {
  const along = Math.min(1, Math.max(0, share)) * (steps.length - 1)
  const index = Math.min(steps.length - 2, Math.floor(along))
  const [from, to] = [steps[index]!, steps[index + 1]!]
  const part = ease(along - index)
  return Object.fromEntries(Object.entries(from).map(([joint, angles]) =>
    [joint, angles.map((angle, axis) => angle + (to[joint]![axis]! - angle) * part) as [number, number, number]]))
}

export function openWakeUp(state: GameState, isStill: boolean) {
  const film = openFilm(wakeUpBeats(state.interns.nia.position), isStill)
  let risenFor = 0
  const { aaron } = state.interns
  const way = { x: aaron.position.x - passing.from.x, z: aaron.position.z - passing.from.z }
  return {
    film,
    /** The lobby as the film shows it. The round itself does not change. */
    get state(): GameState {
      const share = Math.min(1, Math.max(0, (risenFor - passing.after) / passing.seconds))
      const position = { x: passing.from.x + way.x * share, z: passing.from.z + way.z * share }
      const facing = share < 1 ? Math.atan2(way.x, way.z) : aaron.facing
      return { ...state, interns: { ...state.interns, aaron: { ...aaron, position, facing } } }
    },
    /** How to film the lobby now. */
    look(seconds: number): Omit<Look, 'yaw' | 'pitch' | 'lessMotion'> {
      if (film.beat.cue === 'rising') risenFor += seconds
      return { shot: film.shot, poses: { nia: risingPose(risenFor / riseSeconds) } }
    },
  }
}

import type { PerspectiveCamera } from 'three/webgpu'
import { combatRules } from '../combat/rules.ts'
import { barriersFor, sightBlockingHeight } from '../simulation/geometry.ts'
import { segmentTouches, type Bounds } from '../simulation/points.ts'
import type { GameState, InternId, Point } from '../simulation/types.ts'
import type { Pose } from './figures/pose.ts'
import type { Shot } from './story/film.ts'

/** Yaw 0 looks along +Z and a quarter turn looks along +X. A positive pitch looks up. */
export type Look = {
  yaw: number
  pitch: number
  lessMotion: boolean
  /** A cutscene films the live rooms with this instead of following Nia. */
  shot?: Shot
  /** How a cutscene holds each intern, on top of what they are doing. */
  poses?: Partial<Record<InternId, Pose>>
  /** Who holds out the heal in a cutscene. */
  healHeldBy?: InternId
}

const headHeight = 1.9
const followMetres = 2.9
const aimMetres = 1.5
/** Shots leave from here too, so the middle of the picture is where they go. */
const overShoulder = combatRules.pistol.shoulder
/** How fast the camera moves in and out for aiming. */
const aimRate = 9
const steps = 24
/** Space kept around the way back, and the least that keeps the picture out of a wall. */
const comfort = 0.15
const touching = 0.06
const reachable = followMetres + overShoulder + comfort
const lowest = 0.3
/** The openings are 2.6 m high, so a camera below this fits under every one. */
const highest = 2.4
/** Closer than this, the camera climbs and looks down so that Nia stays in the picture. */
const closeUp = 1.4
const chinHeight = 1.5
/** Half the picture's height is 31 degrees, so this keeps her head a little above its lower edge. */
const headroom = 0.45
const restingTilt = 0.07
const inMetresPerSecond = 9
const outRate = 4
const asideRate = 7

const mix = (from: number, to: number, share: number) => from + (to - from) * share

function furthest(most: number, isFree: (metres: number) => boolean): number {
  let reached = 0
  for (let step = 1; step <= steps && isFree(most * step / steps); step++) reached = most * step / steps
  return reached
}

/** `goal` is how far back it would go with nothing in the way. */
type Reach = { aside: number; metres: number; goal: number }

/** A camera that follows Nia from behind and comes closer when a wall is in the way. */
export function openFollowCamera(camera: PerspectiveCamera) {
  let before: Reach | undefined
  return {
    update(state: GameState, look: Look, seconds: number) {
      before = followCamera(camera, state, look, seconds, before)
    },
    /** Start from the right place at once after a cutscene, without drifting out. */
    reset() {
      before = undefined
    },
  }
}

function followCamera(
  camera: PerspectiveCamera, state: GameState, { yaw, pitch, lessMotion }: Look, seconds: number, before?: Reach,
): Reach {
  const { position, isAiming } = state.interns.nia
  const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) }
  const flat = Math.cos(pitch)
  const at = (metres: number, aside: number): Point => ({
    x: position.x - ahead.x * metres * flat - ahead.z * aside,
    z: position.z - ahead.z * metres * flat + ahead.x * aside,
  })
  const heightAt = (metres: number) => Math.min(highest, Math.max(lowest, headHeight - Math.sin(pitch) * metres))
  const { tall, glazed, standing } = barriersFor(state)
  const isNear = ({ minX, maxX, minZ, maxZ }: Bounds) =>
    position.x > minX - reachable && position.x < maxX + reachable && position.z > minZ - reachable && position.z < maxZ + reachable
  const solid = [...tall, ...glazed].filter(isNear)
  const everything = standing.filter(isNear)
  const isClear = (metres: number, aside: number, room: number) => {
    // Furniture only matters once the camera has sunk below its top.
    const boxes = heightAt(metres) > sightBlockingHeight + room ? solid : everything
    return !boxes.some(box => segmentTouches(position, at(metres, aside), box, room))
  }

  const aimedAt = isAiming && !lessMotion ? aimMetres : followMetres
  const goal = before ? mix(before.goal, aimedAt, 1 - Math.exp(-aimRate * seconds)) : aimedAt

  // The shoulder that leaves the longest way back wins, so a door edge moves the camera across before it blocks it.
  const widest = furthest(overShoulder, share => isClear(0, share, comfort))
  let wanted = { aside: 0, metres: 0 }
  for (const aside of [widest, widest * 0.75, widest / 2, widest / 4, 0]) {
    const metres = furthest(goal, share => isClear(share, aside, comfort))
    if (metres > wanted.metres + 0.25) wanted = { aside, metres }
  }

  let { aside, metres } = wanted
  if (before) {
    aside = Math.min(widest, mix(before.aside, wanted.aside, 1 - Math.exp(-asideRate * seconds)))
    const wantedHere = furthest(goal, share => isClear(share, aside, comfort))
    metres = wantedHere < before.metres
      ? Math.max(wantedHere, before.metres - inMetresPerSecond * seconds)
      : mix(before.metres, wantedHere, 1 - Math.exp(-outRate * seconds))
    // Moving in smoothly may graze the comfort space, but never the wall itself.
    if (!isClear(metres, aside, touching)) metres = Math.min(metres, furthest(goal, share => isClear(share, aside, touching)))
  }

  const near = Math.max(0, 1 - metres / closeUp)
  const place = at(metres, aside * (1 - near))
  const height = mix(heightAt(metres), highest, near)
  // The look tilts down further than asked when Nia's head would leave the bottom of the picture.
  const downToHead = Math.atan2(height - chinHeight, Math.max(metres * flat, 0.05))
  const down = Math.max(restingTilt - pitch, downToHead - headroom)
  camera.position.set(place.x, height, place.z)
  camera.lookAt(place.x + ahead.x * Math.cos(down), height - Math.sin(down), place.z + ahead.z * Math.cos(down))
  return { aside, metres, goal }
}

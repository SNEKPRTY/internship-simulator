import type { PerspectiveCamera } from 'three/webgpu'
import { combatRules } from '../combat/rules.ts'
import { barriersFor, sightBlockingHeight } from '../simulation/geometry.ts'
import { segmentTouches } from '../simulation/points.ts'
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

const eyeHeight = 1.55
const followMetres = 2.9
const aimMetres = 1.5
/** Shots leave from here too, so the middle of the picture is where they go. */
const overShoulder = combatRules.pistol.shoulder
/** How fast the camera moves in and out for aiming. */
const aimRate = 9
const steps = 24
const margin = 0.15
/** The shoulder keeps more room than the way back, so a small turn cannot close the way back. */
const shoulderMargin = 0.27
/** How fast the camera drifts out again. It comes in at once, before it can enter a wall. */
const returnRate = 4
const lowest = 0.3

function furthest(most: number, isFree: (metres: number) => boolean): number {
  let reached = 0
  for (let step = 1; step <= steps && isFree(most * step / steps); step++) reached = most * step / steps
  return reached
}

/** `wanted` is how far back it would go with nothing in the way. */
type Reach = { aside: number; metres: number; wanted: number }
const easeOut = (from: number, to: number, seconds: number) =>
  to <= from ? to : from + (to - from) * (1 - Math.exp(-returnRate * seconds))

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
  const at = (metres: number, aside: number): Point => ({
    x: position.x - ahead.x * metres - ahead.z * aside,
    z: position.z - ahead.z * metres + ahead.x * aside,
  })
  const heightAt = (metres: number) => Math.max(lowest, eyeHeight + 0.35 - Math.sin(pitch) * metres)
  const { tall, glazed, standing } = barriersFor(state)
  const isClear = (metres: number, aside: number, room: number) => {
    // Furniture only matters once the camera has sunk below its top.
    const boxes = heightAt(metres) > sightBlockingHeight + room ? [...tall, ...glazed] : standing
    return !boxes.some(box => segmentTouches(position, at(metres * Math.cos(pitch), aside), box, room))
  }
  // Sideways first, then back, so both stay on Nia's side of a wall.
  const freeAside = furthest(overShoulder, share => isClear(0, share, shoulderMargin))
  const aside = before ? easeOut(before.aside, freeAside, seconds) : freeAside
  const goal = isAiming && !lessMotion ? aimMetres : followMetres
  const wanted = before ? goal + (before.wanted - goal) * Math.exp(-aimRate * seconds) : goal
  const freeMetres = furthest(wanted, share => isClear(share, aside, margin))
  const metres = before ? easeOut(before.metres, freeMetres, seconds) : freeMetres
  const place = at(metres * Math.cos(pitch), aside)
  const height = heightAt(metres)
  camera.position.set(place.x, height, place.z)
  camera.lookAt(place.x + ahead.x * 5 * Math.cos(pitch), height - 0.35 + 5 * Math.sin(pitch), place.z + ahead.z * 5 * Math.cos(pitch))
  return { aside, metres, wanted }
}

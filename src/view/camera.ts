import type { PerspectiveCamera } from 'three/webgpu'
import { combatRules } from '../combat/rules.ts'
import { barriersFor, placeInBuilding, sightBlockingHeight, stairwellAt, stepsBetween } from '../simulation/geometry.ts'
import { hasClearView } from '../simulation/perception.ts'
import { dot, length, segmentTouches, subtract, type Bounds } from '../simulation/points.ts'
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
/** Nia's back must not hide somebody who stands this close in front of her, so the camera steps aside. */
const faceToFace = { within: 3.2, aside: 0.95 }
const steps = 48
/** Space kept around the way back, and the least that keeps the picture out of a wall. */
const comfort = 0.15
const touching = 0.06
/** On a stair, the camera stays this far above the floor beside it and below the ceiling. */
const overFloor = 0.5
const underCeiling = 0.25
/** Up to here the camera gives up its comfort, because every centimetre behind her counts. */
const tight = 0.4
const reachable = followMetres + faceToFace.aside + comfort
const lowest = 0.3
/** The openings are 2.6 m high, so a camera below this fits under every one. */
const highest = 2.4
/** Closer than this, the camera climbs and looks down so that Nia stays in the picture. */
const closeUp = 1.4
const browHeight = 1.6
/** The picture widens with a wall behind her, so that it shows her head and also who comes towards her. */
export const playFov = 62
const closeFov = 78
/** Looking further down than this would show the floor and nobody on it. */
const steepest = 0.7
/** How far her head stays inside the lower edge of the picture. */
const headroom = 0.06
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

type Reach = { aside: number; metres: number }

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
  const mostMetres = isAiming && !lessMotion ? aimMetres : followMetres
  const at = (metres: number, aside: number): Point => ({
    x: position.x - ahead.x * metres * flat - ahead.z * aside,
    z: position.z - ahead.z * metres * flat + ahead.x * aside,
  })
  const heightAt = (metres: number) => Math.min(highest, Math.max(lowest, headHeight - Math.sin(pitch) * metres))
  const { tall, glazed, standing } = barriersFor(state)
  const stairwell = stairwellAt(position)
  // Half of a flight is shut off on one floor's map only because its steps are on the next one. The camera sees along them all.
  const isOnSteps = ({ minZ, maxZ, minX, maxX }: Bounds) => stairwell !== undefined
    && minZ >= stairwell.sides.minZ && maxZ <= stairwell.sides.maxZ && minX >= stairwell.sides.minX && maxX <= stairwell.sides.maxX
  const isNear = ({ minX, maxX, minZ, maxZ }: Bounds) =>
    position.x > minX - reachable && position.x < maxX + reachable && position.z > minZ - reachable && position.z < maxZ + reachable
  const solid = [...tall, ...glazed].filter(box => isNear(box) && !isOnSteps(box))
  const everything = standing.filter(box => isNear(box) && !isOnSteps(box))
  const isBeside = ({ x, z }: Point) => {
    if (!stairwell) return false
    const { minX, maxX, minZ, maxZ } = stairwell.sides
    return x > minX && x < maxX && (z < minZ + touching || z > maxZ - touching)
  }
  /** Near the middle of a stair, the camera cannot leave the steps without entering the floor between two storeys. */
  const isInFloor = (metres: number, aside: number) => {
    if (!stairwell || !isBeside(at(metres, aside))) return false
    const height = heightAt(metres)
    return height < stairwell.floor + overFloor || height > stairwell.ceiling - underCeiling
  }
  const isClear = (metres: number, aside: number, room: number) => {
    if (isInFloor(metres, aside)) return false
    // Furniture only matters once the camera has sunk below its top.
    const boxes = heightAt(metres) > sightBlockingHeight + room ? solid : everything
    return !boxes.some(box => segmentTouches(position, at(metres, aside), box, room))
  }

  const isFacingSomebody = Object.values(state.interns).some(({ id, outcome, knockedOutUntil, position: them }) => {
    const gap = subtract(them, position)
    return id !== 'nia' && !outcome && knockedOutUntil === undefined
      && length(gap) < faceToFace.within && dot(gap, ahead) > length(gap) * 0.7
      // The camera must not give away somebody whom Nia cannot see.
      && hasClearView(position, { position: them, isQuiet: true }, state)
  })
  // The shoulder that leaves the longest way back wins, so a door edge moves the camera across before it blocks it.
  const room = furthest(faceToFace.aside, share => isClear(0, share, comfort))
  const widest = Math.min(room, isFacingSomebody && !isAiming ? faceToFace.aside : overShoulder)
  const reachAt = (aside: number) => {
    const metres = furthest(mostMetres, share => isClear(share, aside, comfort))
    return metres >= tight ? metres : Math.max(metres, Math.min(tight, furthest(mostMetres, share => isClear(share, aside, touching))))
  }
  let wanted: Reach = { aside: widest, metres: reachAt(widest) }
  for (const aside of [widest * 0.75, widest / 2, widest / 4, 0]) {
    const metres = reachAt(aside)
    if (metres > wanted.metres + 0.25) wanted = { aside, metres }
  }

  let { aside, metres } = wanted
  if (before) {
    aside = Math.min(room, mix(before.aside, wanted.aside, 1 - Math.exp(-asideRate * seconds)))
    const wantedHere = reachAt(aside)
    metres = wantedHere < before.metres
      ? Math.max(wantedHere, before.metres - inMetresPerSecond * seconds)
      : mix(before.metres, wantedHere, 1 - Math.exp(-outRate * seconds))
    // Moving in smoothly may graze the comfort space, but never the wall itself.
    if (!isClear(metres, aside, touching)) metres = Math.min(metres, furthest(mostMetres, share => isClear(share, aside, touching)))
  }

  const near = Math.max(0, 1 - metres / closeUp)
  // Up close the camera swings in behind Nia, which is a line of its own to keep out of the walls.
  const swung = aside * (1 - near)
  const place = at(isClear(metres, swung, touching) ? metres : furthest(metres, share => isClear(share, swung, touching)), swung)
  // Going down, the steps behind her rise. Going up, following them all the way down would hide what is ahead.
  const climb = stepsBetween(position, place)
  let height = mix(heightAt(metres), highest, near) + Math.max(climb, climb / 2)
  // On its way back to the steps, it stays over the floor or under the ceiling.
  if (stairwell && isBeside(place)) height = Math.min(stairwell.ceiling - underCeiling, Math.max(stairwell.floor + underCeiling, height))
  // The look tilts down further than asked when Nia's head would leave the bottom of the picture.
  const downToHead = Math.atan2(height - browHeight, Math.max(metres * flat, 0.05))
  const fov = mix(playFov, closeFov, near)
  const lowerEdge = fov / 2 * Math.PI / 180
  const down = Math.max(restingTilt - pitch, Math.min(steepest, downToHead - lowerEdge + headroom))
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  // The rules lay the floors side by side, so everything moves with Nia to where she is in the building.
  const nia = placeInBuilding(position)
  const [x, y] = [place.x - position.x + nia.x, nia.y + height]
  camera.position.set(x, y, place.z)
  camera.lookAt(x + ahead.x * Math.cos(down), y - Math.sin(down), place.z + ahead.z * Math.cos(down))
  return { aside, metres }
}

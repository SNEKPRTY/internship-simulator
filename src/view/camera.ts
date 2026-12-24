import type { PerspectiveCamera } from 'three/webgpu'
import { barriersFor, sightBlockingHeight } from '../simulation/geometry.ts'
import { segmentTouches } from '../simulation/points.ts'
import type { GameState, Point } from '../simulation/types.ts'

/** Yaw 0 looks along +Z and a quarter turn looks along +X. A positive pitch looks up. */
export type Look = { yaw: number; pitch: number; lessMotion: boolean }

const eyeHeight = 1.55
const followMetres = 2.9
const overShoulder = 0.45
const steps = 12
const margin = 0.15
const lowest = 0.3

function furthest(most: number, isFree: (metres: number) => boolean): number {
  let reached = 0
  for (let step = 1; step <= steps && isFree(most * step / steps); step++) reached = most * step / steps
  return reached
}

/** Follow Nia from behind and come closer when a wall is in the way. */
export function followCamera(camera: PerspectiveCamera, state: GameState, { yaw, pitch }: Look): void {
  const { position } = state.interns.nia
  const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) }
  const at = (metres: number, aside: number): Point => ({
    x: position.x - ahead.x * metres - ahead.z * aside,
    z: position.z - ahead.z * metres + ahead.x * aside,
  })
  const heightAt = (metres: number) => Math.max(lowest, eyeHeight + 0.35 - Math.sin(pitch) * metres)
  const { tall, standing } = barriersFor(state.open)
  const isClear = (metres: number, aside: number) => {
    // Furniture only matters once the camera has sunk below its top.
    const boxes = heightAt(metres) > sightBlockingHeight + margin ? tall : standing
    return !boxes.some(box => segmentTouches(position, at(metres * Math.cos(pitch), aside), box, margin))
  }
  // Sideways first, then back, so both stay on Nia's side of a wall.
  const aside = furthest(overShoulder, share => isClear(0, share))
  const metres = furthest(followMetres, share => isClear(share, aside))
  const place = at(metres * Math.cos(pitch), aside)
  const height = heightAt(metres)
  camera.position.set(place.x, height, place.z)
  camera.lookAt(place.x + ahead.x * 5 * Math.cos(pitch), height - 0.35 + 5 * Math.sin(pitch), place.z + ahead.z * 5 * Math.cos(pitch))
}

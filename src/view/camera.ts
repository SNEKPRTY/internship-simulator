import type { PerspectiveCamera } from 'three/webgpu'
import { barriersFor } from '../simulation/geometry.ts'
import { segmentTouches } from '../simulation/points.ts'
import type { GameState, Point } from '../simulation/types.ts'

/** Yaw 0 looks along +Z and a quarter turn looks along +X. A positive pitch looks up. */
export type Look = { yaw: number; pitch: number; lessMotion: boolean }

const eyeHeight = 1.55
const followMetres = 2.9
const overShoulder = 0.45
const steps = 12

/** Follow Nia from behind and come closer when a wall is in the way. */
export function followCamera(camera: PerspectiveCamera, state: GameState, { yaw, pitch }: Look): void {
  const { position } = state.interns.nia
  const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) }
  const behind = (metres: number): Point => ({
    x: position.x - ahead.x * metres - ahead.z * overShoulder,
    z: position.z - ahead.z * metres + ahead.x * overShoulder,
  })
  const { tall } = barriersFor(state.open)
  let metres = 0.3
  for (let step = 1; step <= steps; step++) {
    const further = 0.3 + (followMetres - 0.3) * step / steps
    if (tall.some(box => segmentTouches(position, behind(further), box, 0.15))) break
    metres = further
  }
  const place = behind(metres * Math.cos(pitch))
  const height = Math.max(0.3, eyeHeight + 0.35 - Math.sin(pitch) * metres)
  camera.position.set(place.x, height, place.z)
  camera.lookAt(place.x + ahead.x * 5 * Math.cos(pitch), height - 0.35 + 5 * Math.sin(pitch), place.z + ahead.z * 5 * Math.cos(pitch))
}

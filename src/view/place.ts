import type { Object3D } from 'three/webgpu'
import { placeInBuilding } from '../simulation/geometry.ts'
import type { Point } from '../simulation/types.ts'

/** Stand something where a point of the rules really is: on its own floor, or on a step of the stairs. */
export function standAt(object: Object3D, point: Point, lift = 0): void {
  const { x, y, z } = placeInBuilding(point)
  object.position.set(x, y + lift, z)
}

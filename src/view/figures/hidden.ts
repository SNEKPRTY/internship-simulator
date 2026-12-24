import { levels, walls } from '../../simulation/geometry.ts'
import { distance, segmentTouches } from '../../simulation/points.ts'
import type { Point } from '../../simulation/types.ts'

/** Above this, a camera could see over the frame of a door. */
const doorHeight = 2.6
/** Somebody on the floor, or with an arm out, reaches this far from where they stand. */
const reach = 1.2
const samples = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]

/** The floors stand above each other in the building, and beside each other in the rules and their walls. */
const levelAtHeight = (y: number) => levels.findLast(({ floor }) => floor <= y + 0.1)

/**
 * Whether walls hide everything within reach of a figure. Doors do not count, because a shutter takes time to fall.
 * It would rather draw somebody hidden than hide somebody in view.
 */
export function isBehindWall(camera: Point & { y: number }, figure: Point & { y: number }): boolean {
  const level = levelAtHeight(figure.y)
  if (!level || levelAtHeight(camera.y) !== level || camera.y - level.floor > doorHeight) return false
  const metres = distance(camera, figure)
  if (metres < reach * 2) return false
  // The nearest part of them counts, so nobody vanishes while an arm is still in a doorway.
  const near = { x: figure.x + (camera.x - figure.x) / metres * reach, z: figure.z + (camera.z - figure.z) / metres * reach }
  const across = { x: (figure.z - camera.z) / metres * reach, z: (camera.x - figure.x) / metres * reach }
  const eye = { x: camera.x + level.x, z: camera.z }
  return samples.every(share => {
    const point = { x: level.x + near.x + across.x * share, z: near.z + across.z * share }
    return walls.some(wall => segmentTouches(eye, point, wall))
  })
}

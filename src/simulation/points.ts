import type { Point } from './types.ts'

export type Bounds = { minX: number; minZ: number; maxX: number; maxZ: number }

export const add = (from: Point, by: Point): Point => ({ x: from.x + by.x, z: from.z + by.z })
export const subtract = (to: Point, from: Point): Point => ({ x: to.x - from.x, z: to.z - from.z })
export const scale = (point: Point, by: number): Point => ({ x: point.x * by, z: point.z * by })
export const dot = (left: Point, right: Point) => left.x * right.x + left.z * right.z
// Math.hypot may differ between engines. Math.sqrt may not.
export const length = (point: Point) => Math.sqrt(dot(point, point))
export const distance = (from: Point, to: Point) => length(subtract(to, from))
export const midpoint = (from: Point, to: Point): Point => ({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 })

export function direction(from: Point, to: Point): Point {
  const gap = subtract(to, from)
  const metres = length(gap)
  return metres < 1e-6 ? { x: 0, z: 0 } : scale(gap, 1 / metres)
}

export function limitLength(point: Point, most: number): Point {
  const metres = length(point)
  return metres > most ? scale(point, most / metres) : point
}

/** The only trigonometry in the rules. Rounding hides the last-digit differences between browsers. */
export const facingOf = (heading: Point) => Math.round(Math.atan2(heading.x, heading.z) * 1e6) / 1e6

/** Turn a heading part of the way without angles. */
export function turnTowards(heading: Point, wanted: Point, share: number): Point {
  // Straight behind there is no nearer side, and a blend along one line would never turn.
  const aim = dot(heading, wanted) < -0.999 * length(heading) * length(wanted) ? { x: heading.z, z: -heading.x } : wanted
  const blended = add(heading, scale(subtract(aim, heading), share))
  const metres = length(blended)
  return metres < 0.05 ? { x: heading.z, z: -heading.x } : scale(blended, 1 / metres)
}

/** Whether a segment touches a box that has been grown on every side. */
export function segmentTouches(from: Point, to: Point, box: Bounds, grownBy = 0): boolean {
  // Most boxes lie wholly to one side. Sight and routes ask this many thousands of times a second.
  if (Math.max(from.x, to.x) <= box.minX - grownBy || Math.min(from.x, to.x) >= box.maxX + grownBy) return false
  if (Math.max(from.z, to.z) <= box.minZ - grownBy || Math.min(from.z, to.z) >= box.maxZ + grownBy) return false
  let enter = 0
  let leave = 1
  for (const [start, end, low, high] of [
    [from.x, to.x, box.minX - grownBy, box.maxX + grownBy],
    [from.z, to.z, box.minZ - grownBy, box.maxZ + grownBy],
  ] as const) {
    const change = end - start
    if (change === 0) {
      if (start <= low || start >= high) return false
      continue
    }
    const first = (low - start) / change
    const second = (high - start) / change
    enter = Math.max(enter, Math.min(first, second))
    leave = Math.min(leave, Math.max(first, second))
    if (enter >= leave) return false
  }
  return true
}

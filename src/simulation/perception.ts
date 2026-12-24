import { neighbours, type RoomId } from '../office/office.ts'
import { barriersAlong, barriersFor, crossingBetween } from './geometry.ts'
import { distance, dot, segmentTouches, subtract } from './points.ts'
import type { Point } from './types.ts'

export const sightRules = { metres: 13, insideHalfCone: 0.45, noticedBesideYou: 1.6, throughWalls: 1.8 } as const

export type Target = { position: Point; isQuiet: boolean }

/** Tall things always hide a target. Low things and window sills only hide one that keeps quiet. */
export function hasClearView(from: Point, target: Target, open: readonly RoomId[]): boolean {
  const along = barriersAlong(from, target.position, barriersFor(open))
  if (!along) return false
  const { tall, low, glazed, seams } = along
  const isHiddenBy = (box: (typeof tall)[number]) => segmentTouches(from, target.position, box)
  return !tall.some(isHiddenBy) && !seams.some(isHiddenBy) && !(target.isQuiet && [...low, ...glazed].some(isHiddenBy))
}

/** A clear view with no glass in it, so an arm or a clear sound gets through too. */
export const hasOpenWay = (from: Point, to: Point, open: readonly RoomId[]) =>
  hasClearView(from, { position: to, isQuiet: false }, open)
  && !barriersAlong(from, to, barriersFor(open))?.glazed.some(box => segmentTouches(from, to, box))

export function canSee(from: Point, heading: Point, target: Target, open: readonly RoomId[]): boolean {
  const metres = distance(from, target.position)
  if (metres > sightRules.metres) return false
  const isInFront = dot(heading, subtract(target.position, from)) >= metres * sightRules.insideHalfCone
  return (isInFront || metres <= sightRules.noticedBesideYou) && hasClearView(from, target, open)
}

export type Place = { position: Point; room: RoomId }

/** How far a sound seems to travel: straight in one room, by the doors and stairs or dulled by a wall in others. */
export function soundDistance(from: Place, to: Place, open: readonly RoomId[]): number {
  if (from.room === to.room) return distance(from.position, to.position)
  const openRooms = new Set(open)
  let shortest = Infinity
  for (const middle of neighbours(from.room, openRooms)) {
    const first = crossingBetween(from.room, middle)
    if (!first) continue
    const reached = distance(from.position, first.near) + first.metres
    if (middle === to.room) {
      const byWall = distance(from.position, to.position) * sightRules.throughWalls
      shortest = Math.min(shortest, reached + distance(first.far, to.position), byWall)
      continue
    }
    const second = neighbours(middle, openRooms).includes(to.room) ? crossingBetween(middle, to.room) : undefined
    if (!second) continue
    shortest = Math.min(shortest, reached + distance(first.far, second.near) + second.metres + distance(second.far, to.position))
  }
  return shortest
}

export const canHear = (from: Place, to: Place, radius: number, open: readonly RoomId[]) =>
  soundDistance(from, to, open) <= radius

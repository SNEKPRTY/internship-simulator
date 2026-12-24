import { neighbours, type RoomId } from '../office/office.ts'
import { barriersFor, doorBetween, doorCentre } from './geometry.ts'
import { distance, dot, segmentTouches, subtract } from './points.ts'
import type { Point } from './types.ts'

export const sightRules = { metres: 13, insideHalfCone: 0.45, noticedBesideYou: 1.6, throughWalls: 1.8 } as const

export type Target = { position: Point; isQuiet: boolean }

/** Tall things always hide a target. Low things and window sills only hide one that keeps quiet. */
export function hasClearView(from: Point, target: Target, open: readonly RoomId[]): boolean {
  const { tall, low, glazed } = barriersFor(open)
  const isHiddenBy = (box: (typeof tall)[number]) => segmentTouches(from, target.position, box)
  return !tall.some(isHiddenBy) && !(target.isQuiet && [...low, ...glazed].some(isHiddenBy))
}

/** A clear view with no glass in it, so an arm or a clear sound gets through too. */
export const hasOpenWay = (from: Point, to: Point, open: readonly RoomId[]) =>
  hasClearView(from, { position: to, isQuiet: false }, open)
  && !barriersFor(open).glazed.some(box => segmentTouches(from, to, box))

export function canSee(from: Point, heading: Point, target: Target, open: readonly RoomId[]): boolean {
  const metres = distance(from, target.position)
  if (metres > sightRules.metres) return false
  const isInFront = dot(heading, subtract(target.position, from)) >= metres * sightRules.insideHalfCone
  return (isInFront || metres <= sightRules.noticedBesideYou) && hasClearView(from, target, open)
}

export type Place = { position: Point; room: RoomId }

/** How far a sound seems to travel: straight in one room, by the doors or dulled by a wall in others. */
export function soundDistance(from: Place, to: Place, open: readonly RoomId[]): number {
  if (from.room === to.room) return distance(from.position, to.position)
  const openRooms = new Set(open)
  let shortest = Infinity
  for (const middle of neighbours(from.room, openRooms)) {
    const firstDoor = doorBetween(from.room, middle)
    if (!firstDoor) continue
    const first = doorCentre(firstDoor)
    if (middle === to.room) {
      const byDoor = distance(from.position, first) + distance(first, to.position)
      const byWall = distance(from.position, to.position) * sightRules.throughWalls
      shortest = Math.min(shortest, byDoor, byWall)
      continue
    }
    const secondDoor = neighbours(middle, openRooms).includes(to.room) ? doorBetween(middle, to.room) : undefined
    if (!secondDoor) continue
    const second = doorCentre(secondDoor)
    shortest = Math.min(shortest, distance(from.position, first) + distance(first, second) + distance(second, to.position))
  }
  return shortest
}

export const canHear = (from: Place, to: Place, radius: number, open: readonly RoomId[]) =>
  soundDistance(from, to, open) <= radius

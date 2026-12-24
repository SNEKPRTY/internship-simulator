import { neighbours, type RoomId } from '../office/office.ts'
import { barriersAlong, barriersFor, crossingBetween, onMapOf, openRoomsOf, shutDoorsOf, type Door, type SeenFloor } from './geometry.ts'
import { seesOverRail } from './gallery.ts'
import { distance, dot, segmentTouches, subtract } from './points.ts'
import type { Point } from './types.ts'

export const sightRules = { metres: 13, insideHalfCone: 0.45, noticedBesideYou: 1.6, throughWalls: 1.8, shutDoorAdds: 5 } as const

export type Target = { position: Point; isQuiet: boolean }

/** Tall things always hide a target. Low things and window sills only hide one that keeps quiet. */
export function hasClearView(from: Point, target: Target, floor: SeenFloor): boolean {
  const along = barriersAlong(from, target.position, barriersFor(floor))
  if (!along) return seesOverRail(from, target, floor)
  const { tall, low, glazed, seams } = along
  const isHiddenBy = (box: (typeof tall)[number]) => segmentTouches(from, target.position, box)
  return !tall.some(isHiddenBy) && !seams.some(isHiddenBy) && !(target.isQuiet && [...low, ...glazed].some(isHiddenBy))
}

/** A clear view with no glass in it, so an arm or a clear sound gets through too. */
export const hasOpenWay = (from: Point, to: Point, floor: SeenFloor) =>
  hasClearView(from, { position: to, isQuiet: false }, floor)
  && !barriersAlong(from, to, barriersFor(floor))?.glazed.some(box => segmentTouches(from, to, box))

export function canSee(from: Point, heading: Point, target: Target, floor: SeenFloor): boolean {
  // Somebody on another floor is as near as they are across the building.
  const there = onMapOf(from, target.position)
  const metres = distance(from, there)
  if (metres > sightRules.metres) return false
  const isInFront = dot(heading, subtract(there, from)) >= metres * sightRules.insideHalfCone
  return (isInFront || metres <= sightRules.noticedBesideYou) && hasClearView(from, target, floor)
}

export type Place = { position: Point; room: RoomId }

/** How far a sound seems to travel: straight in one room, by the doors and stairs or dulled by a wall in others. A shut door dulls it too. */
export function soundDistance(from: Place, to: Place, floor: SeenFloor): number {
  if (from.room === to.room) return distance(from.position, to.position)
  const openRooms = new Set(openRoomsOf(floor))
  const shutDoors = shutDoorsOf(floor)
  const through = (door?: Door) => (door && shutDoors.includes(door.id) ? sightRules.shutDoorAdds : 0)
  let shortest = Infinity
  for (const middle of neighbours(from.room, openRooms)) {
    const first = crossingBetween(from.room, middle)
    if (!first) continue
    const reached = distance(from.position, first.near) + first.metres + through(first.door)
    if (middle === to.room) {
      const byWall = distance(from.position, to.position) * sightRules.throughWalls
      shortest = Math.min(shortest, reached + distance(first.far, to.position), byWall)
      continue
    }
    const second = neighbours(middle, openRooms).includes(to.room) ? crossingBetween(middle, to.room) : undefined
    if (!second) continue
    shortest = Math.min(shortest, reached + distance(first.far, second.near) + second.metres + through(second.door)
      + distance(second.far, to.position))
  }
  return shortest
}

export const canHear = (from: Place, to: Place, radius: number, floor: SeenFloor) =>
  soundDistance(from, to, floor) <= radius

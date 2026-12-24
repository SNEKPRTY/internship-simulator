import { neighbours, type RoomId } from '../office/office.ts'
import { barriersFor, doorBetween, doorCentre, openRoomsOf, shutDoorsOf, type Door, type SeenFloor } from './geometry.ts'
import { distance, dot, segmentTouches, subtract } from './points.ts'
import type { Point } from './types.ts'

export const sightRules = { metres: 13, insideHalfCone: 0.45, noticedBesideYou: 1.6, throughWalls: 1.8, shutDoorAdds: 5 } as const

export type Target = { position: Point; isQuiet: boolean }

/** Tall things always hide a target. Low things and window sills only hide one that keeps quiet. */
export function hasClearView(from: Point, target: Target, floor: SeenFloor): boolean {
  const { tall, low, glazed } = barriersFor(floor)
  const isHiddenBy = (box: (typeof tall)[number]) => segmentTouches(from, target.position, box)
  return !tall.some(isHiddenBy) && !(target.isQuiet && [...low, ...glazed].some(isHiddenBy))
}

/** A clear view with no glass in it, so an arm or a clear sound gets through too. */
export const hasOpenWay = (from: Point, to: Point, floor: SeenFloor) =>
  hasClearView(from, { position: to, isQuiet: false }, floor)
  && !barriersFor(floor).glazed.some(box => segmentTouches(from, to, box))

export function canSee(from: Point, heading: Point, target: Target, floor: SeenFloor): boolean {
  const metres = distance(from, target.position)
  if (metres > sightRules.metres) return false
  const isInFront = dot(heading, subtract(target.position, from)) >= metres * sightRules.insideHalfCone
  return (isInFront || metres <= sightRules.noticedBesideYou) && hasClearView(from, target, floor)
}

export type Place = { position: Point; room: RoomId }

/** How far a sound seems to travel: straight in one room, by the doors or dulled by a wall in others. A shut door dulls it too. */
export function soundDistance(from: Place, to: Place, floor: SeenFloor): number {
  if (from.room === to.room) return distance(from.position, to.position)
  const openRooms = new Set(openRoomsOf(floor))
  const shutDoors = shutDoorsOf(floor)
  const through = (door: Door) => (shutDoors.includes(door.id) ? sightRules.shutDoorAdds : 0)
  let shortest = Infinity
  for (const middle of neighbours(from.room, openRooms)) {
    const firstDoor = doorBetween(from.room, middle)
    if (!firstDoor) continue
    const first = doorCentre(firstDoor)
    if (middle === to.room) {
      const byDoor = distance(from.position, first) + distance(first, to.position) + through(firstDoor)
      const byWall = distance(from.position, to.position) * sightRules.throughWalls
      shortest = Math.min(shortest, byDoor, byWall)
      continue
    }
    const secondDoor = neighbours(middle, openRooms).includes(to.room) ? doorBetween(middle, to.room) : undefined
    if (!secondDoor) continue
    const second = doorCentre(secondDoor)
    shortest = Math.min(shortest, distance(from.position, first) + distance(first, second) + distance(second, to.position)
      + through(firstDoor) + through(secondDoor))
  }
  return shortest
}

export const canHear = (from: Place, to: Place, radius: number, floor: SeenFloor) =>
  soundDistance(from, to, floor) <= radius

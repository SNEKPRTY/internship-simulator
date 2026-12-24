import type { RoomId } from '../office/office.ts'
import { crossingBetween, doors, flights, levelAt, levels, rooms, solids } from '../simulation/geometry.ts'
import type { Bounds } from '../simulation/points.ts'
import type { Point } from '../simulation/types.ts'

const floorNames: Record<string, string> = { basement: 'Basement', ground: 'Ground floor', upper: 'Upper floor' }

/** Half of a flight, as one floor's map shows it, and the room it leads to. */
export type StairOnMap = { bounds: Bounds; from: RoomId; to: RoomId; way: 'Up' | 'Down' }

const middleOf = ({ minX, minZ, maxX, maxZ }: Bounds): Point => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })

/** Everything on one floor, measured from that floor's own corner. */
export const floorPlans = levels.map(({ id, x: aside }, level) => {
  const isHere = (point: Point) => levelAt(point) === level
  const moved = ({ minX, minZ, maxX, maxZ }: Bounds): Bounds => ({ minX: minX - aside, maxX: maxX - aside, minZ, maxZ })
  const stairs = flights.flatMap(({ foot, head, between: [lower, upper] }): StairOnMap[] => {
    const [low, high] = [middleOf(foot), middleOf(head)]
    // The foot and the head are as far apart as the whole flight, and each map shows the half beside its own end.
    const half = (high.x - levels[levelAt(high)]!.x - low.x + levels[levelAt(low)]!.x) / 2
    if (isHere(low)) return [{ way: 'Up', from: lower, to: upper, bounds: moved({ ...foot, minX: low.x, maxX: low.x + half }) }]
    if (isHere(high)) return [{ way: 'Down', from: upper, to: lower, bounds: moved({ ...head, minX: high.x - half, maxX: high.x }) }]
    return []
  })
  const here = rooms.filter(({ bounds }) => isHere(middleOf(bounds))).map(room => ({ id: room.id, bounds: moved(room.bounds) }))
  return {
    name: floorNames[id]!, aside, rooms: here, stairs,
    width: Math.max(...here.map(({ bounds }) => bounds.maxX)), height: Math.max(...here.map(({ bounds }) => bounds.maxZ)),
    doors: doors.filter(({ a }) => isHere(a)).map(({ a, b, between }) => ({ between, a: { ...a, x: a.x - aside }, b: { ...b, x: b.x - aside } })),
    solids: solids.filter(({ bounds }) => isHere(middleOf(bounds))).map(solid => ({ id: solid.id, bounds: moved(solid.bounds) })),
  }
})

export const floorOf = (point: Point) => floorPlans[Math.max(0, levelAt(point))]!

/** The part of a way through the building that lies on the floor somebody is on, as an SVG path. */
export function routeOn(start: Point, route: readonly RoomId[]): string {
  const { aside, rooms: here } = floorOf(start)
  const level = levelAt(start)
  const stops = [start]
  for (const [index, room] of route.slice(1).entries()) {
    const crossing = crossingBetween(route[index]!, room)
    if (crossing) stops.push(crossing.near)
    const next = here.find(({ id }) => id === room)
    // The rest of the way is on another floor's map.
    if (!next) break
    const { x, z } = middleOf(next.bounds)
    stops.push({ x: x + aside, z })
  }
  const shown = stops.filter(stop => levelAt(stop) === level)
  return shown.length < 2 ? '' : shown.map(({ x, z }, index) => `${index ? 'L' : 'M'}${(x - aside).toFixed(2)} ${z.toFixed(2)}`).join('')
}

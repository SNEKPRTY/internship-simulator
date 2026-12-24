import { expect, test } from 'bun:test'
import {
  barriersFor, copiers, doors, doorCentre, exitSockets, flights, internRadius, levelAt, roomOf, rooms,
} from '../../simulation/geometry.ts'
import { findPath, pathLength } from '../../simulation/navigation.ts'
import { createSimulation } from '../../simulation/simulation.ts'
import type { Point } from '../../simulation/types.ts'

const { state } = createSimulation(1, 'normal')
const everyRoom = rooms.map(({ id }) => id)
const inRooms = (open: typeof everyRoom) => [
  ...doors.filter(({ between }) => between.every(room => open.includes(room))).map(doorCentre),
  ...open.flatMap(room => exitSockets[room] ?? []),
]
const starts = Object.values(state.interns).map(intern => intern.position)
const isClear = ({ x, z }: Point, open = state.open) => !barriersFor(open).standing.some(box =>
  x > box.minX - internRadius && x < box.maxX + internRadius && z > box.minZ - internRadius && z < box.maxZ + internRadius)

test('furniture leaves every doorway and hidden exit reachable from every start', () => {
  for (const start of starts)
    for (const goal of inRooms(state.open)) {
      const path = findPath(start, goal, state.open)
      expect(path).toBeDefined()
      expect(pathLength(start, path!)).toBeLessThan(60)
      expect(path!.at(-1)).toEqual(goal)
    }
})

test('heals, doorways and hidden exits stand clear of furniture', () => {
  for (let seed = 0; seed < 12; seed++)
    for (const { position } of createSimulation(seed, 'normal').state.pickups) expect(isClear(position)).toBe(true)
  for (const place of inRooms(everyRoom)) expect({ place, clear: isClear(place, everyRoom) }).toEqual({ place, clear: true })
})

test('nobody can be trapped behind furniture on any floor', () => {
  for (const { id, bounds } of rooms) {
    const ways = [
      ...doors.filter(({ between }) => between.includes(id)).map(doorCentre),
      ...flights.filter(({ between }) => between.includes(id)).map(({ between, foot, head }) => {
        const side = between[0] === id ? foot : head
        return { x: (side.minX + side.maxX) / 2, z: (side.minZ + side.maxZ) / 2 }
      }),
    ]
    for (let x = bounds.minX + 0.75; x < bounds.maxX; x += 0.5)
      for (let z = bounds.minZ + 0.75; z < bounds.maxZ; z += 0.5) {
        if (!isClear({ x, z }, everyRoom) || roomOf({ x, z }) !== id) continue
        expect({ id, x, z, path: Boolean(findPath({ x, z }, ways[0]!, everyRoom)) }).toEqual({ id, x, z, path: true })
      }
  }
})

test('people can stand at every copier', () => {
  for (const { position, turn } of copiers) {
    const side = turn === 2 ? 0.8 : -0.8
    expect(levelAt(position)).toBeGreaterThanOrEqual(0)
    expect(isClear({ x: position.x, z: position.z + side }, everyRoom)).toBe(true)
  }
})

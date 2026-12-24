import { expect, test } from 'bun:test'
import { barriersFor, copierPosition, doors, doorCentre, exitSockets, internRadius, roomOf } from '../../simulation/geometry.ts'
import { findPath, pathLength } from '../../simulation/navigation.ts'
import { createSimulation } from '../../simulation/simulation.ts'
import type { Point } from '../../simulation/types.ts'

const { state } = createSimulation(1, 'normal')
const starts = Object.values(state.interns).map(intern => intern.position)
const isClear = ({ x, z }: Point) => !barriersFor(state.open).standing.some(box =>
  x > box.minX - internRadius && x < box.maxX + internRadius && z > box.minZ - internRadius && z < box.maxZ + internRadius)

test('furniture leaves every doorway and hidden exit reachable from every start', () => {
  for (const start of starts)
    for (const goal of [...doors.map(doorCentre), ...Object.values(exitSockets)]) {
      const path = findPath(start, goal, state.open)
      expect(path).toBeDefined()
      expect(pathLength(start, path!)).toBeLessThan(60)
      expect(path!.at(-1)).toEqual(goal)
    }
})

test('heals, doorways and hidden exits stand clear of furniture', () => {
  for (let seed = 0; seed < 12; seed++)
    for (const { position } of createSimulation(seed, 'normal').state.pickups) expect(isClear(position)).toBe(true)
  for (const place of [...doors.map(doorCentre), ...Object.values(exitSockets)]) expect(isClear(place)).toBe(true)
})

test('nobody can be trapped behind furniture', () => {
  for (let x = 0.75; x < 26; x += 0.5)
    for (let z = 0.75; z < 24; z += 0.5) {
      if (!isClear({ x, z })) continue
      const door = doors.find(({ between }) => between.includes(roomOf({ x, z })))!
      expect({ x, z, path: Boolean(findPath({ x, z }, doorCentre(door), state.open)) }).toEqual({ x, z, path: true })
    }
  expect(isClear({ x: copierPosition.x, z: copierPosition.z - 0.8 })).toBe(true)
})

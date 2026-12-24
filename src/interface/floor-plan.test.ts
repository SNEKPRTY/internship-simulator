import { expect, test } from 'bun:test'
import { rooms } from '../simulation/geometry.ts'
import { floorOf, floorPlans, routeOn } from './floor-plan.ts'

test('each floor has a map of its own, with four rooms and every stair that reaches it', () => {
  expect(floorPlans.map(({ name }) => name)).toEqual(['Basement', 'Ground floor', 'Upper floor'])
  expect(floorPlans.flatMap(floor => floor.rooms.map(({ id }) => id)).toSorted()).toEqual(rooms.map(({ id }) => id).toSorted())
  expect(floorPlans.map(({ stairs }) => stairs.map(({ way }) => way).toSorted())).toEqual([['Up', 'Up'], ['Down', 'Down', 'Up', 'Up'], ['Down', 'Down']])
  for (const { rooms: here, stairs, solids, doors, width, height } of floorPlans) {
    expect([width, height, here.length, doors.length]).toEqual([26, 24, 4, 4])
    for (const { bounds: { minX, maxX, minZ, maxZ } } of [...stairs, ...solids]) {
      expect(minX < maxX && minZ < maxZ).toBe(true)
      expect(Math.min(minX, minZ, width - maxX, height - maxZ)).toBeGreaterThanOrEqual(0)
    }
  }
})

test('a way to another floor is drawn as far as its stair', () => {
  const start = { x: 7, z: 7 }
  expect(floorOf(start).name).toBe('Ground floor')
  expect(routeOn(start, ['G1', 'G3'])).toBe('M7.00 7.00L4.00 12.00L7.00 18.00')
  expect(routeOn(start, ['G1', 'U1', 'U2'])).toBe('M7.00 7.00L5.60 11.20')
  expect(routeOn({ x: 67, z: 7 }, ['U1', 'G1'])).toBe('M7.00 7.00L12.60 11.20')
  expect(routeOn(start, ['G1'])).toBe('')
})

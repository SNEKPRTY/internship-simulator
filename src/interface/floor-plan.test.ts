import { expect, test } from 'bun:test'
import { rooms } from '../simulation/geometry.ts'
import { floorOf, floorPlans, floorsWith, routeOn } from './floor-plan.ts'

const namesFor = (letters: string) => floorsWith(rooms.filter(({ id }) => letters.includes(id[0]!))).map(({ name }) => name)
type Floor = (typeof floorPlans)[number]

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

test('a way to another floor is drawn to its stair, and on from there on the other floor', () => {
  const start = { x: 7, z: 7 }
  const [, ground, upper] = floorPlans as [Floor, Floor, Floor]
  expect(floorOf(start).name).toBe('Ground floor')
  expect(routeOn(ground, start, ['G1', 'G3'])).toBe('M7.00 7.00L4.00 12.00L7.00 18.00')
  expect(routeOn(ground, start, ['G1', 'U1', 'U2'])).toBe('M7.00 7.00L5.60 11.20')
  expect(routeOn(upper, start, ['G1', 'U1', 'U2'])).toBe('M12.60 11.20L7.00 8.50L14.00 7.50L20.00 6.00')
  expect(routeOn(upper, { x: 67, z: 7 }, ['U1', 'G1'])).toBe('M7.00 7.00L12.60 11.20')
  expect(routeOn(ground, start, ['G1'])).toBe('')
})

test('the large plan shows the floors of the round, the highest first', () => {
  expect(namesFor('G')).toEqual(['Ground floor'])
  expect(namesFor('BGU')).toEqual(['Upper floor', 'Ground floor', 'Basement'])
})

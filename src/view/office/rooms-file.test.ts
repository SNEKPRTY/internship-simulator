import { expect, test } from 'bun:test'
import { sourceHash } from '../../../plans/bake.ts'
import { beyond } from '../../../plans/beyond.ts'
import plan from '../../../plans/ground-floor.json'
import { exitSockets } from '../../simulation/geometry.ts'
import { nearestWall } from './clues.ts'
import { readRooms } from './rooms-file.ts'

const bytes = await Bun.file(new URL('../../../public/office/rooms.bin', import.meta.url)).arrayBuffer()

test('the baked rooms match the plan and dressing. If this fails, run plans/bake.ts', () => {
  expect(readRooms(bytes).header.source).toBe(sourceHash())
})

test('the baked rooms cover the whole floor, the corridor beyond the glass, and every index points at a corner', () => {
  const { header, geometry } = readRooms(bytes)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  expect([min.x, max.x, min.z, max.z].map(value => Math.abs(Math.round(value)))).toEqual([0, 26, beyond.length, 24])
  expect(Array.from(geometry.getIndex()!.array).reduce((most, index) => Math.max(most, index), 0)).toBe(header.vertices - 1)
  expect(header.groups.reduce((sum, { count }) => sum + count, 0)).toBe(header.indices)
})

test('every piece that blocks people has something drawn in it', () => {
  const { header, geometry } = readRooms(bytes)
  const at = geometry.getAttribute('position').array
  for (const { id, bounds } of plan.pieces) {
    const [x0, , z0, x1, height, z1] = bounds as [number, number, number, number, number, number]
    let tallest = 0
    for (let corner = 0; corner < header.vertices * 3; corner += 3)
      if (at[corner]! > x0 - 0.02 && at[corner]! < x1 + 0.02 && at[corner + 2]! > z0 - 0.02 && at[corner + 2]! < z1 + 0.02
        && at[corner + 1]! < height + 0.1) tallest = Math.max(tallest, at[corner + 1]!)
    expect({ id, isDrawn: tallest > height * 0.8 }).toEqual({ id, isDrawn: true })
  }
})

test('a damaged rooms file is refused', () => {
  expect(() => readRooms(bytes.slice(0, bytes.byteLength - 4))).toThrow('incomplete')
})

test('each hidden exit opens in the wall its panel is on', () => {
  expect(nearestWall(exitSockets.G2!).position).toEqual({ x: 26, z: 1.2 })
  expect(nearestWall(exitSockets.G4!).position).toEqual({ x: 14.8, z: 24 })
})

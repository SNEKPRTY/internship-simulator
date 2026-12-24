import { expect, test } from 'bun:test'
import { sourceHash } from '../../../plans/bake.ts'
import { beyond } from '../../../plans/beyond.ts'
import plan from '../../../plans/ground-floor.json'
import { barriersFor, doors, exitSockets, internRadius } from '../../simulation/geometry.ts'
import type { RoomId } from '../../office/office.ts'
import { createSimulation } from '../../simulation/simulation.ts'
import { nearestWall } from './clues.ts'
import { roomsInView } from './office-view.ts'
import { readRooms, splitByRoom } from './rooms-file.ts'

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

test('nothing solid is drawn where people can walk', () => {
  const { header, geometry } = readRooms(bytes)
  const at = geometry.getAttribute('position').array
  const { standing } = barriersFor(['G1', 'G2', 'G3', 'G4'])
  // Leaves and edges may hang over by less than a body, whose middle never comes closer than this.
  const near = internRadius
  const strays = new Set<string>()
  for (let corner = 0; corner < header.vertices * 3; corner += 3) {
    const [x, y, z] = [at[corner]!, at[corner + 1]!, at[corner + 2]!]
    // Above a rug and below head height.
    if (y < 0.06 || y > 1.7 || z < 0) continue
    const isBlocked = standing.some(({ minX, maxX, minZ, maxZ }) => x > minX - near && x < maxX + near && z > minZ - near && z < maxZ + near)
    const isInDoorway = doors.some(({ a, b }) =>
      x > Math.min(a.x, b.x) - 0.35 && x < Math.max(a.x, b.x) + 0.35 && z > Math.min(a.z, b.z) - 0.35 && z < Math.max(a.z, b.z) + 0.35)
    if (!isBlocked && !isInDoorway) strays.add(`${x.toFixed(1)}, ${z.toFixed(1)}`)
  }
  expect([...strays]).toEqual([])
})

test('a room is drawn from its own triangles, and only while somebody could see into it', () => {
  const { header, geometry } = readRooms(bytes)
  const shells = splitByRoom(header, geometry, [])
  expect(shells.map(({ id }) => id).toSorted()).toEqual(['G1', 'G2', 'G3', 'G4'])
  expect(shells.find(({ id }) => id === 'G4')!.mesh.geometry.boundingBox!.min.x).toBeGreaterThan(13.5)
  const { interns } = createSimulation(1, 'normal').state
  const inRoom = (room: RoomId) => ({ ...interns, nia: { ...interns.nia, room } })
  expect([...roomsInView({ open: ['G3', 'G4'], interns: inRoom('G3') })].toSorted()).toEqual(['G3', 'G4'])
  // Glass joins the lobby and the meeting suite, so an open lobby still shows a sealed suite.
  expect([...roomsInView({ open: ['G1', 'G3'], interns: inRoom('G3') })].toSorted()).toEqual(['G1', 'G2', 'G3'])
})

test('each side of a shared wall belongs to the room it faces, so it stays when the room behind it is sealed', () => {
  const { header, geometry } = readRooms(bytes)
  const at = geometry.getAttribute('position'), facing = geometry.getAttribute('normal'), index = geometry.getIndex()!
  const sides = new Set<string>()
  const strays = new Set<string>()
  for (const { room, start, count } of header.groups)
    for (let corner = start; corner < start + count; corner += 3) {
      const three = [0, 1, 2].map(each => index.getX(corner + each))
      const middle = (axis: 'getX' | 'getZ') => three.reduce((sum, each) => sum + at[axis](each), 0) / 3
      const [x, z] = [middle('getX'), middle('getZ')]
      const [eastward, southward] = [facing.getX(three[0]!), facing.getZ(three[0]!)]
      const isShared = (Math.abs(x - 14) < 0.01 && Math.abs(eastward) > 0.9) || (Math.abs(z - 12) < 0.01 && Math.abs(southward) > 0.9)
      if (!isShared || z < 0) continue
      const [seenX, seenZ] = [x + eastward * 0.05, z + southward * 0.05]
      const seenFrom = seenX > 14 ? seenZ > 12 ? 'G4' : 'G2' : seenZ > 12 ? 'G3' : 'G1'
      sides.add(`${seenFrom} ${Math.abs(x - 14) < 0.01 ? 'x' : 'z'}`)
      if (room !== seenFrom) strays.add(`${room} holds a wall of ${seenFrom}`)
    }
  expect([...sides].toSorted()).toEqual(['G1 x', 'G1 z', 'G2 x', 'G2 z', 'G3 x', 'G3 z', 'G4 x', 'G4 z'])
  expect([...strays]).toEqual([])
})

const crosses = (places: number[], seam: number) => Math.min(...places) < seam - 0.003 && Math.max(...places) > seam + 0.003

test('nothing drawn runs from one room into the next, or a door frame would fray when that room is hidden', () => {
  const { geometry } = readRooms(bytes)
  const at = geometry.getAttribute('position'), index = geometry.getIndex()!
  let astride = 0
  for (let corner = 0; corner < index.count; corner += 3) {
    const three = [0, 1, 2].map(each => index.getX(corner + each))
    if (crosses(three.map(each => at.getX(each)), 14) || crosses(three.map(each => at.getZ(each)), 12)) astride++
  }
  expect(astride).toBe(0)
})

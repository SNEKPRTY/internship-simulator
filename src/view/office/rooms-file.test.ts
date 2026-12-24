import { expect, test } from 'bun:test'
import { Box3 } from 'three/webgpu'
import type { Bounds } from '../../simulation/points.ts'
import { sourceHash } from '../../../plans/bake.ts'
import { corridor, sameRoom } from '../../../plans/beyond.ts'
import plan from '../../../plans/building.json'
import { barriersFor, doors, exitSockets, flights, internRadius, levelAt, levels, rooms } from '../../simulation/geometry.ts'
import type { RoomId } from '../../office/office.ts'
import { createSimulation } from '../../simulation/simulation.ts'
import { nearestWall } from './clues.ts'
import { roomsInView } from './office-view.ts'
import { readRooms, splitByRoom } from './rooms-file.ts'

const read = (name: string) => Bun.file(new URL(`../../../public/office/${name}.bin`, import.meta.url)).arrayBuffer()
const bytes = await read('rooms')
const files = [bytes, await read('upper'), await read('basement')].map(each => readRooms(each))
/** Every corner of the building, floor by floor. */
const corners = files.flatMap(({ header, geometry }) => {
  const at = geometry.getAttribute('position').array
  return Array.from({ length: header.vertices }, (_, index) => [at[index * 3]!, at[index * 3 + 1]!, at[index * 3 + 2]!] as const)
})

test('the baked rooms match the plan and dressing. If this fails, run plans/bake.ts', () => {
  for (const { header } of files) expect(header.source).toBe(sourceHash())
})

test('the baked rooms cover the building and what lies beyond the glass, and every index points at a corner', () => {
  const box = new Box3()
  for (const { header, geometry } of files) {
    geometry.computeBoundingBox()
    box.union(geometry.boundingBox!)
    expect(Array.from(geometry.getIndex()!.array).reduce((most, index) => Math.max(most, index), 0)).toBe(header.vertices - 1)
    expect(header.groups.reduce((sum, { count }) => sum + count, 0)).toBe(header.indices)
  }
  const { min, max } = box
  expect([min.x, max.x, -min.z, max.z].map(value => Math.round(value))).toEqual([0, 26, corridor.length, 24 + sameRoom.length])
})

test('every piece that blocks people has something drawn in it', () => {
  for (const { id, region, bounds } of plan.pieces) {
    const { x: aside, floor } = plan.levels.find(level => level.id === region)!
    const [x0, , z0, x1, height, z1] = bounds as [number, number, number, number, number, number]
    let tallest = 0
    for (const [x, y, z] of corners)
      if (x > x0 - aside - 0.02 && x < x1 - aside + 0.02 && z > z0 - 0.02 && z < z1 + 0.02 && y > floor && y < floor + height + 0.1)
        tallest = Math.max(tallest, y - floor)
    expect({ id, isDrawn: tallest > height * 0.8 }).toEqual({ id, isDrawn: true })
  }
})

test('a wall beside a stair belongs to the room it faces, so it stays when the floor above is out of sight', () => {
  const upperFloors = new Set(plan.sectors.filter(({ region }) => region !== 'basement').map(({ id }) => id))
  const strays = new Set<string>()
  for (const { header, geometry } of files) {
    const at = geometry.getAttribute('position').array, facing = geometry.getAttribute('normal').array, index = geometry.getIndex()!.array
    for (const { room, start, count } of header.groups) {
      if (!upperFloors.has(room)) continue
      const floor = plan.sectors.find(({ id }) => id === room)!.floor
      for (let corner = start; corner < start + count; corner += 3) {
        const three = [0, 1, 2].map(each => index[corner + each]! * 3)
        const [x, y, z] = [0, 1, 2].map(axis => three.reduce((sum, from) => sum + at[from + axis]!, 0) / 3) as [number, number, number]
        if (y > floor - 0.7) continue
        const inside = plan.stairs.some(({ x0, x1, z0, z1 }) => x > x0 - 0.12 && x < x1 + 0.12 && z > z0 - 0.12 && z < z1 + 0.12
          && !(z >= z1 - 0.01 && facing[three[0]! / 3 * 4 + 2]! > 0) && !(z <= z0 && facing[three[0]! / 3 * 4 + 2]! < 0))
        if (!inside) strays.add(`${room}: ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`)
      }
    }
  }
  expect([...strays].slice(0, 5)).toEqual([])
})

test('the wall under the steps of a flight belongs to the room below, so it stays when the floor above is not loaded', () => {
  for (const { x0, x1, z1, rooms: names } of plan.stairs) for (const [index, id] of names.slice(0, -1).entries()) {
    const [lower, higher] = [id, names[index + 1]].map(name => plan.sectors.find(sector => sector.id === name)!)
    const x = x1 - 0.3, y = lower!.floor + (higher!.floor - lower!.floor) * 0.62
    expect(x).toBeGreaterThan(x0)
    const owners = new Set<string>()
    for (const { header, geometry } of files) {
      const at = geometry.getAttribute('position').array, facing = geometry.getAttribute('normal').array, list = geometry.getIndex()!.array
      for (const { room, start, count } of header.groups) for (let first = start; first < start + count; first += 3) {
        const [a, b, c] = [0, 1, 2].map(each => list[first + each]! * 3) as [number, number, number]
        // Only the face of the wall that people on the stair see.
        if (facing[a / 3 * 4 + 2]! > -100 || [a, b, c].some(each => Math.abs(at[each + 2]! - z1) > 0.01)) continue
        const side = (from: number, to: number) => (at[to]! - at[from]!) * (y - at[from + 1]!) - (at[to + 1]! - at[from + 1]!) * (x - at[from]!)
        const sides = [side(a, b), side(b, c), side(c, a)]
        if (sides.every(value => value >= 0) || sides.every(value => value <= 0)) owners.add(room)
      }
    }
    expect({ id, owners: [...owners] }).toEqual({ id, owners: [id] })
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
  const { byLevel } = barriersFor(rooms.map(({ id }) => id))
  // Leaves and edges may hang over by less than a body, whose middle never comes closer than this.
  const near = internRadius
  const strays = new Set<string>()
  for (const [index, { x: aside, floor }] of levels.entries())
    for (const [cornerX, cornerY, z] of corners) {
      const [x, y] = [cornerX + aside, cornerY - floor]
      // Above a rug and below head height.
      if (y < 0.06 || y > 1.7 || z < 0 || z > 24) continue
      const isIn = ({ minX, maxX, minZ, maxZ }: Bounds, room = near) => x > minX - room && x < maxX + room && z > minZ - room && z < maxZ + room
      if (byLevel[index]!.standing.some(box => isIn(box))) continue
      const isInDoorway = doors.some(({ a, b }) =>
        isIn({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) }))
      const isOnStair = flights.some(({ foot, head }) => [foot, head].some(end => isIn({ ...end, minX: end.minX - 7.2, maxX: end.maxX + 7.2 }, 0)))
      const isOverLobby = index === 2 && cornerX < 14 && z < 5
      if (!isInDoorway && !isOnStair && !isOverLobby) strays.add(`${index}: ${cornerX.toFixed(1)}, ${z.toFixed(1)}`)
    }
  expect([...strays]).toEqual([])
})

test('a room is drawn from its own triangles, and only while somebody could see into it', () => {
  const { header, geometry } = readRooms(bytes)
  const shells = splitByRoom(header, geometry, [])
  expect(shells.map(({ id }) => id).toSorted()).toEqual(['G1', 'G2', 'G3', 'G4', 'U1'])
  expect(shells.find(({ id }) => id === 'G4')!.mesh.geometry.boundingBox!.min.x).toBeGreaterThan(13.5)
  const { interns } = createSimulation(1, 'normal').state
  const inRoom = (room: RoomId) => ({ ...interns, nia: { ...interns.nia, room } })
  expect([...roomsInView({ open: ['G3', 'G4'], interns: inRoom('G3') })].toSorted()).toEqual(['G3', 'G4'])
  // Glass joins the lobby and the meeting suite, so an open lobby still shows a sealed suite.
  expect([...roomsInView({ open: ['G1', 'G3'], interns: inRoom('G3') })].toSorted()).toEqual(['G1', 'G2', 'G3', 'U1'])
})

test('each side of a shared wall belongs to the room it faces, so it stays when the room behind it is sealed', () => {
  const sides = new Set<RoomId>()
  const strays = new Set<string>()
  for (const { header, geometry } of files) {
    const at = geometry.getAttribute('position'), facing = geometry.getAttribute('normal'), index = geometry.getIndex()!
    for (const { room, start, count } of header.groups)
      for (let corner = start; corner < start + count; corner += 3) {
        const three = [0, 1, 2].map(each => index.getX(corner + each))
        const middle = (axis: 'getX' | 'getY' | 'getZ') => three.reduce((sum, each) => sum + at[axis](each), 0) / 3
        const [x, y, z] = [middle('getX'), middle('getY'), middle('getZ')]
        const [eastward, southward] = [facing.getX(three[0]!), facing.getZ(three[0]!)]
        const isShared = (Math.abs(x - 14) < 0.01 && Math.abs(eastward) > 0.9) || (Math.abs(z - 12) < 0.01 && Math.abs(southward) > 0.9)
        if (!isShared || z < 0 || z > 24) continue
        const [seenX, seenZ] = [x + eastward * 0.05, z + southward * 0.05]
        const seenFrom = rooms.find(({ id, bounds }) => {
          const { x: aside } = levels[levelAt({ x: bounds.minX, z: 0 })]!
          return id[0] === room[0] && seenX >= bounds.minX - aside && seenX <= bounds.maxX - aside && seenZ >= bounds.minZ && seenZ <= bounds.maxZ
        })?.id
        // The open space over the lobby is in no room of its own.
        if (!seenFrom) continue
        sides.add(seenFrom)
        if (room !== seenFrom) strays.add(`${room} holds a wall of ${seenFrom} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`)
      }
  }
  expect([...sides].toSorted()).toEqual(rooms.map(({ id }) => id).toSorted())
  expect([strays.size, ...strays].slice(0, 8)).toEqual([0])
})

const crosses = (places: number[], seam: number) => Math.min(...places) < seam - 0.003 && Math.max(...places) > seam + 0.003

test('nothing drawn runs from one room into the next, or a door frame would fray when that room is hidden', () => {
  let astride = 0
  for (const { geometry } of files) {
    const at = geometry.getAttribute('position'), index = geometry.getIndex()!
    for (let corner = 0; corner < index.count; corner += 3) {
      const three = [0, 1, 2].map(each => index.getX(corner + each))
      if (crosses(three.map(each => at.getX(each)), 14) || crosses(three.map(each => at.getZ(each)), 12)) astride++
    }
  }
  expect(astride).toBe(0)
})

import { expect, test } from 'bun:test'
import { walk } from '../interns/walk.ts'
import { roomIds, type RoomId } from '../office/office.ts'
import {
  barriersFor, copiers, crossingBetween, doorCentre, doors, exitSockets, flights, internRadius, levelAt, onMapOf, placeInBuilding, roomOf, rooms,
} from './geometry.ts'
import { findPath, pathLength } from './navigation.ts'
import { canHear, canSee } from './perception.ts'
import { direction, distance } from './points.ts'
import { createSimulation } from './simulation.ts'
import type { Point } from './types.ts'
import type { World } from './world.ts'
import mitt from 'mitt'

const every: RoomId[] = [...roomIds]
const { standing } = barriersFor(every)
const isClear = ({ x, z }: Point, room = internRadius + 0.02) =>
  !standing.some(box => x > box.minX - room && x < box.maxX + room && z > box.minZ - room && z < box.maxZ + room)
const spots = rooms.map(({ id, bounds }) => {
  const found: Point[] = []
  for (let x = bounds.minX + 0.25; x < bounds.maxX; x += 0.5)
    for (let z = bounds.minZ + 0.25; z < bounds.maxZ; z += 0.5) found.push({ x, z })
  return { id, found }
})

test('the plan holds all twelve rooms, eight more doors and four flights of stairs', () => {
  expect(rooms.map(({ id }) => id).toSorted()).toEqual(every.toSorted())
  expect(doors).toHaveLength(12)
  expect(flights.map(({ between, kind }) => `${between.join()} ${kind}`)).toEqual([
    'B1,G1 main stair', 'G1,U1 main stair', 'B4,G4 service stair', 'G4,U3 service stair',
  ])
})

test('every clear place in the building has a way to the lobby and to the farthest rooms', () => {
  for (const { id, found } of spots)
    for (const place of found.filter((spot, index) => index % 3 === 0 && isClear(spot))) {
      const path = findPath(place, { x: 7, z: 6.5 }, every)
      expect({ id, place, hasPath: Boolean(path) }).toEqual({ id, place, hasPath: true })
    }
}, 60_000)

test('every room has a place with a metre clear on all sides', () => {
  for (const { id, found } of spots) expect({ id, clear: found.some(spot => isClear(spot, 1)) }).toEqual({ id, clear: true })
})

test('hidden exits and copiers have clear floor in front of them', () => {
  for (const [room, socket] of Object.entries(exitSockets)) {
    expect(roomOf(socket)).toBe(room as RoomId)
    expect({ room, clear: isClear(socket) }).toEqual({ room, clear: true })
  }
  for (const { room, position, turn } of copiers)
    expect({ room, clear: isClear({ x: position.x, z: position.z + (turn === 2 ? 0.9 : -0.9) }) }).toEqual({ room, clear: true })
})

/** Walks as an intern does and returns the rooms and heights on the way. */
function climb(from: Point, to: Point, open = every) {
  const world: World = { state: createSimulation(3, 'normal').state, random: () => 0.5, events: mitt() }
  world.state.open = [...open]
  const { nia } = world.state.interns
  nia.position = { ...from }
  nia.room = roomOf(from)
  const path = findPath(from, to, open) ?? [to]
  const heights: number[] = []
  const visited = new Set<RoomId>()
  let farthestStep = 0
  for (let tick = 0; tick < 60 * 40 && path.length; tick++) {
    const next = onMapOf(nia.position, path[0]!)
    if (distance(nia.position, next) < 0.15) {
      path.shift()
      continue
    }
    const before = placeInBuilding(nia.position)
    walk(world, nia, direction(nia.position, next), 'walk', 1 / 60)
    const after = placeInBuilding(nia.position)
    farthestStep = Math.max(farthestStep, Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z))
    heights.push(after.y)
    visited.add(nia.room)
  }
  return { arrived: path.length === 0, heights, visited: [...visited], farthestStep }
}

test('a walk from the basement to the top floor climbs smoothly', () => {
  for (const [from, to] of [[{ x: 124, z: 9 }, { x: 73, z: 9.4 }], [{ x: 136, z: 23 }, { x: 85, z: 21.9 }]] as const) {
    const up = climb(from, to)
    expect(up.arrived).toBe(true)
    expect([up.heights[0], up.heights.at(-1)]).toEqual([-4.5, 4.5])
    expect(up.farthestStep).toBeLessThan(0.1)
    const down = climb(to, from)
    expect(down.arrived).toBe(true)
    expect(down.heights.at(-1)).toBe(-4.5)
    expect(down.farthestStep).toBeLessThan(0.1)
  }
})

test('a stair closes halfway when either end seals', () => {
  const lobby = { x: 4.5, z: 11 }
  expect(findPath(lobby, { x: 73, z: 9.4 }, ['G1', 'U1'])).toBeDefined()
  expect(findPath(lobby, { x: 73, z: 9.4 }, ['G1', 'G2'])).toBeUndefined()
  expect(climb(lobby, { x: 73, z: 9.4 }, ['G1', 'G2']).heights.every(height => height < 2.25)).toBe(true)
})

test('people on different floors do not see each other, and only hear each other by the stairs', () => {
  const [below, above] = [{ position: { x: 7, z: 7 }, room: 'G1' as const }, { position: { x: 67, z: 9.2 }, room: 'U1' as const }]
  expect(canSee(below.position, { x: 0, z: 1 }, { position: above.position, isQuiet: false }, { open: every })).toBe(false)
  expect(canHear(below, above, 14, { open: every })).toBe(false)
  expect(canHear(below, above, 40, { open: every })).toBe(true)
  expect(canHear(below, above, 40, { open: ['G1', 'G2'] })).toBe(false)
  const { near, far, metres } = crossingBetween('G1', 'U1')!
  expect([levelAt(near), levelAt(far)]).toEqual([1, 2])
  expect(metres).toBeCloseTo(7, 1)
  expect(pathLength(near, [far])).toBeCloseTo(7, 1)
})

test('sealing a floor traps nobody on a stair, and the other half of the stair still works', () => {
  for (const { between: [lower, upper], foot, head } of flights)
    for (const [stays, seals, end] of [[lower, upper, foot], [upper, lower, head]] as const) {
      const open = rooms.map(({ id }) => id).filter(id => id !== seals)
      const inwards = end === foot ? 1.5 : -1.5
      const onStair = { x: (end.minX + end.maxX) / 2 + inwards, z: (end.minZ + end.maxZ) / 2 }
      const goal = doorCentre(doors.find(({ between }) => between.includes(stays))!)
      expect(findPath(onStair, goal, open)).toBeDefined()
    }
  expect(climb({ x: 73, z: 9.4 }, { x: 4.5, z: 11 }, ['G1', 'U1', 'G2']).heights.at(-1)).toBeLessThan(0.1)
  expect(findPath({ x: 13, z: 9.6 }, { x: 125, z: 11 }, ['G1', 'B1'])).toBeDefined()
  expect(findPath({ x: 4.5, z: 11 }, { x: 73, z: 9.4 }, ['G1', 'U1'])).toBeDefined()
})

test('somebody exactly halfway up walks out of the stair when the other floor seals', () => {
  for (const { between: [lower, upper], foot, head } of flights)
    for (const [stays, end, side] of [[lower, foot, 1], [upper, head, -1]] as const) {
      const middle = { x: (end.minX + end.maxX) / 2 + side * 3.49, z: (end.minZ + end.maxZ) / 2 }
      const out = { x: (end.minX + end.maxX) / 2 - side * 0.5, z: middle.z }
      const { arrived, visited } = climb(middle, out, [stays])
      expect({ arrived, visited }).toEqual({ arrived: true, visited: [stays] })
    }
})

test('nothing stands in the way onto a stair', () => {
  const open = rooms.map(({ id }) => id)
  for (const { between, foot, head } of flights)
    for (const [room, end] of [[between[0], foot], [between[1], head]] as const) {
      const goal = { x: (end.minX + end.maxX) / 2, z: (end.minZ + end.maxZ) / 2 }
      const from = doorCentre(doors.find(({ between: ends }) => ends.includes(room))!)
      // A way round by another floor would be far longer than one room.
      expect(pathLength(from, findPath(from, goal, open)!)).toBeLessThan(25)
    }
})

test('a path never turns back at the middle of a stair, however close to it somebody stands', () => {
  for (const { between: [lower, upper], foot, head } of flights) {
    const [z, bottom, top] = [(foot.minZ + foot.maxZ) / 2, middleOf(foot).x, onMapOf(middleOf(foot), middleOf(head)).x]
    const middle = (bottom + top) / 2
    for (let away = 0.01; away < 0.4; away += 0.01) {
      // Both come off the stair the way they face, on the half that is their own floor's map.
      const down = findPath({ x: middle - away, z }, { x: bottom - 0.65, z }, [lower, upper])!
      expect(down[0]!.x).toBeLessThan(middle)
      const above = onMapOf(middleOf(head), { x: middle + away, z })
      const up = findPath(above, { x: head.maxX + 0.5, z }, [lower, upper])!
      expect(up[0]!.x).toBeGreaterThan(onMapOf(middleOf(head), { x: middle, z }).x)
    }
  }
  // In the lobby, just off the way down from the gallery.
  expect(findPath({ x: 9.05, z: 10.8 }, { x: 7, z: 6 }, ['G1', 'U1'])![0]!.x).toBeLessThan(9.05)
})
const middleOf = ({ minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number }) => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })

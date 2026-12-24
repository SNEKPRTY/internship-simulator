import { expect, test } from 'bun:test'
import { itemRules, shelfPlaces } from '../items/rules.ts'
import { roomIds } from '../office/office.ts'
import { barriersFor, internRadius, levelAt, levels, roomOf, solids } from './geometry.ts'
import { findPath, pathLength } from './navigation.ts'
import { distance } from './points.ts'
import { hasClearView } from './perception.ts'
import { createSimulation } from './simulation.ts'
import type { GameState, Item, Point } from './types.ts'

const seeds = Array.from({ length: 40 }, (_, index) => index + 1)
const whole = (seed = 1) => createSimulation(seed, 'whole-office').state
const { standing } = barriersFor(roomIds)
const isClear = ({ x, z }: Point) => !standing.some(box =>
  x > box.minX - internRadius && x < box.maxX + internRadius && z > box.minZ - internRadius && z < box.maxZ + internRadius)
const levelsWith = (state: GameState, item: Item) => new Set([
  ...state.pickups.filter(pickup => pickup.item === item).map(({ position }) => levelAt(position)),
  ...state.shelves!.filter(({ holds }) => holds === item).map(({ position }) => levelAt(position)),
])

test('the whole office opens all twelve rooms, and an ordinary start still opens four', () => {
  expect(whole().open).toEqual([...roomIds])
  expect(whole().roundRooms).toEqual(roomIds)
  const ground = createSimulation(1, 'normal').state
  expect(ground.roundRooms).toHaveLength(4)
  for (const { room } of ground.shelves!) expect(ground.roundRooms).toContain(room)
})

test('everybody starts in a room of their own, out of sight of the others and close to a shelf', () => {
  const state = whole()
  const interns = Object.values(state.interns)
  expect(new Set(interns.map(({ room }) => room)).size).toBe(interns.length)
  for (const { position, room } of interns) {
    expect(isClear(position)).toBe(true)
    expect(roomOf(position)).toBe(room)
    for (const other of interns)
      if (other.position !== position) expect(hasClearView(position, { position: other.position, isQuiet: false }, state)).toBe(false)
    const walks = state.shelves!.map(shelf => pathLength(position, findPath(position, shelf.position, state.open)!))
    expect(Math.min(...walks)).toBeLessThan(12)
  }
})

test('every room has shelves that somebody can walk to and that stand by their furniture', () => {
  expect(new Set(shelfPlaces.map(({ position }) => roomOf(position))).size).toBe(roomIds.length)
  for (const { id, position } of shelfPlaces) {
    expect({ id, isClear: isClear(position) }).toEqual({ id, isClear: true })
    expect(findPath({ x: 7, z: 6.5 }, position, roomIds)!.at(-1)).toEqual(position)
    expect(solids.some(({ bounds: { minX, maxX, minZ, maxZ } }) => distance(position, {
      x: Math.min(maxX, Math.max(minX, position.x)), z: Math.min(maxZ, Math.max(minZ, position.z)),
    }) < itemRules.reach)).toBe(true)
  }
})

test('each floor holds a heal in every round, and the one pistol turns up on all of them over many rounds', () => {
  const pistols = new Set<number>()
  for (const seed of seeds) {
    const state = whole(seed)
    expect(levelsWith(state, 'heal').size).toBe(levels.length)
    const pistol = levelsWith(state, 'pistol')
    expect(pistol.size).toBe(1)
    for (const level of pistol) pistols.add(level)
    for (const { id, position } of state.pickups) {
      const way = findPath(state.interns.nia.position, position, roomIds)
      expect({ id, isClear: isClear(position), end: way?.at(-1) }).toEqual({ id, isClear: true, end: position })
    }
    expect(new Set(state.pickups.map(({ id }) => id)).size).toBe(state.pickups.length)
  }
  expect(pistols.size).toBe(levels.length)
})

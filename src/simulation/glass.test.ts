import { expect, test } from 'bun:test'
import { barriersFor } from './geometry.ts'
import { findPath, pathLength } from './navigation.ts'
import { canSee, hasOpenWay } from './perception.ts'
import type { RoomId } from '../office/office.ts'

const open: RoomId[] = ['G1', 'G2', 'G3', 'G4']
const [inLobby, inSuite] = [{ x: 13.2, z: 7.6 }, { x: 14.8, z: 7.6 }]
const towardsSuite = { x: 1, z: 0 }

test('glass shows who is coming, unless they keep quiet below the sill', () => {
  expect(canSee(inLobby, towardsSuite, { position: inSuite, isQuiet: false }, { open })).toBe(true)
  expect(canSee(inLobby, towardsSuite, { position: inSuite, isQuiet: true }, { open })).toBe(false)
  const besideTheGlass = { x: 14.8, z: 11 }
  expect(canSee({ x: 13.2, z: 11 }, towardsSuite, { position: besideTheGlass, isQuiet: false }, { open })).toBe(false)
})

test('nobody can reach or walk through glass', () => {
  expect(hasOpenWay(inLobby, inSuite, { open })).toBe(false)
  expect(hasOpenWay(inLobby, { x: 12.4, z: 7.6 }, { open })).toBe(true)
  expect(barriersFor({ open }).glazed.some(({ minX, maxX }) => minX < 14 && maxX > 14)).toBe(true)
  expect(pathLength(inLobby, findPath(inLobby, inSuite, open)!)).toBeGreaterThan(6)
})

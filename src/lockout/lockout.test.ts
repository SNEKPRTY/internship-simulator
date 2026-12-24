import { expect, test } from 'bun:test'
import { isConnected, links, roomIds, type RoomId } from '../office/office.ts'
import { chooseClosingRooms, issueWarning } from './lockout.ts'

const all = new Set(roomIds)
const ground: RoomId[] = ['G1', 'G2', 'G3', 'G4']
const contractions = [10, 8, 6, 3, 1]

test('the office has twelve connected rooms and sixteen links', () => {
  expect(roomIds.length).toBe(12)
  expect(links.length).toBe(16)
  expect(isConnected(all)).toBe(true)
})

test('an empty room closes before an occupied one, and moving the crowd changes it', () => {
  const open = new Set(ground)
  expect(chooseClosingRooms(open, ['G3', 'G3'], 3)).toEqual(['G2'])
  expect(chooseClosingRooms(open, ['G2', 'G2'], 3)).toEqual(['G3'])
})

test('the same placements choose the same rooms', () => {
  const crowd: RoomId[] = ['U1', 'U3', 'G2', 'B4']
  expect(chooseClosingRooms(all, crowd, 8)).toEqual(chooseClosingRooms(all, [...crowd].toReversed(), 8))
})

test('every contraction from many crowds stays connected with a route out of each closing room', () => {
  let seed = 7
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const lastRooms = new Set<RoomId>()
  for (let run = 0; run < 300; run++) {
    let open = new Set<RoomId>(roomIds)
    for (const keep of contractions) {
      const rooms = [...open]
      const crowd = Array.from({ length: 1 + Math.floor(random() * 8) }, () => rooms[Math.floor(random() * rooms.length)]!)
      const warning = issueWarning(open, crowd, keep, 0, 30)
      const retained = new Set(warning.retained)
      expect(retained.size).toBe(keep)
      expect(isConnected(retained)).toBe(true)
      for (const room of warning.closing) {
        const route = warning.routes[room]!
        expect(route[0]).toBe(room)
        expect(retained.has(route.at(-1)!)).toBe(true)
        expect(route.every(step => open.has(step))).toBe(true)
      }
      open = retained
    }
    lastRooms.add([...open][0]!)
  }
  expect(lastRooms.size).toBe(12)
})

test('an issued warning cannot be changed', () => {
  const warning = issueWarning(new Set(ground), ['G3'], 3, 0, 30)
  expect(() => (warning.closing as RoomId[]).push('G1')).toThrow()
})

test('impossible requests are refused', () => {
  expect(() => chooseClosingRooms(new Set(ground), ['G1'], 4)).toThrow()
  expect(() => chooseClosingRooms(new Set(ground), ['U1'], 3)).toThrow()
  expect(() => chooseClosingRooms(new Set<RoomId>(['G1', 'U3']), [], 1)).toThrow()
})

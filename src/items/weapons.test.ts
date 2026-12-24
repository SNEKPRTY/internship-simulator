import { expect, test } from 'bun:test'
import { barriersFor, internRadius, roomOf } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { dropItem, handOf, layItem, loseItem, takeItem } from './inventory.ts'
import { here, itemRound } from './item-round.ts'

const seeds = Array.from({ length: 200 }, (_, seed) => seed)
const begin = (seed: number) => startState(seed, 'normal', seededRandom(seed))

test('a weapon goes into the hand unless another weapon is there', () => {
  const { world, nia } = itemRound()
  takeItem(world, nia, layItem(world, 'heal', here))
  takeItem(world, nia, layItem(world, 'stapler', here))
  expect(handOf(nia)).toBe('stapler')
  loseItem(nia, 'heal')
  takeItem(world, nia, layItem(world, 'umbrella', here))
  expect(handOf(nia)).toBe('stapler')
})

test('the rounds go along with the pistol and the ammo, and stay with them when they are put down', () => {
  const { world, nia, state } = itemRound()
  takeItem(world, nia, layItem(world, 'pistol', here))
  takeItem(world, nia, layItem(world, 'ammo', here))
  expect(nia).toMatchObject({ loaded: 2, reserve: 3 })
  nia.loaded = 1
  const pistol = dropItem(world, nia, 'pistol')!
  expect(pistol.rounds).toBe(1)
  expect(nia.loaded).toBeUndefined()
  expect(nia.reserve).toBe(3)
  takeItem(world, state.interns.celeste, pistol)
  expect(state.interns.celeste.loaded).toBe(1)
})

test('every round has one of each weapon, with the ammo in another room than the pistol', () => {
  const pistolRooms = new Set<string>()
  for (const seed of seeds) {
    const { pickups, shelves = [] } = begin(seed)
    const inTheOpen = pickups.map(({ item }) => item).toSorted()
    expect(inTheOpen).toEqual(['heal', 'stapler', 'umbrella'])
    const [pistol, ...others] = shelves.filter(({ holds }) => holds === 'pistol')
    const ammo = shelves.find(({ holds }) => holds === 'ammo')
    expect(others).toEqual([])
    expect(ammo!.room).not.toBe(pistol!.room)
    pistolRooms.add(pistol!.room)
  }
  expect([...pistolRooms].toSorted()).toEqual(['G1', 'G2', 'G3', 'G4'])
})

test('weapons in the open can be reached and lie apart from everything else', () => {
  const { standing } = barriersFor(['G1', 'G2', 'G3', 'G4'])
  for (const seed of seeds) {
    const { pickups, shelves = [], interns, open } = begin(seed)
    for (const { id, item, position: { x, z }, position } of pickups) {
      if (item === 'heal') continue
      for (const box of standing) {
        const gap = Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ))
        expect(gap).toBeGreaterThan(internRadius)
      }
      expect(findPath(interns.nia.position, position, open)).toBeDefined()
      const nearby = [...pickups.filter(each => each.id !== id), ...shelves].filter(each => distance(each.position, position) < 1.5)
      expect(nearby).toEqual([])
      expect(roomOf(position)).toStartWith('G')
    }
  }
})

import { expect, test } from 'bun:test'
import { endFor } from '../round/contest.ts'
import { barriersFor, internRadius, roomOf } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { distance } from '../simulation/points.ts'
import { tickSeconds } from '../simulation/types.ts'
import { dropItem, giveItem, handOf, loseItem, takeItem } from './inventory.ts'
import { here, itemRound } from './item-round.ts'
import { itemRules, shelfPlaces } from './rules.ts'

test('picking up fills a slot, and the pickup leaves the room', () => {
  const { state, nia, press, lay, run } = itemRound()
  lay('radio', here)
  run(tickSeconds)
  expect(state.prompt).toMatchObject({ action: 'take', text: 'Take the radio' })
  press({ action: true })
  expect(nia.carrying).toEqual(['radio'])
  expect(state.pickups[0]!.takenBy).toBe('nia')
})

test('with full slots, one press swaps the item in the hand and leaves it in the room', () => {
  const { state, nia, press, lay, run } = itemRound()
  nia.carrying.push('radio', 'heal')
  nia.inHand = 'radio'
  lay('heal', here)
  run(tickSeconds)
  expect(state.prompt).toMatchObject({ action: 'swap', text: 'Swap your radio for the heal' })
  press({ action: true })
  expect(nia.carrying.toSorted()).toEqual(['heal', 'heal'])
  const onFloor = state.pickups.filter(({ takenBy }) => !takenBy)
  expect(onFloor).toMatchObject([{ item: 'radio' }])
})

test('holding the button swaps once, not back and forth', () => {
  const { nia, run, lay } = itemRound()
  nia.carrying.push('radio', 'radio')
  lay('heal', here)
  run(0.1)
  run(1, { action: true })
  expect(nia.carrying.toSorted()).toEqual(['heal', 'radio'])
})

test('a dropped item lies where anybody can take it', () => {
  const { state, nia, press } = itemRound()
  nia.carrying.push('heal')
  press({ drop: true })
  expect(nia.carrying).toEqual([])
  expect(state.pickups).toMatchObject([{ item: 'heal' }])
  expect(state.pickups[0]!.takenBy).toBeUndefined()
})

test('next moves the hand through what she carries', () => {
  const { nia, press } = itemRound()
  nia.carrying.push('heal', 'radio')
  expect(handOf(nia)).toBe('heal')
  press({ next: true })
  expect(handOf(nia)).toBe('radio')
  press({ next: true })
  expect(handOf(nia)).toBe('heal')
})

test('the hand never keeps an item that is gone', () => {
  const { nia, world } = itemRound()
  nia.carrying.push('radio', 'heal')
  nia.inHand = 'radio'
  expect(loseItem(nia, 'radio')).toBe(true)
  expect(handOf(nia)).toBe('heal')
  dropItem(world, nia)
  expect(handOf(nia)).toBeUndefined()
  expect(loseItem(nia, 'heal')).toBe(false)
})

test('nobody carries more than the slots allow', () => {
  const { world, state, lay } = itemRound()
  const { aaron } = state.interns
  for (const id of ['a', 'b', 'c']) lay('heal', aaron.position, id)
  expect(state.pickups.map(pickup => takeItem(world, aaron, pickup))).toEqual([true, true, false])
  expect(aaron.carrying).toHaveLength(itemRules.slots)
  expect(state.pickups[2]!.takenBy).toBeUndefined()
})

test('somebody else can take a pickup first, and Nia keeps what she has', () => {
  const { world, state, nia, lay, run } = itemRound()
  nia.carrying.push('radio', 'radio')
  lay('heal', here)
  run(tickSeconds)
  takeItem(world, state.interns.aaron, state.pickups[0]!)
  run(tickSeconds, { action: true })
  expect(nia.carrying).toEqual(['radio', 'radio'])
})

test('what somebody carried stays in the room when their round ends there, but leaves with an escape', () => {
  const { world, state, run } = itemRound()
  state.interns.aaron.carrying.push('heal')
  state.interns.celeste.carrying.push('radio')
  run(tickSeconds)
  endFor(world, 'aaron', 'dead')
  endFor(world, 'celeste', 'escaped')
  run(tickSeconds)
  expect(state.pickups.filter(({ takenBy }) => !takenBy).map(({ item }) => item)).toEqual(['heal'])
  expect(state.interns.aaron.carrying).toEqual([])
})

test('a search takes a moment and shows what the shelf really holds', () => {
  const { state, nia, place, run } = itemRound()
  const shelf = state.shelves!.find(each => each.holds)!
  const { holds } = shelf
  place('nia', shelf.position)
  run(0.1)
  expect(state.prompt).toMatchObject({ action: 'search' })
  expect(JSON.stringify(state.prompt)).not.toContain(holds!)
  run(itemRules.searchSeconds / 2, { action: true })
  expect(state.pickups).toEqual([])
  run(0.1)
  expect(nia.searchProgress).toBeUndefined()
  run(itemRules.searchSeconds + 0.1, { action: true })
  expect(state.pickups).toMatchObject([{ item: holds }])
  // Holding on must not take it too.
  expect(nia.carrying).toEqual([])
  expect(shelf.holds).toBeUndefined()
})

test('an empty shelf says so once and does not ask again', () => {
  const { state, place, run } = itemRound()
  const shelf = state.shelves!.find(each => !each.holds)!
  place('nia', shelf.position)
  run(0.1)
  run(itemRules.searchSeconds + 0.1, { action: true })
  expect(state.notices.at(-1)!.text).toContain('empty')
  run(0.5)
  expect(state.prompt).toBeUndefined()
})

const layout = (seed: number) => itemRound(seed).state.shelves!.map(({ holds }) => holds ?? '-').join()

test('the seed places the supplies, and different seeds place them differently', () => {
  expect(layout(4)).toBe(layout(4))
  expect(new Set([1, 2, 3, 4, 5, 6].map(layout)).size).toBeGreaterThan(2)
  expect(layout(4).split(',').filter(each => each !== '-').toSorted()).toEqual(itemRules.supplies.toSorted())
})

test('every shelf can be walked to', () => {
  const { state } = itemRound()
  const { standing } = barriersFor(state.open)
  for (const { position, room } of state.shelves!) {
    expect(roomOf(position)).toBe(room)
    expect(standing.some(box => position.x > box.minX - internRadius && position.x < box.maxX + internRadius
      && position.z > box.minZ - internRadius && position.z < box.maxZ + internRadius)).toBe(false)
    expect(findPath(here, position, state.open)).toBeDefined()
  }
})

test('a gift to somebody with full slots lies beside them instead of vanishing', () => {
  const { world, state, nia } = itemRound()
  const { celeste } = state.interns
  celeste.carrying.push('heal', 'heal')
  nia.carrying.push('radio')
  expect(giveItem(world, celeste, nia, 'heal')).toBe(true)
  expect(nia.carrying).toEqual(['radio', 'heal'])
  expect(giveItem(world, celeste, nia, 'heal')).toBe(false)
  expect(celeste.carrying).toEqual([])
  expect(state.pickups).toMatchObject([{ item: 'heal' }])
})

test('a pistol or ammo that changes hands keeps its rounds, also when it lands on the floor', () => {
  const { world, state, nia } = itemRound()
  const { celeste } = state.interns
  Object.assign(nia, { carrying: ['pistol', 'ammo'], loaded: 1, reserve: 3 })
  expect(giveItem(world, nia, celeste, 'pistol')).toBe(true)
  expect(giveItem(world, nia, celeste, 'ammo')).toBe(true)
  expect([celeste.loaded, celeste.reserve, nia.loaded, nia.reserve]).toEqual([1, 3, undefined, undefined])
  nia.carrying.push('heal', 'heal')
  celeste.loaded = 0
  expect(giveItem(world, celeste, nia, 'pistol')).toBe(false)
  expect(state.pickups.at(-1)).toMatchObject({ item: 'pistol', rounds: 0 })
  expect(celeste.loaded).toBeUndefined()
})

test('the long mailroom shelves can be searched from every place around them, and the find lands there', () => {
  for (const { name, position, alsoFrom = [] } of shelfPlaces.filter(each => each.alsoFrom))
    for (const spot of [position, ...alsoFrom]) {
      const { state, nia, place, run } = itemRound()
      place('nia', spot)
      const shelf = state.shelves!.find(each => each.name === name && each.position.x === position.x && each.position.z === position.z)!
      shelf.holds = 'radio'
      expect(findPath({ x: 20, z: 14.5 }, spot, state.open)?.at(-1)).toEqual(spot)
      run(tickSeconds)
      expect(state.prompt?.text).toBe(`Hold to search the ${name}`)
      run(itemRules.searchSeconds + 0.1, { action: true })
      expect(shelf.checkedBy).toEqual(['nia'])
      expect(distance(state.pickups[0]!.position, nia.position)).toBeLessThan(1)
    }
})

import { combatRules } from '../combat/rules.ts'
import { expect, test } from 'bun:test'
import { roomNames } from '../office/office.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput } from '../simulation/types.ts'
import { bearing, clock, readHud, sideOf } from './hud.ts'

const roundAt = (seconds: number) => {
  const round = createSimulation(7, 'before-warning')
  for (let tick = 0; tick < seconds * 60; tick++) round.step(idleInput)
  return round.state
}

test('a warning names the room, the time left and the next open room', () => {
  const state = roundAt(3.5)
  const hud = readHud(state)
  expect(hud.closing?.seconds).toBe(29)
  const closing = hud.rooms.filter(room => room.state === 'closing')
  expect(closing).toHaveLength(1)
  expect(hud.closing?.rooms).toBe(closing[0]!.name)
  if (hud.closing!.inside) expect(hud.rooms.find(room => room.isNext)?.state).toBe('open')
})

test('the hud keeps its own values when the round moves on', () => {
  const state = roundAt(3.5)
  const hud = readHud(state)
  const before = structuredClone(hud)
  state.interns.nia.position.x += 5
  expect(hud).toEqual(before)
})

test('directions turn with the camera', () => {
  const here = { x: 0, z: 0 }
  expect(sideOf(bearing(here, { x: 0, z: 5 }, 0))).toBe('ahead')
  // Looking along +Z, the right hand points along -X.
  expect(sideOf(bearing(here, { x: -5, z: 0 }, 0))).toBe('to your right')
  expect(sideOf(bearing(here, { x: 0, z: 5 }, Math.PI))).toBe('behind you')
})

test('the clock always has two second digits', () => expect([clock(45), clock(5), clock(65)]).toEqual(['0:45', '0:05', '1:05']))

test('the last safe circle shows, and standing outside it counts as gas', () => {
  const state = roundAt(1)
  const { nia } = state.interns
  state.open = [nia.room]
  const pocket = { room: nia.room, centre: { ...nia.position }, radius: 3, startRadius: 9, shrinksAt: state.now - 10, endsAt: state.now + 20.5 }
  state.pocket = pocket
  expect(readHud(state)).toMatchObject({ inGas: false, pocket: { isShrinking: true, seconds: 21 } })
  pocket.centre.x += 4
  expect(readHud(state).inGas).toBe(true)
})

test('the slots show what is carried, what is in the hand and what is free', () => {
  const state = roundAt(1)
  state.interns.nia.carrying.push('radio')
  expect(readHud(state).slots).toEqual([{ name: 'radio', isInHand: true }, { name: undefined, isInHand: false }])
  state.interns.nia.carrying.push('heal')
  state.interns.nia.inHand = 'heal'
  expect(readHud(state).slots.map(({ isInHand }) => isInHand)).toEqual([false, true])
})

test('the pistol shows its rounds only while it is in the hand', () => {
  const state = roundAt(1)
  const { nia } = state.interns
  expect(readHud(state).pistol).toBeUndefined()
  Object.assign(nia, { carrying: ['pistol', 'ammo'], inHand: 'pistol', loaded: 2, reserve: 3, isAiming: true })
  expect(readHud(state).pistol).toEqual({ loaded: 2, reserve: 3, isAiming: true, canReload: true, reloading: undefined })
  nia.reloadingUntil = state.now + combatRules.pistol.reloadSeconds / 2
  expect(readHud(state).pistol!.reloading).toBeCloseTo(0.5)
  expect(readHud(state).pistol!.canReload).toBe(false)
  Object.assign(nia, { reloadingUntil: undefined, loaded: combatRules.pistol.capacity })
  expect(readHud(state).pistol!.canReload).toBe(false)
  Object.assign(nia, { loaded: 0, reserve: 0 })
  expect(readHud(state).pistol!.canReload).toBe(false)
  nia.inHand = 'ammo'
  expect(readHud(state).pistol).toBeUndefined()
})

test('a blow shows who struck for a moment, in both directions', () => {
  const state = roundAt(1)
  const { nia, celeste } = state.interns
  nia.lastHit = { by: 'celeste', at: state.now, heavy: false }
  celeste.lastHit = { by: 'nia', at: state.now, heavy: true }
  expect(readHud(state)).toMatchObject({ hitBy: { id: 'celeste', from: celeste.position }, struck: { id: 'celeste' } })
  state.now += 5
  expect(readHud(state)).toMatchObject({ hitBy: undefined, struck: undefined })
})

test('only somebody who is looking at the player counts as watching', () => {
  const state = roundAt(1)
  const { nia, aaron } = state.interns
  for (const { id } of Object.values(state.interns)) if (id !== 'nia' && id !== 'aaron') state.interns[id].mood = 'unaware'
  aaron.position = { x: nia.position.x, z: nia.position.z - 1.8 }
  Object.assign(aaron, { mood: 'confirmed', facing: 0 })
  // Standing still would let the furniture between them hide her.
  nia.gait = 'walk'
  expect(readHud(state).watcher?.id).toBe('aaron')
  aaron.facing = Math.PI
  expect(readHud(state).watcher).toBeUndefined()
})

test('a shut room is a trap, and a finished round has no wake-up time', () => {
  const state = roundAt(1)
  const { nia } = state.interns
  nia.knockedOutUntil = state.now + 17
  expect(readHud(state)).toMatchObject({ isTrapped: false, knockedOutFor: 17 })
  nia.outcome = 'dead'
  state.open = state.open.filter(room => room !== nia.room)
  const hud = readHud(state)
  expect(hud.isTrapped).toBe(true)
  expect(hud.knockedOutFor).toBeUndefined()
})

test('somebody who fights the player stands out from one who only looks', () => {
  const state = roundAt(1)
  const { nia, aaron } = state.interns
  aaron.position = { x: nia.position.x, z: nia.position.z - 1.8 }
  Object.assign(aaron, { mood: 'confirmed', facing: 0 })
  nia.gait = 'walk'
  expect(readHud(state).watcher?.manner).toBe('watches')
  state.offer.partner = 'aaron'
  expect(readHud(state).watcher?.manner).toBe('helps')
  nia.lastHit = { by: 'aaron', at: state.now, heavy: false }
  expect(readHud(state).watcher?.manner).toBe('attacks')
  state.now += 10
  expect(readHud(state).watcher?.manner).toBe('helps')
})

test('the screen shows how long Nia has held her hands up', () => {
  const state = roundAt(1)
  expect(readHud(state).handsUp).toBeUndefined()
  state.interns.nia.surrender = { to: 'celeste', offers: 'leave', since: state.now }
  state.now += combatRules.surrender.waits / 2
  expect(readHud(state).handsUp).toBeCloseTo(0.5)
})

test('a swing that hits nobody says why for a moment, unless a later one landed', () => {
  const state = roundAt(1)
  const { nia, celeste } = state.interns
  nia.lastMiss = { at: state.now, why: 'out of reach' }
  expect(readHud(state).missed).toBe('out of reach')
  celeste.lastHit = { by: 'nia', at: state.now + 0.1, heavy: false }
  expect(readHud(state).missed).toBeUndefined()
  celeste.lastHit = undefined
  state.now += 2
  expect(readHud(state).missed).toBeUndefined()
})

test('an evade that worked replaces an older hit on the screen for a moment', () => {
  const state = roundAt(1)
  const { nia, celeste } = state.interns
  celeste.lastHit = { by: 'nia', at: state.now - 0.2, heavy: false }
  nia.lastHit = { by: 'celeste', at: state.now - 0.3, heavy: false }
  nia.lastEvade = { at: state.now }
  expect(readHud(state).hasEvaded).toBe(true)
  nia.lastHit = { by: 'celeste', at: state.now + 0.1, heavy: false }
  expect(readHud(state).hasEvaded).toBe(false)
  nia.lastHit = undefined
  state.now += 2
  expect(readHud(state).hasEvaded).toBe(false)
})

test('nobody counts as fighting Nia while they yield, or after peace is made', () => {
  const state = roundAt(1)
  const { nia, marisol } = state.interns
  marisol.position = { x: nia.position.x, z: nia.position.z - 1.8 }
  Object.assign(marisol, { mood: 'confirmed', facing: 0 })
  nia.gait = 'walk'
  marisol.lastHit = { by: 'nia', at: state.now, heavy: false }
  expect(readHud(state).watcher?.manner).toBe('attacks')
  marisol.surrender = { to: 'nia', offers: 'leave', since: state.now }
  expect(readHud(state).watcher?.manner).toBe('watches')
  marisol.surrender = undefined
  marisol.madeUpWithNiaAt = state.now
  expect(readHud(state).watcher?.manner).toBe('watches')
  // A new blow ends the peace.
  nia.lastHit = { by: 'marisol', at: state.now + 0.5, heavy: false }
  state.now += 1
  expect(readHud(state).watcher?.manner).toBe('attacks')
})

test('a demand shows what to put down and how long is left', () => {
  const state = roundAt(1)
  const { nia } = state.interns
  nia.carrying.push('heal', 'radio')
  nia.inHand = 'radio'
  state.demand = { by: 'celeste', item: 'heal', isGiven: false, askedAt: state.now, until: state.now + 6 }
  state.now += 1.5
  expect(readHud(state).demand).toEqual({ by: 'celeste', item: 'heal', isInHand: false, isGiven: false, seconds: 5, passed: expect.closeTo(0.25) })
})

test('a shelf that Nia searched herself shows no lack of signs', () => {
  const state = roundAt(1)
  const shelf = state.shelves![0]!
  state.reading = { thing: shelf.id, kind: 'shelf', position: shelf.position, text: 'No sign.' }
  expect(readHud(state).reading?.isFresh).toBe(false)
  shelf.checkedBy.push('nia')
  expect(readHud(state).reading).toBeUndefined()
  state.reading.secondsAgo = 3
  expect(readHud(state).reading?.isFresh).toBe(true)
})

test('the warning says which floor the closing rooms are on, and how many there are', () => {
  const state = roundAt(1)
  state.warning = { closing: ['B2', 'G2'], retained: ['G1', 'G3', 'G4'], routes: {}, issuedAt: 0, sealsAt: state.now + 30 }
  expect(readHud(state).closing).toMatchObject({ isOne: false, rooms: `${roomNames.B2} (basement) and ${roomNames.G2}` })
  state.interns.nia.room = 'G2'
  state.warning = { ...state.warning, routes: { G2: ['G2', 'G1', 'U1'] } }
  expect(readHud(state).closing).toMatchObject({ inside: true, next: roomNames.G1, final: `${roomNames.U1} (upper floor)` })
  state.warning = { ...state.warning, closing: ['G2'] }
  expect(readHud(state).closing).toMatchObject({ isOne: true, rooms: roomNames.G2 })
})

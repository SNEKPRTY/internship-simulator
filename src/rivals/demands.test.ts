import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepCombat } from '../combat/combat.ts'
import { dropItem } from '../items/inventory.ts'
import { distance } from '../simulation/points.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Item } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { demandRules } from './demands.ts'
import { mindOf } from './mind.ts'
import { temperaments } from './temperaments.ts'
import { stepRivals } from './rivals.ts'

/** The first room has sealed, and Celeste is following Nia through the lobby. */
function followed(carrying: Item[] = [], seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  Object.assign(state, { pickups: [], shelves: [], now: 95, open: ['G1', 'G2', 'G3'] })
  const { nia, celeste, ...others } = state.interns
  for (const other of Object.values(others)) other.outcome = 'incapacitated'
  Object.assign(nia, { position: { x: 11.5, z: 6 }, carrying })
  Object.assign(celeste, { position: { x: 11.5, z: 1 }, facing: 0, carrying: [] })
  for (const intern of [nia, celeste]) intern.room = roomOf(intern.position)
  return { state, random, events: mitt<GameEvents>() }
}

function run(world: World, seconds: number, isDone: () => boolean = () => false) {
  for (let tick = 0; tick < Math.round(seconds / tickSeconds) && !isDone(); tick++) {
    stepRivals(world, idleInput, tickSeconds)
    stepCombat(world, idleInput, tickSeconds)
    world.state.now += tickSeconds
  }
}
const said = (world: World, line: RegExp) => world.state.notices.some(({ text }) => line.test(text))
const latest = demandRules.comesAfterSeal[1] + 8

test('Celeste demands the heal that Nia holds, and only fights when she is ignored', () => {
  const world = followed(['heal'])
  const swings: number[] = []
  world.events.on('swing', () => swings.push(world.state.now))
  run(world, latest, () => said(world, /put that heal down/i))
  expect(said(world, /put that heal down/i)).toBe(true)
  const askedAt = world.state.now
  expect(world.state.demand).toMatchObject({ by: 'celeste', item: 'heal' })
  expect(world.state.demand!.until - askedAt).toBeCloseTo(demandRules.waits, 1)
  run(world, 20, () => swings.length > 0)
  expect(world.state.demand).toBeUndefined()
  expect(swings[0]! - askedAt).toBeGreaterThan(demandRules.waits)
})

test('Celeste takes what Nia puts down and leaves her alone', () => {
  const world = followed(['heal'])
  let swings = 0
  world.events.on('swing', () => swings++)
  run(world, latest, () => said(world, /put that heal down/i))
  dropItem(world, world.state.interns.nia)
  run(world, 20)
  expect(world.state.interns.celeste.carrying).toEqual(['heal'])
  expect(swings).toBe(0)
})

test('Celeste wants the room from somebody with empty hands, and is content when they go', () => {
  const world = followed()
  let swings = 0
  world.events.on('swing', () => swings++)
  run(world, latest, () => said(world, /this room is mine/i))
  expect(said(world, /this room is mine/i)).toBe(true)
  Object.assign(world.state.interns.nia, { position: { x: 6, z: 20.5 }, room: 'G3' })
  run(world, 15)
  expect(swings).toBe(0)
})

test('nobody makes demands before the first room has sealed, or of somebody they trust', () => {
  const early = followed()
  Object.assign(early.state, { open: ['G1', 'G2', 'G3', 'G4'] })
  run(early, latest)
  expect(said(early, /mine/i)).toBe(false)
  const friends = followed()
  friends.state.interns.celeste.regards = { nia: 'trusts' }
  run(friends, latest)
  expect(said(friends, /mine/i)).toBe(false)
})

test('Celeste makes one demand for each room that seals', () => {
  const world = followed()
  run(world, latest, () => said(world, /this room is mine/i))
  Object.assign(world.state.interns.nia, { position: { x: 6, z: 20.5 }, room: 'G3' })
  run(world, 5)
  Object.assign(world.state.interns.nia, { position: { x: 11.5, z: 6 }, room: 'G1' })
  world.state.notices.length = 0
  run(world, 60)
  expect(said(world, /mine/i)).toBe(false)
})

test('somebody who ignores the demand is hurt, but not knocked out over it', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const world = followed(['heal'], seed)
    run(world, latest + 20)
    expect(said(world, /that was your warning/i)).toBe(true)
    expect(world.state.interns.nia.health).toBeLessThan(100)
    expect(world.state.interns.nia.knockedOutUntil).toBeUndefined()
  }
})

test('a rival who turns on Nia says why, and gives her a moment before the first blow', () => {
  const world = followed()
  world.state.interns.celeste.regards = { nia: 'blames' }
  const swings: number[] = []
  world.events.on('swing', () => swings.push(world.state.now))
  run(world, 10, () => said(world, /haven.t forgotten/i))
  const saidAt = world.state.now
  run(world, 10, () => swings.length > 0)
  expect(swings[0]! - saidAt).toBeGreaterThan(1)
})

test('nobody strikes right after a scene', () => {
  const world = followed()
  const { celeste, nia } = world.state.interns
  celeste.regards = { nia: 'blames' }
  nia.position = { x: 11.5, z: 2.2 }
  run(world, 6, () => world.state.now > 99)
  const swings: number[] = []
  world.events.on('swing', () => swings.push(world.state.now))
  world.state.scenes = { waiting: [], played: ['handoff'] }
  const endedAt = world.state.now
  run(world, 10, () => swings.length > 0)
  expect(swings[0]! - endedAt).toBeGreaterThan(1.4)
})

test('putting down one of two radios answers the demand', () => {
  const world = followed(['radio', 'radio'])
  let swings = 0
  world.events.on('swing', () => swings++)
  run(world, latest, () => said(world, /put that radio down/i))
  dropItem(world, world.state.interns.nia)
  run(world, 20)
  expect(said(world, /smart/i)).toBe(true)
  expect(swings).toBe(0)
})

test('talking about the offer or earning her trust ends a demand', () => {
  for (const makeUp of [
    ({ state }: World) => void (state.offer.state = 'open'),
    ({ state }: World) => void (state.interns.celeste.regards = { nia: 'trusts' }),
  ]) {
    for (const wait of [1, demandRules.waits + 0.2]) {
      const world = followed()
      run(world, latest, () => said(world, /this room is mine/i))
      run(world, wait)
      makeUp(world)
      let swings = 0
      world.events.on('swing', () => swings++)
      run(world, 1)
      world.state.offer.state = 'resolved'
      run(world, 15)
      expect(swings).toBe(0)
    }
  }
})

test('a moment with only one line can come twice in a row', () => {
  const world = followed()
  const { celeste } = world.state.interns
  const [only, ...others] = temperaments.celeste.lines.avenges
  expect(others).toEqual([])
  celeste.regards = { nia: 'blames' }
  mindOf(celeste, world.state.now).lastLine = only
  run(world, 10, () => world.state.notices.some(({ kind }) => kind === 'speech'))
  expect(world.state.notices.filter(({ kind }) => kind === 'speech').map(({ text }) => text)).toEqual([only!])
})

test('after the warning, a Nia who does not strike back has time to recover', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const world = followed(['heal'], seed)
    run(world, latest + 20, () => said(world, /that was your warning/i))
    expect(said(world, /that was your warning/i)).toBe(true)
    let blows = 0
    world.events.on('hit', ({ intern }) => { if (intern === 'nia') blows++ })
    run(world, 100)
    expect(blows).toBe(0)
  }
})

test('the screen knows when Nia has put the item down, although Celeste has not seen it', () => {
  const world = followed(['heal', 'radio'])
  world.state.interns.nia.inHand = 'heal'
  run(world, latest, () => said(world, /put that heal down/i))
  run(world, tickSeconds)
  expect(world.state.demand).toMatchObject({ item: 'heal', isGiven: false })
  Object.assign(world.state.interns.nia, { position: { x: 6, z: 20.5 }, room: 'G3' })
  dropItem(world, world.state.interns.nia)
  run(world, 0.5)
  expect(world.state.demand).toMatchObject({ item: 'heal', isGiven: true })
})

/** The long shift after its quiet start, with every room still open and Celeste two rooms away from Nia. */
function longOpening(now: number, seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'whole-office', random)
  Object.assign(state, { pickups: [], shelves: [], now })
  const { nia, celeste, ...others } = state.interns
  for (const other of Object.values(others)) other.outcome = 'incapacitated'
  Object.assign(nia, { position: { x: 6, z: 20.5 }, carrying: [] })
  Object.assign(celeste, { position: { x: 23, z: 2 }, carrying: [] })
  for (const intern of [nia, celeste]) intern.room = roomOf(intern.position)
  return { state, random, events: mitt<GameEvents>() }
}

test('in a long opening Celeste comes looking for Nia after three minutes, and asks once', () => {
  const world = longOpening(demandRules.seeksFrom - 40)
  run(world, 39)
  expect(said(world, /mine/i)).toBe(false)
  Object.assign(world.state.interns.nia, { position: { x: 6, z: 20.5 }, room: 'G3' })
  Object.assign(world.state.interns.celeste, { position: { x: 83, z: 2 }, room: roomOf({ x: 83, z: 2 }) })
  mindOf(world.state.interns.celeste, world.state.now).contacts.clear()
  run(world, 90, () => said(world, /this room is mine/i))
  expect(said(world, /this room is mine/i)).toBe(true)
  Object.assign(world.state.interns.nia, { position: { x: 23, z: 20 }, room: roomOf({ x: 23, z: 20 }) })
  run(world, 5)
  world.state.notices.length = 0
  run(world, 90)
  expect(said(world, /mine/i)).toBe(false)
})

test('Celeste does not come looking for somebody she trusts, or while the offer is open', () => {
  const friends = longOpening(demandRules.seeksFrom)
  friends.state.interns.celeste.regards = { nia: 'trusts' }
  run(friends, 90)
  expect(said(friends, /mine/i)).toBe(false)
  const talking = longOpening(demandRules.seeksFrom)
  talking.state.offer.state = 'open'
  run(talking, 90)
  expect(said(talking, /mine/i)).toBe(false)
})

test('ignoring the demand in the opening costs one blow, and then Celeste leaves Nia alone for minutes', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const world = longOpening(demandRules.seeksFrom, seed)
    run(world, 120, () => said(world, /that was your warning/i))
    expect(said(world, /that was your warning/i)).toBe(true)
    const { nia } = world.state.interns
    const { health } = nia
    expect(health).toBeLessThan(100)
    expect(health).toBeGreaterThan(80)
    run(world, 120)
    expect(nia.health).toBe(health)
  }
})

test('the warning blow is never a shot, and nothing that happened before the time was up counts as one', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const world = longOpening(demandRules.seeksFrom, seed)
    const { nia, celeste } = world.state.interns
    Object.assign(celeste, { carrying: ['pistol'], loaded: 6, reserve: 0 })
    let shots = 0
    let blows = 0
    world.events.on('shot', () => { shots++ })
    world.events.on('hit', ({ by }) => { if (by === 'celeste') blows++ })
    let isHurt = false
    run(world, 120, () => {
      if (world.state.demand && !isHurt) {
        isHurt = true
        nia.health = 97
      }
      return said(world, /that was your warning/i)
    })
    expect([shots, blows]).toEqual([0, 1])
  }
})

test('Celeste looks around where she last heard of Nia instead of running back and forth', () => {
  const world = longOpening(demandRules.seeksFrom)
  const { nia, celeste } = world.state.interns
  let [turns, before, way] = [0, { ...celeste.position }, { x: 0, z: 0 }]
  run(world, demandRules.seeksFor, () => {
    // Nia is always somewhere else by the time that Celeste comes.
    if (distance(celeste.position, nia.position) < 9) Object.assign(nia, { position: nia.position.x < 10 ? { x: 23, z: 20 } : { x: 6, z: 20.5 } })
    nia.room = roomOf(nia.position)
    const step = { x: celeste.position.x - before.x, z: celeste.position.z - before.z }
    before = { ...celeste.position }
    if (Math.hypot(step.x, step.z) > 0.005) {
      if (step.x * way.x + step.z * way.z < 0) turns++
      way = step
    }
    return false
  })
  expect(turns).toBeLessThan(12)
})

test('Celeste walks up to where Nia is, also when something hides Nia from a few metres off', () => {
  const world = longOpening(demandRules.seeksFrom)
  Object.assign(world.state.interns.nia, { position: { x: 20, z: 11.4 }, room: 'G2' })
  Object.assign(world.state.interns.celeste, { position: { x: 15.5, z: 5.4 }, room: 'G2' })
  run(world, 60, () => said(world, /this room is mine/i))
  expect(said(world, /this room is mine/i)).toBe(true)
})

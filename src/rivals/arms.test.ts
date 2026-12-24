import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { combatRules, stepCombat } from '../combat/combat.ts'
import { roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { armRules } from './arms.ts'
import { stepRivals } from './rivals.ts'

/** Only the named interns take part, in an office without supplies. */
function stage(places: Partial<Record<InternId, Point>>, seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  Object.assign(state, { pickups: [], shelves: [], now: 20 })
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    if (place) Object.assign(intern, { position: { ...place }, room: roomOf(place) })
    else intern.outcome = 'incapacitated'
  }
  return { state, random, events: mitt<GameEvents>() }
}

function run(world: World, seconds: number, each: () => void = () => undefined) {
  for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
    stepRivals(world, idleInput, tickSeconds)
    stepCombat(world, idleInput, tickSeconds)
    world.state.now += tickSeconds
    each()
  }
}

/** Celeste and Nia face each other across the lobby, and Celeste blames her. */
function standoff(seed?: number, metres = 6) {
  const world = stage({ celeste: { x: 11.5, z: 1 }, nia: { x: 11.5, z: 1 + metres } }, seed)
  const { celeste, nia } = world.state.interns
  celeste.regards = { nia: 'blames' }
  Object.assign(celeste, { carrying: ['pistol'], inHand: 'pistol', loaded: 3, facing: 0 })
  return { world, celeste, nia }
}

test('a rival takes a weapon they come across, and holds it', () => {
  const world = stage({ celeste: { x: 7, z: 1 } })
  world.state.pickups = [{ id: 'umbrella-1', item: 'umbrella', position: { x: 8, z: 3 } }]
  world.state.interns.celeste.facing = 0
  run(world, 15)
  expect(world.state.interns.celeste.carrying).toEqual(['umbrella'])
  expect(world.state.interns.celeste.inHand).toBe('umbrella')
})

test('Celeste swaps a stapler for a pistol, even with full pockets', () => {
  const world = stage({ celeste: { x: 7, z: 1 } })
  const { celeste } = world.state.interns
  world.state.pickups = [{ id: 'pistol-1', item: 'pistol', position: { x: 8, z: 3 }, rounds: 2 }]
  Object.assign(celeste, { carrying: ['heal', 'stapler'], inHand: 'stapler', facing: 0 })
  run(world, 15)
  expect(celeste.carrying).toEqual(['heal', 'pistol'])
  expect(celeste).toMatchObject({ inHand: 'pistol', loaded: 2 })
  expect(world.state.pickups.filter(({ item, takenBy }) => item === 'stapler' && !takenBy)).toHaveLength(1)
})

test('Aaron leaves a pistol where it is', () => {
  const world = stage({ aaron: { x: 7, z: 1 } })
  world.state.pickups = [{ id: 'pistol-1', item: 'pistol', position: { x: 8, z: 3 }, rounds: 2 }]
  world.state.interns.aaron.facing = 0
  run(world, 15)
  expect(world.state.interns.aaron.carrying).toEqual([])
})

test('a rival with an umbrella strikes from further away', () => {
  const { world, celeste, nia } = standoff(5, 3)
  Object.assign(celeste, { carrying: ['umbrella'], inHand: 'umbrella', loaded: undefined })
  const from: number[] = []
  world.events.on('swing', ({ intern }) => { if (intern === 'celeste') from.push(distance(celeste.position, nia.position)) })
  run(world, 5)
  expect(from[0]).toBeGreaterThan(combatRules.light.reach)
})

test('a rival aims in plain sight for at least a second before every shot', () => {
  const { world, celeste, nia } = standoff()
  let raised: number | undefined
  const waits: number[] = []
  world.events.on('shot', () => {
    waits.push(world.state.now - raised!)
    raised = undefined
    nia.health = 100
  })
  run(world, 8, () => { raised = celeste.isAiming ? raised ?? world.state.now : undefined })
  expect(waits.length).toBeGreaterThan(0)
  for (const wait of waits) expect(wait).toBeGreaterThanOrEqual(1)
})

/** How many of the shots in many short standoffs hit. */
function hitShare(metres: number): number {
  let [shots, hits] = [0, 0]
  for (let seed = 1; seed <= 40; seed++) {
    const { world, nia } = standoff(seed, metres)
    world.events.on('shot', ({ hit }) => {
      shots++
      if (hit) hits++
      nia.health = 100
    })
    run(world, 5)
  }
  expect(shots).toBeGreaterThan(30)
  return hits / shots
}

test('some shots miss, and more of them from far away', () => {
  const [near, far] = [hitShare(3), hitShare(6)]
  expect(near).toBeLessThan(0.95)
  expect(far).toBeGreaterThan(0.1)
  expect(far).toBeLessThan(near - 0.1)
}, 30_000)

test('nobody shoots somebody dead whom they have never beaten', () => {
  const { world, nia } = standoff()
  nia.health = combatRules.pistol.damage
  let shots = 0
  world.events.on('shot', () => shots++)
  run(world, 6)
  expect(shots).toBe(0)
  expect(nia.outcome).toBeUndefined()
})

test('a rival lowers the pistol once nobody is in sight', () => {
  const { world, celeste, nia } = standoff()
  run(world, 1.5)
  expect(celeste.isAiming).toBe(true)
  Object.assign(nia, { position: { x: 1, z: 23 }, room: 'G3' })
  run(world, 0.5)
  expect(celeste.isAiming).toBeUndefined()
})

test('a rival with an empty pistol loads it from the rounds they carry', () => {
  const { world, celeste } = standoff()
  Object.assign(celeste, { carrying: ['pistol', 'ammo'], loaded: 0, reserve: 3 })
  run(world, 3)
  expect(celeste.loaded).toBeGreaterThan(0)
  expect(armRules.aimsFor[0]).toBeGreaterThanOrEqual(1)
})

test('nobody shoots while somebody they trust stands first in the line', () => {
  const { world, celeste, nia } = standoff()
  const { aaron } = world.state.interns
  aaron.outcome = undefined
  let shots = 0
  world.events.on('shot', () => shots++)
  const between = () => Object.assign(aaron, { position: { x: (celeste.position.x + nia.position.x) / 2, z: (celeste.position.z + nia.position.z) / 2 }, room: 'G1' })
  celeste.regards = { nia: 'blames', aaron: 'trusts' }
  between()
  run(world, 6, between)
  expect([shots, aaron.health]).toEqual([0, 100])
})

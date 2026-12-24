import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { isBusy, stagger } from '../combat/fighters.ts'
import { stepPlayer } from '../player/player.ts'
import { stepRivals } from '../rivals/rivals.ts'
import { barriersFor, keepClear, roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { beginVault, liftAt, stepVault, vaultRules } from './vault.ts'

const south = { x: 0, z: 1 }
const north = { x: 0, z: -1 }

function round(places: Partial<Record<InternId, Point>>) {
  const random = seededRandom(3)
  const world: World = { state: startState(3, 'normal', random), random, events: mitt<GameEvents>() }
  const { state } = world
  state.pickups = []
  state.shelves = []
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    if (place) Object.assign(intern, { position: { ...place }, room: roomOf(place) })
    else intern.outcome = 'escaped'
  }
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      for (const step of [stepPlayer, stepRivals, stepVault]) step(world, { ...idleInput, ...input }, tickSeconds)
      state.now += tickSeconds
    }
  }
  return { world, state, run }
}
const isClear = (at: Point, world: World) => distance(at, keepClear(at, barriersFor(world.state))) < 0.01

test('facing a low obstacle shows the way over it and where it ends, before anything happens', () => {
  const { world, state, run } = round({ nia: { x: 4.2, z: 4.5 } })
  run(tickSeconds, { look: south })
  expect(state.prompt).toMatchObject({ action: 'vault', text: 'Vault the gate. The landing is loud.' })
  expect(state.vaultLanding!.z).toBeGreaterThan(5.4)
  expect(isClear(state.vaultLanding!, world)).toBe(true)
  run(tickSeconds, { look: north })
  expect(state.prompt).toBeUndefined()
  expect(state.vaultLanding).toBeUndefined()
})

test('one press carries Nia over the gate or the counter, to the landing that was shown', () => {
  for (const [from, look] of [[{ x: 4.2, z: 4.5 }, south], [{ x: 6, z: 18 }, north]] as const) {
    const { world, state, run } = round({ nia: from })
    run(tickSeconds * 2, { look })
    const landing = state.vaultLanding!
    run(tickSeconds, { look, action: true })
    run(vaultRules.seconds / 2, { look, move: { x: 1, z: 0 } })
    expect(isBusy(world, state.interns.nia)).toBe(true)
    run(vaultRules.seconds, { look })
    expect(state.interns.nia.vault).toBeUndefined()
    expect(distance(state.interns.nia.position, landing)).toBeLessThan(0.01)
  }
})

test('nobody vaults from out of reach, through a tall thing or with a body to finish', () => {
  const { world, state } = round({ nia: { x: 4.2, z: 2.5 } })
  const { nia } = state.interns
  expect(beginVault(world, nia, south)).toBe(false)
  nia.position = { x: 4.2, z: 4.5 }
  nia.finishing = { target: 'aaron', kind: 'kill', endsAt: 5 }
  expect(beginVault(world, nia, south)).toBe(false)
  nia.finishing = undefined
  nia.knockedOutUntil = 9
  expect(beginVault(world, nia, south)).toBe(false)
})

test('a hit in the air never leaves anybody inside the obstacle', () => {
  const { world, state, run } = round({ nia: { x: 6, z: 18 } })
  const { nia } = state.interns
  expect(beginVault(world, nia, north)).toBe(true)
  run(vaultRules.seconds / 2)
  stagger(world, nia, 0.3, true)
  nia.knockedOutUntil = 99
  run(vaultRules.seconds)
  expect(isClear(nia.position, world)).toBe(true)
  expect(nia.vault).toBeUndefined()
})

test('a rival hears the landing nearby and looks for it', () => {
  const { world, state, run } = round({ nia: { x: 4.2, z: 4.5 }, marisol: { x: 7, z: 2 } })
  state.interns.marisol.facing = Math.PI
  const moods: string[] = []
  world.events.on('mood', ({ intern, to }) => { if (intern === 'marisol') moods.push(to) })
  run(tickSeconds)
  beginVault(world, state.interns.nia, south)
  run(vaultRules.seconds + 0.1)
  expect(moods).toContain('attention')
})

test('the body rises over the obstacle and comes back down', () => {
  const vault = { from: { x: 0, z: 0 }, to: { x: 0, z: 1 }, startedAt: 10, endsAt: 10.6 }
  expect(liftAt(vault, 10)).toBeCloseTo(0)
  expect(liftAt(vault, 10.3)).toBeGreaterThan(0.5)
  expect(liftAt(vault, 10.6)).toBeCloseTo(0)
  expect(liftAt(undefined, 10)).toBe(0)
})

test('a rival who sprints after somebody vaults what stands between them', () => {
  const { world, state, run } = round({ nia: { x: 6, z: 19.8 }, celeste: { x: 6, z: 14.5 } })
  const { celeste, nia } = state.interns
  celeste.facing = 0
  state.open = ['G1', 'G3', 'G4']
  celeste.regards = { nia: 'blames' }
  nia.health = 40
  const vaulted: InternId[] = []
  world.events.on('vault', ({ intern, hasLanded }) => { if (hasLanded) vaulted.push(intern) })
  // Somebody who stands still is hidden by the counter.
  run(4, { move: { x: -0.4, z: 0 } })
  expect(vaulted).toContain('celeste')
})

import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepCombat, surrender } from '../combat/combat.ts'
import { distance } from '../simulation/points.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { mindOf } from './mind.ts'
import { stepRivals } from './rivals.ts'

const seeds = Array.from({ length: 16 }, (_, index) => index + 1)

function stage(places: Partial<Record<InternId, Point>>, seed: number): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  Object.assign(state, { pickups: [], shelves: [], open: ['G2', 'G3', 'G4'] })
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    if (!place) intern.outcome = 'incapacitated'
    intern.position = { ...(place ?? { x: 1, z: 1 }) }
    intern.room = roomOf(intern.position)
  }
  return { state, random, events: mitt<GameEvents>() }
}
function run(world: World, seconds: number, each: () => void = () => undefined) {
  for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
    each()
    stepRivals(world, idleInput, tickSeconds)
    stepCombat(world, idleInput, tickSeconds)
    world.state.now += tickSeconds
  }
}
const heard = ({ state }: World, words: RegExp) => state.notices.some(({ kind, text }) => kind === 'speech' && words.test(text))
const heardOf = ({ state }: World, words: RegExp) => state.notices.some(({ text }) => words.test(text))
const facing = { north: Math.PI, south: 0 }

/** Nia has just hit a rival who is badly hurt and stands in front of her. */
const cornered = (id: 'celeste' | 'aaron' | 'marisol', seed: number, health = 20, carrying: 'heal'[] = []) => {
  const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 14.5 } }, seed)
  const { [id]: rival } = world.state.interns
  rival.facing = facing.south
  run(world, 1, () => Object.assign(rival, { position: { x: 16, z: 13 }, facing: facing.south }))
  Object.assign(rival, { health, carrying: [...carrying], lastHit: { by: 'nia', at: world.state.now, heavy: false } })
  world.events.emit('hit', { intern: id, by: 'nia', damage: 14 })
  run(world, 0.2)
  return world
}
const yieldsOf = (id: 'celeste' | 'aaron' | 'marisol') =>
  seeds.filter(seed => cornered(id, seed).state.interns[id].surrender?.to === 'nia').length

test('Aaron yields far more often than Celeste, who sometimes does', () => {
  expect(yieldsOf('aaron')).toBeGreaterThan(yieldsOf('celeste') + 3)
  expect(yieldsOf('celeste')).toBeGreaterThan(0)
})

test('nobody yields while they are in good health', () => {
  expect(seeds.every(seed => !cornered('aaron', seed, 80).state.interns.aaron.surrender)).toBe(true)
})

test('somebody who yields says so and offers the heal they really carry', () => {
  const world = seeds.map(seed => cornered('aaron', seed, 20, ['heal'])).find(({ state }) => state.interns.aaron.surrender)!
  expect(world.state.interns.aaron.surrender?.offers).toBe('heal')
  expect(heard(world, /^Aaron: /)).toBe(true)
})

/** Nia yields to a rival while somebody watches. */
const niaYields = (id: 'celeste' | 'marisol', seed: number, carrying: 'heal'[] = []) => {
  const world = stage({ [id]: { x: 16, z: 14.5 }, nia: { x: 16, z: 13 }, aaron: { x: 16, z: 18 } }, seed)
  const { nia, aaron, [id]: rival } = world.state.interns
  const hold = () => {
    Object.assign(rival, { position: { x: 16, z: 14.5 }, facing: facing.north })
    Object.assign(aaron, { position: { x: 17, z: 18 }, facing: facing.north })
  }
  run(world, 1, hold)
  Object.assign(nia, { health: 20, carrying: [...carrying] })
  expect(surrender(world, nia, rival, carrying[0] ?? 'leave')).toBe(true)
  const stages: string[] = []
  world.events.on('surrender', event => stages.push(event.stage))
  run(world, 2.5, hold)
  return { world, isAccepted: stages.includes('accepted') }
}

test('Celeste mostly takes a heal and lets Nia go, but is hard to move with nothing', () => {
  const count = (carrying: 'heal'[]) => seeds.filter(seed => niaYields('celeste', seed, carrying).isAccepted).length
  expect(count(['heal'])).toBeGreaterThan(seeds.length * 0.6)
  expect(count([])).toBeLessThan(seeds.length * 0.7)
})

test('a rival who accepted takes the item and leaves Nia alone for a while', () => {
  const { world } = seeds.map(seed => niaYields('celeste', seed, ['heal'])).find(({ isAccepted }) => isAccepted)!
  const { nia, celeste } = world.state.interns
  expect([nia.carrying, celeste.carrying]).toEqual([[], ['heal']])
  run(world, 10)
  expect(nia.health).toBe(20)
})

test('a witness trusts the next truce from somebody who showed mercy', () => {
  const { world } = seeds.map(seed => niaYields('marisol', seed)).find(({ isAccepted }) => isAccepted)!
  expect(mindOf(world.state.interns.aaron, world.state.now).merciful.has('marisol')).toBe(true)
})

test('hitting somebody with their hands up makes a threat of Nia in the eyes of whoever saw it', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 16, z: 14.5 }, celeste: { x: 17, z: 18 } }, 1)
  const { celeste } = world.state.interns
  const hold = () => Object.assign(celeste, { position: { x: 17, z: 18 }, facing: facing.north })
  run(world, 1, hold)
  world.events.emit('surrender', { intern: 'marisol', to: 'nia', offers: 'leave', stage: 'refused' })
  run(world, tickSeconds, hold)
  expect(mindOf(celeste, world.state.now).aggressors.has('nia')).toBe(true)
})

test('somebody who was let go gets away from the other', () => {
  const world = seeds.map(seed => cornered('marisol', seed)).find(({ state }) => state.interns.marisol.surrender)!
  const { marisol, nia } = world.state.interns
  marisol.surrender = undefined
  world.events.emit('surrender', { intern: 'marisol', to: 'nia', offers: 'leave', stage: 'accepted' })
  run(world, 5)
  expect(distance(marisol.position, nia.position)).toBeGreaterThan(5)
})

test('a rival who accepts a surrender leaves Nia alone, whatever came before it', () => {
  let accepted = 0
  for (const id of ['celeste', 'marisol', 'aaron'] as const)
    for (const seed of seeds) {
      const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 14.5 } }, seed)
      const { nia, [id]: rival } = world.state.interns
      rival.facing = facing.south
      run(world, 1, () => Object.assign(rival, { position: { x: 16, z: 13 }, facing: facing.south }))
      // An old score to settle, and a room that seals soon after.
      mindOf(rival, world.state.now).grudges.set('nia', world.state.now + 60)
      Object.assign(nia, { health: 25, carrying: ['heal'] })
      let isLetGo = false
      let blows = 0
      world.events.on('surrender', ({ intern, stage: now }) => { if (intern === 'nia' && now === 'accepted') isLetGo = true })
      world.events.on('hit', ({ intern }) => { if (intern === 'nia' && isLetGo) blows++ })
      surrender(world, nia, rival, 'heal')
      run(world, 3)
      if (!isLetGo) continue
      accepted++
      world.state.open = ['G2', 'G3']
      run(world, 10)
      expect(blows).toBe(0)
    }
  expect(accepted).toBeGreaterThan(20)
})

test.each(['let go', 'was let go by'] as const)('Celeste fights Aaron without hitting Nia, whom she %s, when Nia stands nearer', how => {
  let blows = 0
  for (const seed of seeds) {
    const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16.4, z: 13.7 }, aaron: { x: 16, z: 14.2 } }, seed)
    const { nia, celeste, aaron } = world.state.interns
    const mind = mindOf(celeste, world.state.now)
    const hold = () => {
      Object.assign(celeste, { position: { x: 16, z: 13 }, facing: facing.south })
      Object.assign(nia, { position: { x: 16.4, z: 13.7 }, facing: facing.south })
      // He steps back out of every other swing, which leaves Nia alone in reach.
      const isBack = swings % 2 === 1 && celeste.attack !== undefined
      Object.assign(aaron, { position: { x: 16, z: isBack ? 17 : 14.2 }, health: 60, knockedOutUntil: undefined })
    }
    let swings = 0
    world.events.on('swing', ({ intern }) => { if (intern === 'celeste') swings++ })
    const hurt: string[] = []
    world.events.on('hit', ({ intern, by }) => { if (by === 'celeste') hurt.push(intern) })
    run(world, tickSeconds, hold)
    ;(how === 'let go' ? mind.peace : mind.beatenBy).set('nia', 999)
    world.events.emit('hit', { intern: 'celeste', by: 'aaron', damage: 14 })
    run(world, 8, hold)
    expect(hurt).not.toContain('nia')
    expect(nia.health).toBeGreaterThan(0)
    blows += hurt.length
  }
  expect(blows).toBeGreaterThan(5)
})

test('attackers take turns at one person, whoever that is, and still get their blows in', () => {
  for (const victim of ['nia', 'june'] as const) {
    let hits = 0
    for (const seed of seeds.slice(0, 4)) {
      const at = { x: 19, z: 8 }
      const places = { [victim]: at, celeste: { x: 19, z: 9.2 }, aaron: { x: 20.2, z: 8 }, marisol: { x: 17.8, z: 8 }, yara: { x: 19, z: 6.8 } }
      const world = stage(places, seed)
      const { interns } = world.state
      let last: { by: InternId; at: number } | undefined
      world.events.on('swing', ({ intern }) => {
        if (intern === victim) return
        const { now } = world.state
        if (last && last.by !== intern) expect(now - last.at).toBeGreaterThan(1)
        last = { by: intern, at: now }
      })
      world.events.on('hit', ({ intern }) => { if (intern === victim) hits++ })
      const attackers = ['celeste', 'aaron', 'marisol', 'yara'] as const
      run(world, 6, () => {
        Object.assign(interns[victim], { position: { ...at }, health: 100, knockedOutUntil: undefined })
        for (const id of attackers) {
          const friends = Object.fromEntries(attackers.map(other => [other, 'trusts']))
          Object.assign(interns[id], { health: 100, regards: { ...friends, [victim]: 'blames' } })
        }
      })
    }
    expect(hits).toBeGreaterThan(4)
  }
})

test('somebody who arrives behind two others gets turns too', () => {
  const swings = { yara: 0, others: 0 }
  for (const seed of seeds.slice(0, 6)) {
    const at = { x: 16, z: 13 }
    const world = stage({ nia: at, celeste: { x: 16, z: 14.2 }, marisol: { x: 17.2, z: 13 }, yara: { x: 16, z: 10.7 } }, seed)
    const { interns } = world.state
    world.events.on('swing', ({ intern }) => { if (intern !== 'nia') swings[intern === 'yara' ? 'yara' : 'others']++ })
    run(world, 15, () => {
      Object.assign(interns.nia, { position: { ...at }, health: 100, knockedOutUntil: undefined })
      for (const id of ['celeste', 'marisol', 'yara'] as const)
        Object.assign(interns[id], { health: 100, regards: { celeste: 'trusts', marisol: 'trusts', yara: 'trusts', nia: 'blames' } })
    })
  }
  // She waits for a blow or two first, and some people are quicker than others, so a third is too much to ask.
  expect(swings.yara / (swings.yara + swings.others)).toBeGreaterThan(0.12)
})

test('whoever joins a fight against one person says so and waits before the first blow', () => {
  for (const seed of seeds.slice(0, 6)) {
    const world = stage({ nia: { x: 16, z: 13 }, celeste: { x: 16, z: 14.2 }, yara: { x: 21, z: 13 } }, seed)
    const { state } = world
    const { nia, celeste, yara } = state.interns
    celeste.regards = { nia: 'blames', yara: 'trusts' }
    yara.regards = { celeste: 'trusts' }
    const swings: { by: InternId; at: number }[] = []
    world.events.on('swing', ({ intern }) => swings.push({ by: intern, at: state.now }))
    const hold = () => Object.assign(nia, { position: { x: 16, z: 13 }, health: 100 })
    run(world, 4, hold)
    yara.regards = { celeste: 'trusts', nia: 'blames' }
    let toldAt: number | undefined
    run(world, 8, () => {
      hold()
      if (heardOf(world, /^Yara joins the fight/)) toldAt ??= state.now
    })
    const first = swings.find(({ by }) => by === 'yara')
    expect(toldAt).toBeDefined()
    if (first) expect(first.at - toldAt!).toBeGreaterThan(1)
  }
})

test('a rival who refuses a surrender lowers Nia’s hands, says why and gives them a moment', () => {
  let [refusals, spoken] = [0, 0]
  for (const seed of seeds) {
    const world = stage({ celeste: { x: 16, z: 14.2 }, nia: { x: 16, z: 13 } }, seed)
    const { state } = world
    const { nia, celeste } = state.interns
    nia.health = 30
    celeste.regards = { nia: 'blames' }
    run(world, 0.2)
    surrender(world, nia, celeste, 'leave')
    let refusedAt: number | undefined
    let hitAt: number | undefined
    world.events.on('surrender', ({ stage: how }) => { if (how === 'refused') refusedAt = state.now })
    world.events.on('hit', ({ intern }) => { if (intern === 'nia') hitAt ??= state.now })
    run(world, 5)
    if (refusedAt === undefined) continue
    refusals++
    expect(heardOf(world, /^Celeste refuses your surrender/)).toBe(true)
    if (heardOf(world, /^Celeste: (That’s not enough|You have nothing I need)/)) spoken++
    if (hitAt !== undefined) expect(hitAt - refusedAt).toBeGreaterThan(1)
  }
  expect(refusals).toBeGreaterThan(2)
  expect(spoken).toBe(refusals)
})

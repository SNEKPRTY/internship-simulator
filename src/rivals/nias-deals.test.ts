import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepCombat } from '../combat/combat.ts'
import { startActions } from '../player/action.ts'
import { doorCentre, doors, roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { setRegard } from '../simulation/regards.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type InternId, type GameEvents, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { mindOf } from './mind.ts'
import { stepNiasDeals } from './nias-deals.ts'
import { stepRivals } from './rivals.ts'

/** Nia faces one rival in the client suite, after the first room has shut. */
function meeting(id: InternId, seed = 5, open: World['state']['open'] = ['G2', 'G3', 'G4']): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  Object.assign(state, { pickups: [], shelves: [], open, now: 100 })
  const places: Partial<Record<InternId, Point>> = { nia: { x: 16, z: 15.5 }, [id]: { x: 16, z: 13 } }
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    if (!place) intern.outcome = 'incapacitated'
    intern.position = { ...(place ?? { x: 1, z: 1 }) }
    intern.room = roomOf(intern.position)
    intern.facing = 0
  }
  return { state, random, events: mitt<GameEvents>() }
}
/** Rivals and Nia keep their places, so only the deal decides what happens. */
function run(world: World, seconds: number, action = false) {
  const interns = Object.values(world.state.interns)
  const places = interns.map(({ position: { x, z } }) => ({ x, z }))
  for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
    world.state.prompt = undefined
    const input = { ...idleInput, action }
    startActions(world, input)
    stepRivals(world, input, tickSeconds)
    stepCombat(world, input, tickSeconds)
    stepNiasDeals(world, input, tickSeconds)
    world.state.now += tickSeconds
    for (const [index, intern] of interns.entries()) Object.assign(intern.position, places[index])
  }
}
function press(world: World) {
  run(world, 0.1, true)
  run(world, 0.1)
}
const heard = ({ state }: World, words: RegExp) => state.notices.some(({ text }) => words.test(text))
const seeds = Array.from({ length: 12 }, (_, index) => index + 1)

/** The first seed in which a plain request gets this answer. */
function asked(id: InternId, answer: 'agrees' | 'refuses'): World {
  for (const seed of seeds) {
    const world = meeting(id, seed)
    run(world, 1.5)
    press(world)
    if ((world.state.interns[id].regards?.nia === 'trusts') === (answer === 'agrees')) return world
  }
  throw new Error(`${id} never ${answer}.`)
}

test('Nia can ask a rival who sees her for a truce, and it ends when the next room shuts', () => {
  const world = asked('aaron', 'agrees')
  expect(heard(world, /^Nia: Aaron, truce/)).toBe(true)
  expect(heard(world, /^Aaron: /)).toBe(true)
  expect(world.state.prompt).toBeUndefined()
  world.state.open = ['G2', 'G4']
  run(world, 0.1)
  expect(world.state.interns.aaron.regards?.nia).toBeUndefined()
})

test('the prompt says who and for how long, and nothing is asked without a press', () => {
  const world = meeting('aaron')
  run(world, 1.5)
  expect(world.state.prompt).toEqual({ action: 'talk', text: 'Ask Aaron for a truce until the next room shuts', label: 'Deal' })
  expect(heard(world, /^Nia: /)).toBe(false)
})

test('nobody bargains before the first warning, with an unaware rival, or right after a blow', () => {
  const early = meeting('aaron', 5, ['G1', 'G2', 'G3', 'G4'])
  early.state.now = 20
  run(early, 1.5)
  expect(early.state.prompt).toBeUndefined()

  const unaware = meeting('aaron')
  unaware.state.interns.aaron.facing = Math.PI
  run(unaware, 0.02)
  expect(unaware.state.prompt).toBeUndefined()

  const struck = meeting('aaron')
  run(struck, 1.5)
  struck.state.interns.nia.lastHit = { by: 'aaron', at: struck.state.now, heavy: false }
  run(struck, 0.1)
  expect(struck.state.prompt).toBeUndefined()
})

test('nobody bargains while somebody else is fighting Nia', () => {
  const world = meeting('aaron')
  run(world, 1.5)
  expect(world.state.prompt?.label).toBe('Deal')
  const { june, nia } = world.state.interns
  Object.assign(june, { outcome: undefined, position: { x: 14, z: 15.5 }, room: world.state.interns.nia.room, facing: Math.PI / 2 })
  nia.lastHit = { by: 'june', at: world.state.now, heavy: false }
  world.state.prompt = undefined
  startActions(world, idleInput)
  stepNiasDeals(world, idleInput, tickSeconds)
  expect(world.state.prompt).toBeUndefined()
})

test('a refusal comes with a reason, and the same person is not asked again until a room shuts', () => {
  const world = asked('celeste', 'refuses')
  expect(heard(world, /^Celeste: (No|Why)/)).toBe(true)
  run(world, 0.5)
  expect(world.state.prompt).toBeUndefined()
})

test('somebody who refused still takes an item they want, and the item changes hands', () => {
  const world = asked('celeste', 'refuses')
  const { nia, celeste } = world.state.interns
  nia.carrying = ['heal']
  run(world, 0.1)
  expect(world.state.prompt?.text).toBe('Give Celeste your heal for a truce until the next room shuts')
  run(world, 0.6)
  press(world)
  expect([nia.carrying, celeste.carrying]).toEqual([[], ['heal']])
  expect(celeste.regards?.nia).toBe('trusts')
  // She was paid, so she keeps this one even when Nia is weak.
  nia.health = 40
  run(world, 25)
  expect([celeste.regards?.nia, nia.health]).toEqual(['trusts', 40])
})

test('a press that was meant for the first question does not hand an item over', () => {
  const world = asked('celeste', 'refuses')
  const { nia } = world.state.interns
  nia.carrying = ['heal']
  run(world, 0.1)
  press(world)
  expect(nia.carrying).toEqual(['heal'])
  run(world, 0.6)
  press(world)
  expect(nia.carrying).toEqual([])
})

test('somebody who blames Nia takes no deal at any price', () => {
  const world = meeting('aaron')
  const { nia, aaron } = world.state.interns
  nia.carrying = ['heal']
  aaron.health = 50
  setRegard(aaron, 'nia', 'blames')
  run(world, 1.5)
  expect(world.state.prompt?.text).toMatch(/^Ask Aaron/)
  press(world)
  expect(heard(world, /^Aaron: Not after what you did/)).toBe(true)
  run(world, 0.1)
  expect([world.state.prompt, nia.carrying]).toEqual([undefined, ['heal']])
})

test('Nia has one deal of her own at a time', () => {
  const world = asked('aaron', 'agrees')
  const { aaron, june } = world.state.interns
  const spot = { ...aaron.position }
  Object.assign(june, { outcome: undefined, position: spot, room: aaron.room, facing: 0 })
  aaron.position = { x: 24, z: 4 }
  run(world, 1.5)
  expect(mindOf(june, world.state.now).contacts.get('nia')?.isConfirmed).toBe(true)
  expect(world.state.prompt).toBeUndefined()
})

test('a blow from Nia breaks her own deal, and the other blames her', () => {
  const world = asked('aaron', 'agrees')
  world.events.emit('hit', { intern: 'aaron', by: 'nia', damage: 14 })
  run(world, 0.1)
  expect(world.state.interns.aaron.regards?.nia).toBe('blames')
  expect(mindOf(world.state.interns.aaron, world.state.now).grudges.has('nia')).toBe(true)
})

/** The whole game runs, with Nia and Aaron held where they stand. */
function wholeGame(nia: Point, aaron: Point) {
  const { state, step } = createSimulation(5, 'normal')
  Object.assign(state, { pickups: [], open: ['G2', 'G3', 'G4'], now: 100 })
  const places = { nia, aaron }
  const hold = () => {
    for (const intern of Object.values(state.interns)) {
      const place = places[intern.id as keyof typeof places]
      if (place) Object.assign(intern, { position: { ...place }, room: roomOf(place) })
      else intern.outcome = 'incapacitated'
    }
    state.interns.aaron.facing = Math.atan2(places.nia.x - places.aaron.x, places.nia.z - places.aaron.z)
  }
  const wait = (seconds: number, action = false) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      hold()
      step({ ...idleInput, action })
    }
    hold()
  }
  const hasAsked = () => state.notices.some(({ text }) => text.startsWith('Nia: Aaron, '))
  return { state, wait, places, hasAsked }
}

test('beside a door the button moves the door, and a quick second press asks for nothing', () => {
  const door = doors.find(({ between }) => between.includes('G3') && between.includes('G4'))!
  const { x, z } = doorCentre(door)
  const isUpright = door.a.x === door.b.x
  const by = (metres: number): Point => (isUpright ? { x: x + metres, z } : { x, z: z + metres })
  const side = roomOf(by(1.2)) === 'G3' ? 1 : -1
  const { state, wait, places, hasAsked } = wholeGame(by(1.1 * side), by(3 * side))
  wait(1.5)
  expect(state.prompt?.action).toBe('door')
  wait(0.1, true)
  expect(state.interns.aaron.regards?.nia).toBeUndefined()
  // She steps out of the door's reach, and the button changes to the deal under her thumb.
  places.nia = by(1.9 * side)
  wait(0.1)
  expect(state.prompt?.label).toBe('Deal')
  wait(0.1, true)
  wait(0.5)
  expect(hasAsked()).toBe(false)
  wait(0.1, true)
  expect(hasAsked()).toBe(true)
})

test('beside a shelf the button searches it, and holding on afterwards asks for nothing', () => {
  const { state } = createSimulation(5, 'normal')
  const shelf = state.shelves!.find(({ room }) => room === 'G3')!
  const spot = { x: shelf.position.x, z: shelf.position.z }
  const game = wholeGame(spot, { x: spot.x + 2, z: spot.z })
  game.wait(1)
  expect(game.state.prompt?.action).toBe('search')
  game.wait(8, true)
  expect(game.state.shelves!.find(({ id }) => id === shelf.id)!.checkedBy).toContain('nia')
  expect(game.hasAsked()).toBe(false)
  expect(game.state.prompt?.label).toBe('Deal')
})

import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { combatRules, headingOf, isBusy, stepCombat, strike } from '../combat/combat.ts'
import { move } from '../interns/movement.ts'
import { walk } from '../interns/walk.ts'
import { stepLockout } from '../lockout/schedule.ts'
import { copierPosition, exitSockets, roomOf } from '../simulation/geometry.ts'
import { direction, distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type HiddenExit, type InternId, type Mood, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { mindOf } from './mind.ts'
import { stepRivals } from './rivals.ts'
import { temperaments } from './temperaments.ts'

const away: Record<InternId, Point> = {
  nia: { x: 1, z: 1 }, celeste: { x: 25.3, z: 1 }, aaron: { x: 1, z: 23 }, marisol: { x: 25.3, z: 22.5 },
  june: { x: 25.3, z: 11 }, nolan: { x: 13, z: 11 }, yara: { x: 1, z: 13 }, ellis: { x: 13, z: 1 },
}

/** Only the named interns take part. The rest have left the contest, so each test watches one thing. */
function stage(places: Partial<Record<InternId, Point>>, seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  state.pickups = []
  state.shelves = []
  for (const intern of Object.values(state.interns)) {
    const place = places[intern.id]
    intern.position = { ...(place ?? away[intern.id]) }
    intern.room = roomOf(intern.position)
    if (!place) intern.outcome = 'incapacitated'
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

function moodsOf(world: World, id: InternId): Mood[] {
  const moods: Mood[] = []
  world.events.on('mood', ({ intern, to }) => { if (intern === id) moods.push(to) })
  return moods
}

// ---- Sight ----

test('a rival notices someone in front of them, first with doubt and then for sure', () => {
  const world = stage({ celeste: { x: 7, z: 1 }, nia: { x: 7, z: 3.9 } })
  const moods = moodsOf(world, 'celeste')
  run(world, 3)
  expect(moods.slice(0, 2)).toEqual(['attention', 'confirmed'])
  expect(world.state.interns.celeste.mood).toBe('confirmed')
})

test('a rival shows whom they are watching only while they can see them', () => {
  const world = stage({ marisol: { x: 7, z: 1 }, nia: { x: 7, z: 3.9 } })
  const { marisol, nia } = world.state.interns
  expect(marisol.watching).toBeUndefined()
  run(world, 1.5)
  expect(marisol.watching).toBe('nia')
  Object.assign(nia, { position: { x: 1, z: 23 }, room: 'G3' })
  run(world, tickSeconds)
  expect(marisol.watching).toBeUndefined()
})

test('a rival does not notice someone quiet behind the reception desk', () => {
  const world = stage({ marisol: { x: 7.5, z: 2 }, nia: { x: 7.5, z: 6.3 } })
  world.state.interns.nia.gait = 'quiet'
  run(world, 0.8)
  expect(world.state.interns.marisol.mood).toBe('unaware')
})

test('standing up behind the same desk gets you seen', () => {
  const world = stage({ marisol: { x: 7.5, z: 2 }, nia: { x: 7.5, z: 6.3 } })
  world.state.interns.nia.gait = 'walk'
  run(world, 0.8)
  expect(world.state.interns.marisol.mood).not.toBe('unaware')
})

// ---- Hearing and search ----

test('a rival who keeps hearing things speaks up now and then, and not always in the same words', () => {
  const world = stage({ marisol: { x: 7, z: 10 }, nia: { x: 7, z: 3 } })
  world.state.interns.nia.position = { x: 15, z: 1 }
  world.state.interns.nia.room = 'G2'
  let tick = 0
  run(world, 180, () => {
    if (tick++ % 900 === 60) world.events.emit('diversion', { position: { x: 7, z: 8 } })
  })
  const spoken = world.state.notices.filter(({ text }) => temperaments.marisol.lines.heard.includes(text))
  expect(spoken.length).toBeGreaterThan(1)
  expect(spoken.length).toBeLessThanOrEqual(5)
  expect(new Set(spoken.map(({ text }) => text)).size).toBeGreaterThan(1)
})

test('a rival looks towards a sound, walks to it and gives up when nobody is there', () => {
  const world = stage({ marisol: { x: 20, z: 10.5 } })
  const moods = moodsOf(world, 'marisol')
  run(world, tickSeconds)
  world.events.emit('diversion', { position: copierPosition })
  let nearest = Infinity
  run(world, 40, () => { nearest = Math.min(nearest, distance(world.state.interns.marisol.position, copierPosition)) })
  expect(moods.slice(0, 4)).toEqual(['attention', 'investigating', 'searching', 'unaware'])
  expect(nearest).toBeLessThan(2)
})

test('a sound out of earshot changes nothing', () => {
  const world = stage({ marisol: { x: 1, z: 1 } })
  run(world, tickSeconds)
  world.events.emit('step', { intern: 'nia', gait: 'sprint', position: { x: 25, z: 22 } })
  run(world, 1)
  expect(world.state.interns.marisol.mood).toBe('unaware')
})

const hearsStepsAt = (gait: 'quiet' | 'sprint') => {
  const world = stage({ marisol: { x: 7, z: 10.5 }, nia: { x: 7, z: 3 } })
  run(world, tickSeconds)
  world.events.emit('step', { intern: 'nia', gait, position: { ...world.state.interns.nia.position } })
  world.state.interns.nia.outcome = 'incapacitated'
  run(world, 0.2)
  return world.state.interns.marisol.mood !== 'unaware'
}

test('running carries further than creeping', () => {
  expect([hearsStepsAt('quiet'), hearsStepsAt('sprint')]).toEqual([false, true])
})

test('the copier does not pull a rival away from someone they can see', () => {
  const world = stage({ celeste: { x: 16, z: 14 }, nia: { x: 16, z: 18 } })
  run(world, 1.5)
  expect(world.state.interns.celeste.mood).toBe('confirmed')
  world.events.emit('diversion', { position: copierPosition })
  run(world, 0.5)
  expect(world.state.interns.celeste.mood).toBe('confirmed')
})

test('a hunter who loses sight searches the last place and does not know where you went', () => {
  const world = stage({ celeste: { x: 12, z: 1 }, nia: { x: 12, z: 6 } })
  const { celeste, nia } = world.state.interns
  nia.health = 30
  run(world, 1.2)
  expect(celeste.mood).toBe('confirmed')
  // Far from every sound and sightline.
  nia.position = { x: 25.7, z: 23.5 }
  nia.room = 'G4'
  run(world, 1)
  expect(celeste.mood).toBe('searching')
  run(world, 3)
  expect(distance(celeste.position, { x: 12, z: 6 })).toBeLessThan(5)
  run(world, 6)
  expect(celeste.mood).not.toBe('confirmed')
  expect(celeste.room).not.toBe('G4')
})

// ---- Rotation and closing rooms ----

test('a rival with nothing to do goes from room to room', () => {
  for (const id of ['celeste', 'aaron', 'marisol'] as const) {
    const world = stage({ [id]: { x: 7, z: 2 } })
    const seen = new Set<string>()
    run(world, 120, () => { seen.add(world.state.interns[id].room) })
    expect(seen.size).toBeGreaterThanOrEqual(3)
  }
})

test('every rival leaves a closing room in time, badly hurt and tired', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const world = stage({ celeste: { x: 25, z: 1 }, aaron: { x: 1, z: 23 }, marisol: { x: 25, z: 22 } }, seed)
    world.state.now = 58
    const rivals = [world.state.interns.celeste, world.state.interns.aaron, world.state.interns.marisol]
    for (const rival of rivals) Object.assign(rival, { health: 34, stamina: 0 })
    for (let tick = 0; tick < 60 / tickSeconds; tick++) {
      stepRivals(world, idleInput, tickSeconds)
      stepLockout(world, idleInput, tickSeconds)
    }
    expect(world.state.open.length).toBe(3)
    for (const rival of rivals) expect([seed, rival.id, world.state.open.includes(rival.room)]).toEqual([seed, rival.id, true])
  }
}, 30_000)

test('nobody wanders into a room that is closing', () => {
  const world = stage({ celeste: { x: 17, z: 3 }, aaron: { x: 7, z: 14 }, marisol: { x: 24, z: 14 } })
  world.state.now = 60
  stepLockout(world, idleInput, tickSeconds)
  const closing = world.state.warning!.closing
  const retained = Object.values(world.state.interns).filter(each => !each.outcome && !closing.includes(each.room))
  expect(retained.length).toBeGreaterThan(0)
  const entered: string[] = []
  run(world, 40, () => { for (const rival of retained) if (closing.includes(rival.room)) entered.push(rival.id) })
  expect(entered).toEqual([])
})

// ---- Heals ----

const heal = (position: Point) => ({ id: 'heal-1', item: 'heal' as const, position })

test('Celeste takes a heal she can see, and the pickup is really hers', () => {
  const world = stage({ celeste: { x: 15.8, z: 6 } })
  world.state.now = 20
  world.state.pickups = [heal({ x: 16, z: 10.5 })]
  const taken: string[] = []
  world.events.on('pickup', ({ intern, pickup }) => taken.push(`${intern} ${pickup}`))
  run(world, 20)
  expect(taken).toEqual(['celeste heal-1'])
  expect(world.state.pickups[0]!.takenBy).toBe('celeste')
  expect(world.state.interns.celeste.carrying).toEqual(['heal'])
})

const aaronTakesHealAt = (health: number) => {
  const world = stage({ aaron: { x: 9.5, z: 13 } })
  world.state.interns.aaron.health = health
  world.state.now = 20
  world.state.pickups = [heal({ x: 9.5, z: 15.5 })]
  run(world, 6)
  return world.state.pickups[0]!.takenBy === 'aaron'
}

test('nobody takes a heal in the first seconds, so a race for it is possible', () => {
  const world = stage({ celeste: { x: 15.8, z: 6 } })
  world.state.pickups = [heal({ x: 16, z: 10.5 })]
  run(world, 11)
  expect(world.state.pickups[0]!.takenBy).toBeUndefined()
})

test('Aaron leaves a heal for someone else until he is hurt', () => {
  expect([aaronTakesHealAt(100), aaronTakesHealAt(60)]).toEqual([false, true])
})

test('a hurt rival uses a heal, and being hit first keeps it in their hands', () => {
  const world = stage({ marisol: { x: 7, z: 2 } })
  const { marisol } = world.state.interns
  Object.assign(marisol, { health: 30, carrying: ['heal'] })
  const stages: string[] = []
  world.events.on('heal', ({ stage: name }) => stages.push(name))
  run(world, 1)
  expect(marisol.healProgress).toBeGreaterThan(0)
  marisol.health = 25
  run(world, tickSeconds)
  expect(marisol.healProgress).toBeUndefined()
  expect(marisol.carrying).toEqual(['heal'])
  run(world, 8)
  expect(marisol.health).toBe(70)
  expect(marisol.carrying).toEqual([])
  expect(stages).toEqual(['started', 'stopped', 'started', 'finished'])
})

// ---- Temperaments ----

test('Aaron keeps away from someone he meets', () => {
  const world = stage({ aaron: { x: 7, z: 14.5 }, nia: { x: 7, z: 16 } })
  const { aaron, nia } = world.state.interns
  run(world, 5)
  expect(distance(aaron.position, nia.position)).toBeGreaterThan(5)
})

const celesteGapTo = (health: number, open: World['state']['open'], now = 0, celesteHas = 100) => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 21 } })
  const { celeste, nia } = world.state.interns
  Object.assign(world.state, { open, now })
  celeste.health = celesteHas
  nia.health = health
  let nearest = Infinity
  run(world, 5, () => { nearest = Math.min(nearest, distance(celeste.position, nia.position)) })
  return nearest
}

test('Celeste only sizes people up until the first room has sealed, even a badly hurt one', () => {
  expect(celesteGapTo(30, ['G1', 'G2', 'G3', 'G4'])).toBeGreaterThan(3)
})

test('in a long opening Celeste starts to hunt after three minutes, but leaves an equal alone', () => {
  const all = ['G1', 'G2', 'G3', 'G4'] as const
  expect(celesteGapTo(30, [...all], 181)).toBeLessThan(2)
  expect(celesteGapTo(100, [...all], 181)).toBeGreaterThan(3)
})

test('a badly hurt Celeste keeps away from somebody stronger and still goes for somebody weaker', () => {
  expect(celesteGapTo(100, ['G2', 'G4'], 0, 24)).toBeGreaterThan(5)
  expect(celesteGapTo(5, ['G2', 'G4'], 0, 24)).toBeLessThan(2)
})

test('after that Celeste closes in on a weak rival', () => {
  expect(celesteGapTo(30, ['G2', 'G3', 'G4'])).toBeLessThan(2)
})

test('Celeste leaves an equal alone even with two rooms open, and wants less of an edge by then', () => {
  expect(celesteGapTo(100, ['G2', 'G4'])).toBeGreaterThan(3)
  expect(celesteGapTo(80, ['G2', 'G3', 'G4'])).toBeGreaterThan(3)
  expect(celesteGapTo(80, ['G2', 'G4'])).toBeLessThan(2)
})

test('Celeste walks on to a heal she wants when she passes somebody, instead of turning back', () => {
  const world = stage({ celeste: { x: 9, z: 7 }, nia: { x: 4, z: 9 } })
  const { celeste } = world.state.interns
  celeste.errand = { x: 24, z: 14 }
  let turns = 0, eastward = 0, last = celeste.position.x
  run(world, 6, () => {
    const step = celeste.position.x - last
    if (step < -0.01 && eastward > 0.01) turns++
    if (step) eastward = step
    last = celeste.position.x
  })
  expect(turns).toBeLessThan(2)
  expect(celeste.position.x).toBeGreaterThan(14)
})

test('in the final stand a rival goes for somebody they saw swing before somebody nearer who has not', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 15.4, z: 16 }, aaron: { x: 16.6, z: 17.5 } })
  Object.assign(world.state, { open: ['G4'], pocket: { room: 'G4', centre: { x: 16, z: 15 }, radius: 30, startRadius: 30, shrinksAt: 0, endsAt: 200 } })
  const { marisol, aaron } = world.state.interns
  aaron.knockedOutUntil = undefined
  const hold = () => Object.assign(marisol, { position: { x: 16, z: 13 }, facing: 0 })
  run(world, 1, hold)
  expect(marisol.watching).toBe('nia')
  world.events.emit('swing', { intern: 'aaron', heavy: false })
  run(world, tickSeconds * 2, hold)
  expect(marisol.watching).toBe('aaron')
})

test('being out of breath alone does not make somebody a target', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  world.state.open = ['G2', 'G4']
  let swings = 0
  world.events.on('swing', () => { swings++ })
  run(world, 6, () => { world.state.interns.nia.stamina = 0 })
  expect(swings).toBe(0)
})

test('Marisol keeps clear of whoever knocked her out, instead of walking back into it', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 16, z: 15 } })
  const { marisol, nia } = world.state.interns
  run(world, tickSeconds)
  world.events.emit('knockout', { intern: 'marisol', by: 'nia' })
  marisol.health = 25
  run(world, 5)
  expect(distance(marisol.position, nia.position)).toBeGreaterThan(5)
})

test('Celeste answers a blow at any time', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 21 } })
  const { celeste, nia } = world.state.interns
  run(world, 0.5)
  world.events.emit('hit', { intern: 'celeste', by: 'nia', damage: 14 })
  run(world, 5)
  expect(distance(celeste.position, nia.position)).toBeLessThan(2)
})

test('a rival in a fight answers a hit at once instead of waiting for their next turn', () => {
  const answers = [1, 2, 3, 4, 5, 6].map(seed => {
    const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 14.2 } }, seed)
    const { celeste, nia } = world.state.interns
    Object.assign(nia, { facing: Math.PI })
    let swungAt = 0
    let hitAt = 0
    world.events.on('swing', ({ intern }) => { if (intern === 'celeste') swungAt = world.state.now })
    world.events.on('hit', ({ intern }) => { if (intern === 'celeste') hitAt = world.state.now })
    strike(world, nia, false)
    // Celeste answers the first blow, recovers, and is hit again long before she would strike next.
    run(world, 6, () => { if (swungAt > 0 && hitAt < swungAt && !isBusy(world, celeste)) strike(world, nia, false) })
    return swungAt - hitAt
  })
  for (const seconds of answers) expect(seconds).toBeLessThan(0.8)
})

const marisolComesWhen = (isHit: boolean) => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 16, z: 21 } })
  const { marisol, nia } = world.state.interns
  run(world, 0.5)
  if (isHit) world.events.emit('hit', { intern: 'marisol', by: 'nia', damage: 12 })
  run(world, 5)
  return distance(marisol.position, nia.position) < 2
}

test('Marisol leaves people alone until one of them hits her', () => {
  expect([marisolComesWhen(false), marisolComesWhen(true)]).toEqual([false, true])
})

test('Marisol goes after someone she saw hurt somebody else', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 16, z: 20 }, aaron: { x: 17, z: 21 } })
  world.state.interns.aaron.knockedOutUntil = 999
  run(world, 1)
  world.events.emit('hit', { intern: 'aaron', by: 'nia', damage: 12 })
  run(world, 5)
  expect(distance(world.state.interns.marisol.position, world.state.interns.nia.position)).toBeLessThan(2)
})

test('in the last room even the careful ones come for the place', () => {
  for (const id of ['aaron', 'marisol'] as const) {
    const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 20 } })
    world.state.open = ['G4']
    world.state.pocket = { room: 'G4', centre: { x: 16, z: 16 }, radius: 30, startRadius: 30, shrinksAt: 0, endsAt: 200 }
    run(world, 6)
    expect(distance(world.state.interns[id].position, world.state.interns.nia.position)).toBeLessThan(2)
  }
})

// ---- Fights ----

test('Aaron and Marisol leave a knocked-out intern alone while other rooms are open', () => {
  for (const id of ['aaron', 'marisol'] as const) {
    const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 15 } })
    const { nia } = world.state.interns
    nia.knockedOutUntil = 999
    run(world, 15)
    expect(nia.outcome).toBeUndefined()
  }
})

const countDodges = (id: 'aaron' | 'celeste') => {
  let count = 0
  for (let seed = 1; seed <= 40; seed++) {
    const world = stage({ [id]: { x: 16, z: 14 }, nia: { x: 16, z: 15.5 } }, seed)
    world.events.on('evade', ({ intern }) => { if (intern === id) count += 1 })
    run(world, 0.4)
    world.events.emit('swing', { intern: 'nia', heavy: true })
    run(world, 0.1)
  }
  return count
}

test('Aaron dodges heavy swings more often than Celeste', () => {
  expect(countDodges('aaron')).toBeGreaterThan(countDodges('celeste') + 5)
})

test('a rival drops a fight to get out of a closing room', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15 }, marisol: { x: 1, z: 1 } })
  const { celeste, nia } = world.state.interns
  nia.health = 100
  world.state.now = 100
  world.state.warning = {
    closing: ['G4'], retained: ['G1', 'G2', 'G3'], routes: { G4: ['G4', 'G2'] }, issuedAt: 60, sealsAt: 108,
  }
  run(world, 7.5, () => { nia.health = 100 })
  expect(celeste.room).not.toBe('G4')
})

// ---- Room for a player who avoids fights ----

test('Celeste gives up a chase she is not winning, and leaves the runner alone for a while', () => {
  const world = stage({ celeste: { x: 7, z: 18.5 }, nia: { x: 4, z: 21 } })
  const { celeste, nia } = world.state.interns
  Object.assign(world.state, { open: ['G1', 'G3'] })
  // Nia slips to the other side of the room whenever Celeste gets close.
  const slips: number[] = [0]
  run(world, 30, () => {
    if (distance(celeste.position, nia.position) > 2.2) return
    nia.position = nia.position.x < 7 ? { x: 9.5, z: 21 } : { x: 4, z: 21 }
    slips.push(world.state.now)
  })
  const rests = slips.map((at, index) => (slips[index + 1] ?? 30) - at)
  expect(Math.max(...rests)).toBeGreaterThan(9)
})

const metCelesteWeak = (hasBeatenHerBefore: boolean, secondsSince = 100) => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  const { nia } = world.state.interns
  world.state.open = ['G2', 'G4']
  nia.health = 14
  run(world, tickSeconds)
  if (hasBeatenHerBefore) {
    world.events.emit('knockout', { intern: 'nia', by: 'celeste' })
    run(world, tickSeconds)
    world.state.now += secondsSince
  }
  run(world, 15)
  return nia
}

test('Celeste leaves the first person she knocks out, and only finishes it the second time', () => {
  const first = metCelesteWeak(false)
  expect(first.knockedOutUntil).toBeDefined()
  expect(first.outcome).toBeUndefined()
  expect(metCelesteWeak(true).outcome).toBe('incapacitated')
})

test('somebody beaten once has time to wake and get away before Celeste comes for them again', () => {
  expect(metCelesteWeak(true, 45).knockedOutUntil).toBeUndefined()
})

test('after every knockout Nia gets a moment on her feet before the same rival hits her again', () => {
  const world = stage({ yara: { x: 16, z: 13 }, nia: { x: 16, z: 14.4 } })
  const { nia, yara } = world.state.interns
  const { seconds, wakesWith } = combatRules.knockout
  world.state.open = ['G2', 'G3', 'G4']
  mindOf(yara, 0).beaten.add('nia')
  Object.assign(nia, { knockedOutUntil: seconds, health: wakesWith })
  run(world, tickSeconds)
  world.events.emit('knockout', { intern: 'nia', by: 'yara' })
  run(world, seconds)
  nia.knockedOutUntil = undefined
  let hits = 0
  world.events.on('hit', () => { hits++ })
  // Yara may have walked on, so put her back.
  const meetFor = (time: number) => {
    Object.assign(yara, { position: { x: 16, z: 13 }, room: 'G4', facing: 0 })
    run(world, time)
    return hits
  }
  expect(meetFor(14)).toBe(0)
  run(world, 1)
  expect(meetFor(5)).toBeGreaterThan(0)
})

/** Whether a rival ends the round of a downed Nia while every room is open. */
const finishesNia = (id: 'celeste' | 'marisol' | 'aaron', { wasAttacked, wasBeaten }: { wasAttacked: boolean; wasBeaten: boolean }) => {
  const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 14.4 } })
  const { nia } = world.state.interns
  run(world, tickSeconds)
  if (wasAttacked) world.events.emit('hit', { intern: id, by: 'nia', damage: 14 })
  if (wasBeaten) world.events.emit('knockout', { intern: 'nia', by: id })
  run(world, tickSeconds)
  if (wasBeaten) world.state.now += 60
  nia.knockedOutUntil = world.state.now + 999
  if (!wasBeaten) world.events.emit('knockout', { intern: 'nia', by: id })
  run(world, 12)
  return nia.outcome !== undefined
}

test.each(['celeste', 'marisol'] as const)('%s forgives an attacker once, and ends it when they come back', id => {
  expect(finishesNia(id, { wasAttacked: true, wasBeaten: false })).toBe(false)
  expect(finishesNia(id, { wasAttacked: true, wasBeaten: true })).toBe(true)
  expect(finishesNia(id, { wasAttacked: false, wasBeaten: true })).toBe(false)
})

test('Aaron never finishes an attacker while other rooms are open', () => {
  expect(finishesNia('aaron', { wasAttacked: true, wasBeaten: true })).toBe(false)
})

test('Celeste takes a heal from somebody who is out cold', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15 } })
  const { celeste, nia } = world.state.interns
  Object.assign(nia, { knockedOutUntil: 999, carrying: ['heal'] })
  run(world, 4)
  expect([nia.carrying, celeste.carrying]).toEqual([[], ['heal']])
  expect(world.state.notices.some(({ text }) => text === 'Celeste took your heal.')).toBe(true)
})

test('a rival stands over somebody for a moment before a finisher starts', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 14.4 } })
  world.state.open = ['G2', 'G4']
  world.state.interns.nia.knockedOutUntil = 999
  let startedAt = 0
  world.events.on('finisher', ({ done }) => { if (!done) startedAt = world.state.now })
  run(world, 6)
  expect(startedAt).toBeGreaterThan(1.5)
})

test('while three rooms are open Celeste leaves somebody she knocked out', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15 } })
  Object.assign(world.state, { open: ['G2', 'G3', 'G4'] })
  world.state.interns.nia.knockedOutUntil = 999
  run(world, 12)
  expect(world.state.interns.nia.outcome).toBeUndefined()
})

test('the careful ones stay out of it in the last room until the safe area appears', () => {
  const world = stage({ aaron: { x: 16, z: 13 }, nia: { x: 16, z: 17 } })
  world.state.open = ['G4']
  run(world, 5)
  expect(distance(world.state.interns.aaron.position, world.state.interns.nia.position)).toBeGreaterThan(4)
})

test('in a crowd a rival goes for whoever hit them before somebody who did nothing', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 16, z: 15.5 }, celeste: { x: 16.6, z: 18 } })
  world.state.open = ['G4']
  world.state.pocket = { room: 'G4', centre: { x: 16, z: 15 }, radius: 30, startRadius: 30, shrinksAt: 0, endsAt: 200 }
  const targets: string[] = []
  world.events.on('hit', ({ intern, by }) => { if (by === 'marisol') targets.push(intern) })
  run(world, tickSeconds)
  world.events.emit('hit', { intern: 'marisol', by: 'celeste', damage: 14 })
  run(world, 6)
  expect(targets[0]).toBe('celeste')
})

test('a rival who was just hit does not ask who is there', () => {
  const world = stage({ celeste: { x: 7, z: 2 }, nia: { x: 7, z: 4 } })
  run(world, 1)
  world.events.emit('hit', { intern: 'celeste', by: 'nia', damage: 14 })
  run(world, tickSeconds)
  Object.assign(world.state.interns.nia, { position: { x: 12.5, z: 11 } })
  world.state.interns.celeste.facing = Math.PI
  run(world, 30, () => {
    if (Math.round(world.state.now * 60) % 120 === 0) world.events.emit('diversion', { position: { x: 7, z: 8 } })
  })
  const { heard, noticed } = temperaments.celeste.lines
  const after = world.state.notices.filter(({ at }) => at > 1.1).map(({ text }) => text)
  expect(after.filter(text => heard.includes(text) || noticed.includes(text))).toEqual([])
})

// ---- Nia's offer ----

test('a rival runs an errand when nothing is more urgent', () => {
  const world = stage({ celeste: { x: 17, z: 3 } })
  const { celeste } = world.state.interns
  celeste.errand = { x: 7, z: 9 }
  run(world, 9)
  expect(distance(celeste.position, celeste.errand)).toBeLessThan(1.5)
  run(world, 5)
  expect(distance(celeste.position, celeste.errand)).toBeLessThan(1.5)
})

test('an errand to somebody beats watching them from a distance', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 21 } })
  const { celeste, nia } = world.state.interns
  run(world, 4, () => { celeste.errand = { ...nia.position } })
  expect(distance(celeste.position, nia.position)).toBeLessThan(2)
  expect(distance(celeste.position, nia.position)).toBeGreaterThan(0.8)
})

test('somebody who promised to follow Nia does it before they keep clear of other people', () => {
  const world = stage({ aaron: { x: 7, z: 1 }, nia: { x: 7, z: 9 }, celeste: { x: 9.5, z: 1 } })
  const { aaron, nia } = world.state.interns
  Object.assign(world.state.offer, { state: 'resolved', accused: 'told', terms: { offeredBy: 'celeste', accused: 'aaron' } })
  aaron.regards = { nia: 'trusts' }
  aaron.errand = { ...nia.position }
  mindOf(aaron, 0).retreat = { x: 25.3, z: 1 }
  run(world, 6)
  expect(distance(aaron.position, nia.position)).toBeLessThan(2)
})

test('two rivals who only watch each other lose interest and move on', () => {
  const world = stage({ nolan: { x: 16, z: 13 }, yara: { x: 16, z: 16 } })
  const { nolan, yara } = world.state.interns
  nolan.facing = 0
  yara.facing = Math.PI
  run(world, 8)
  // For a moment, they do keep an eye on each other.
  expect(distance(nolan.position, yara.position)).toBeLessThan(5.5)
  let stillFor = 0
  let longest = 0
  let from = { ...nolan.position }
  run(world, 90, () => {
    if (distance(from, nolan.position) > 0.5) {
      stillFor = 0
      from = { ...nolan.position }
    }
    longest = Math.max(longest, stillFor += tickSeconds)
  })
  expect(longest).toBeLessThan(30)
})

test('an errand does not keep anybody in a closing room', () => {
  const world = stage({ celeste: { x: 20, z: 3 } })
  const { celeste } = world.state.interns
  celeste.errand = { x: 20, z: 3 }
  world.state.warning = {
    closing: ['G2'], retained: ['G1', 'G3', 'G4'], routes: { G2: ['G2', 'G1'] }, issuedAt: 0, sealsAt: 20,
  }
  run(world, 20)
  expect(celeste.room).not.toBe('G2')
})

test('trust stops a fight that would have happened', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  const { celeste, nia } = world.state.interns
  Object.assign(world.state, { open: ['G2', 'G4'] })
  nia.health = 30
  celeste.regards = { nia: 'trusts' }
  run(world, 8)
  expect(nia.health).toBe(30)
})

test('Marisol goes for somebody she blames and walks past anybody else', () => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 15, z: 16 }, celeste: { x: 16, z: 21 } })
  const { marisol } = world.state.interns
  marisol.regards = { celeste: 'blames' }
  const targets: string[] = []
  world.events.on('hit', ({ intern, by }) => { if (by === 'marisol') targets.push(intern) })
  run(world, 12)
  expect(targets[0]).toBe('celeste')
  expect(targets).not.toContain('nia')
})

test('nobody uses the heal on offer unless they are badly hurt', () => {
  const usesIt = [44, 34].map(health => {
    const world = stage({ celeste: { x: 7, z: 2 } })
    const { celeste } = world.state.interns
    Object.assign(celeste, { health, carrying: ['heal'] })
    world.state.offer.state = 'open'
    run(world, 4)
    return !celeste.carrying.length
  })
  expect(usesIt).toEqual([false, true])
})

// ---- Hidden exits and the last pocket ----

const exitIn = (room: 'G2' | 'G3') => ({ room, position: { ...exitSockets[room]! }, state: 'live' as const })

const aaronBesideAnExit = (seed: number) => {
  const world = stage({ aaron: { x: 23, z: 4 }, celeste: { x: 23, z: 20 }, marisol: { x: 16, z: 22 } }, seed)
  Object.assign(world.state, { open: ['G2', 'G4'], exits: [exitIn('G2')] })
  // Nobody comes to stop him.
  for (const id of ['celeste', 'marisol'] as const) world.state.interns[id].knockedOutUntil = Infinity
  return world
}

test('Aaron is tempted by a hidden exit in some rounds and stays in others', () => {
  const outcomes = Array.from({ length: 12 }, (_, seed) => {
    const world = aaronBesideAnExit(seed + 1)
    run(world, 20)
    return world.state.interns.aaron.outcome
  })
  expect(outcomes).toContain('escaped')
  expect(outcomes).toContain(undefined)
})

test('an escape takes one place and spends the exit', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const world = aaronBesideAnExit(seed)
    run(world, 20)
    const hasLeft = Object.values(world.state.interns).some(({ outcome }) => outcome === 'escaped')
    expect([world.state.slots, world.state.exits![0]!.state]).toEqual(hasLeft ? [1, 'spent'] : [2, 'live'])
  }
})

const meetSomebodyForcingAnExit = (id: 'celeste' | 'aaron' | 'marisol', trusts = false) => {
  const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  const { nia, [id]: rival } = world.state.interns
  world.state.open = ['G1', 'G2', 'G4']
  if (trusts) rival.regards = { nia: 'trusts' }
  let swings = 0
  world.events.on('swing', ({ intern }) => { if (intern === id) swings++ })
  run(world, 6, () => { nia.exitProgress = 0.3 })
  return swings
}

test('Celeste and Marisol fight whoever forces an exit, but not somebody they trust, and Aaron keeps away', () => {
  expect(meetSomebodyForcingAnExit('celeste')).toBeGreaterThan(0)
  expect(meetSomebodyForcingAnExit('marisol')).toBeGreaterThan(0)
  expect(meetSomebodyForcingAnExit('marisol', true)).toBe(0)
  expect(meetSomebodyForcingAnExit('aaron')).toBe(0)
})

const countCelesteEscapes = (health: number) => Array.from({ length: 16 }, (_, seed) => {
  const world = stage({ celeste: { x: 23, z: 4 }, aaron: { x: 1, z: 20 }, marisol: { x: 1, z: 22 } }, seed + 1)
  Object.assign(world.state, { open: ['G1', 'G2', 'G3'], exits: [exitIn('G2')] })
  world.state.interns.celeste.health = health
  run(world, 22)
  return world.state.interns.celeste.outcome
}).filter(outcome => outcome === 'escaped').length

test('with three rooms open, only a badly hurt Celeste gives in to an exit', () => {
  expect(countCelesteEscapes(100)).toBe(0)
  expect(countCelesteEscapes(40)).toBeGreaterThan(0)
}, 30_000)

const celesteWalk = (exits: HiddenExit[]) => {
  const world = stage({ celeste: { x: 7, z: 2 } })
  Object.assign(world.state, { open: ['G1', 'G2'], exits })
  run(world, 3)
  return [world.state.interns.celeste.room, world.state.interns.celeste.position]
}

test('an exit nobody has noticed changes nothing about where they go', () => {
  expect(celesteWalk([exitIn('G2')])).toEqual(celesteWalk([]))
})

/** Somebody passes the bolted way out in G2 or never does, and later it unlocks while they are in G1. */
const comesToGuard = (id: 'celeste' | 'aaron', hasPassedIt: boolean, state: HiddenExit['state'] = 'live') => {
  const exit = exitSockets.G2!
  const world = stage({ [id]: hasPassedIt ? { x: exit.x - 1.5, z: exit.z + 1 } : { x: 4, z: 4 } })
  world.state.open = ['G1', 'G2', 'G4']
  const rival = world.state.interns[id]
  run(world, 0.2)
  Object.assign(rival, { position: { x: 4, z: 4 }, room: 'G1' })
  world.state.exits = [{ ...exitIn('G2'), state }]
  let nearFor = 0
  run(world, 40, () => { if (distance(rival.position, exit) < 5) nearFor += tickSeconds })
  return nearFor
}

test('Celeste goes back to a way out she passed and guards it once it unlocks', () => {
  expect(comesToGuard('celeste', true)).toBeGreaterThan(20)
  expect(comesToGuard('celeste', false)).toBeLessThan(10)
})

test('one guard is enough for a way out', () => {
  const exit = exitSockets.G2!
  const world = stage({ celeste: { x: exit.x - 1.5, z: exit.z + 1 }, nolan: { x: exit.x - 2.5, z: exit.z + 1.5 } })
  const { celeste, nolan } = world.state.interns
  Object.assign(world.state, { open: ['G1', 'G2', 'G4'], exits: [exitIn('G2')] })
  let bothFor = 0
  run(world, 40, () => {
    if ([celeste, nolan].every(({ position }) => distance(position, exit) < 3.2)) bothFor += tickSeconds
  })
  expect(bothFor).toBeLessThan(20)
})

test('nobody guards a way out that stayed bolted, and Aaron guards none', () => {
  expect(comesToGuard('celeste', true, 'spent')).toBeLessThan(15)
  expect(comesToGuard('aaron', true)).toBeLessThan(15)
})

/** Celeste is at odds with Aaron in front of her, while Nia forces a way out through the door in G2. */
const quarrelWhileNiaLeaves = (isForcing: boolean) => {
  const exit = exitSockets.G2!
  const world = stage({ celeste: { x: 9, z: 4 }, aaron: { x: 7, z: 4 }, nia: { ...exit } })
  const { celeste, nia } = world.state.interns
  world.state.open = ['G1', 'G2', 'G4']
  celeste.regards = { aaron: 'blames' }
  run(world, 1)
  let nearest = Infinity
  run(world, 8, () => {
    if (isForcing) nia.exitProgress = 0.3
    if (isForcing && Math.round(world.state.now * 60) % 120 === 0) world.events.emit('diversion', { position: { ...exit }, by: 'nia', from: 'exit' })
    nearest = Math.min(nearest, distance(celeste.position, exit))
  })
  return nearest
}

test('Celeste drops a quarrel to stop somebody who is getting out', () => {
  expect(quarrelWhileNiaLeaves(false)).toBeGreaterThan(6)
  expect(quarrelWhileNiaLeaves(true)).toBeLessThan(3)
})

/** Celeste stops Nia and then sees her get up. Nia tries the way out again, or stays away from it. */
const beatenTwice = (goesBack: boolean) => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 14.4 } })
  const { nia, celeste } = world.state.interns
  world.state.open = ['G1', 'G2', 'G4']
  let isTrying = true
  const falls = () => {
    nia.health = Math.min(nia.health, 10)
    const before = nia.knockedOutUntil
    run(world, 12, () => {
      if (nia.knockedOutUntil === before) nia.exitProgress = isTrying ? 0.3 : undefined
      else nia.exitProgress = undefined
    })
  }
  falls()
  expect([nia.knockedOutUntil !== undefined, nia.outcome]).toEqual([true, undefined])
  run(world, 20)
  expect(nia.outcome).toBeUndefined()
  isTrying = goesBack
  Object.assign(nia, { knockedOutUntil: undefined, position: { x: 16, z: 14.4 } })
  Object.assign(celeste, { position: { x: 16, z: 13 }, room: roomOf({ x: 16, z: 13 }), facing: 0 })
  falls()
  run(world, 20)
  return nia.outcome
}

test('Celeste spares somebody she stops at a way out, but not when they try again', () => {
  expect(beatenTwice(false)).toBeUndefined()
  expect(['dead', 'incapacitated']).toContain(beatenTwice(true)!)
})

test('an awake rival stays inside the last safe circle while it shrinks', () => {
  for (const id of ['celeste', 'aaron', 'marisol'] as const)
    for (let seed = 1; seed <= 3; seed++) {
      const world = stage({ [id]: { x: 15.2, z: 22 } }, seed)
      const rival = world.state.interns[id]
      const centre = { x: 22, z: 14 }
      const pocket = { room: 'G4' as const, centre, radius: 12, startRadius: 12, shrinksAt: 0, endsAt: 60 }
      Object.assign(world.state, { open: ['G4'], pocket })
      let furthestOutside = -Infinity
      run(world, 55, () => {
        pocket.radius = 12 * (1 - world.state.now / 60)
        furthestOutside = Math.max(furthestOutside, distance(rival.position, centre) - pocket.radius)
      })
      expect([id, seed, furthestOutside <= 0]).toEqual([id, seed, true])
    }
})

// ---- The whole round ----

const readsPickupFrom = (nia: Point) => {
  const world = stage({ celeste: { x: 15.8, z: 6 }, nia })
  world.state.now = 20
  world.state.pickups = [heal({ x: 16, z: 10.5 })]
  run(world, 6)
  expect(world.state.pickups[0]!.takenBy).toBe('celeste')
  return world.state.notices.some(notice => notice.text === 'Celeste took the heal.')
}

test('the player reads that a rival took the heal only when they could see it', () => {
  // Nia faces +Z in both.
  expect([readsPickupFrom({ x: 15, z: 4 }), readsPickupFrom({ x: 1, z: 1 })]).toEqual([true, false])
})

const playRound = () => {
  const simulation = createSimulation(21, 'normal')
  const { nia } = simulation.state.interns
  for (let tick = 0; tick < 100 / tickSeconds; tick++)
    simulation.step({ ...idleInput, sprint: tick % 300 < 60, move: direction(nia.position, { x: 7, z: 8 + (tick % 600) / 60 }) })
  return JSON.stringify(simulation.state)
}

test('a rival who knocks out or loses track of nobody still replays the same round', () => {
  expect(playRound()).toBe(playRound())
})

test('a heading and a facing agree', () => {
  for (const heading of [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: -0.6, z: -0.8 }]) {
    const world = stage({ marisol: { x: 7, z: 9 } })
    walk(world, world.state.interns.marisol, heading, 'walk', tickSeconds)
    const back = headingOf(world.state.interns.marisol.facing)
    expect(distance(back, heading)).toBeLessThan(1e-5)
  }
  expect(move({ health: 100, stamina: 100, restedFor: 9 }, 'sprint', 0).heardWithin).toBe(14)
})

// ---- June, Nolan, Yara and Ellis ----

const hearsStepsOf = (id: 'june' | 'nolan', metres: number) => {
  const world = stage({ marisol: { x: 7, z: 1 }, [id]: { x: 7, z: 1 + metres } })
  const { marisol, [id]: walker } = world.state.interns
  // Marisol looks the other way, so she can only hear them.
  marisol.facing = Math.PI
  run(world, tickSeconds)
  world.events.emit('step', { intern: id, gait: 'quiet', position: { ...walker.position } })
  run(world, tickSeconds)
  return marisol.mood !== 'unaware'
}

test('June’s quiet steps carry less far than anybody else’s', () => {
  expect(hearsStepsOf('nolan', 1.9)).toBe(true)
  expect(hearsStepsOf('june', 1.9)).toBe(false)
})

const gaitsOf = (id: InternId) => {
  const world = stage({ [id]: { x: 7, z: 2 } })
  const gaits = new Set<string>()
  run(world, 20, () => gaits.add(world.state.interns[id].gait))
  return [...gaits].filter(gait => gait !== 'still')
}

test('June and Nolan walk quietly when nothing is urgent, and Yara does not', () => {
  expect(gaitsOf('june')).toEqual(['quiet'])
  expect(gaitsOf('nolan')).toEqual(['quiet'])
  expect(gaitsOf('yara')).toEqual(['walk'])
})

const attacksWithEdgeOf = (id: 'yara' | 'ellis', health: number) => {
  const world = stage({ [id]: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  world.state.open = ['G2', 'G3', 'G4']
  world.state.interns.nia.health = health
  let swings = 0
  world.events.on('swing', () => { swings++ })
  run(world, 6)
  return swings > 0
}

test('Yara strikes at a smaller advantage than Ellis, who waits for a clear one', () => {
  expect(attacksWithEdgeOf('yara', 70)).toBe(true)
  expect(attacksWithEdgeOf('ellis', 70)).toBe(false)
  expect(attacksWithEdgeOf('ellis', 40)).toBe(true)
})

const swingsAmong = (others: number) => {
  const world = stage({ yara: { x: 16, z: 13 }, nia: { x: 16, z: 18 } })
  world.state.open = ['G2', 'G3', 'G4']
  world.state.interns.nia.health = 95
  // The rest are out of sight and out cold, but still in the contest.
  for (const id of (['aaron', 'marisol', 'june', 'nolan', 'ellis'] as const).slice(0, others))
    Object.assign(world.state.interns[id], { outcome: undefined, knockedOutUntil: Infinity })
  let swings = 0
  world.events.on('swing', () => { swings++ })
  run(world, 6)
  return swings
}

test('a full contest makes a rival bolder than a small one', () => {
  expect(swingsAmong(0)).toBe(0)
  expect(swingsAmong(5)).toBeGreaterThan(0)
})

function playIdle(simulation: ReturnType<typeof createSimulation>) {
  const { state } = simulation
  for (let tick = 0; tick < 320 / tickSeconds && state.phase === 'playing'; tick++)
    simulation.step({ ...idleInput, sceneFinished: state.scenes.playing !== undefined })
}

test.each([1, 2, 3])('in a whole round with seed %i no awake rival is caught by the gas', seed => {
  const simulation = createSimulation(seed, 'normal')
  const { state, events } = simulation
  const lastKnockout = new Map<InternId, number>()
  const caught: string[] = []
  events.on('knockout', ({ intern }) => lastKnockout.set(intern, state.now))
  events.on('outcome', ({ intern, outcome }) => {
    const wasOut = state.now - (lastKnockout.get(intern) ?? -Infinity) < 25
    if (intern !== 'nia' && outcome === 'dead' && !wasOut && !state.open.includes(state.interns[intern].room)) caught.push(intern)
  })
  playIdle(simulation)
  expect(caught).toEqual([])
}, 30_000)

test('a rival can end the run of a badly hurt player who never moves', () => {
  const endings = new Set<string>()
  for (let seed = 1; seed <= 12 && !endings.has('fight'); seed++) {
    const simulation = createSimulation(seed, 'severely-injured')
    playIdle(simulation)
    endings.add(simulation.state.lostTo ?? simulation.state.phase)
  }
  expect(endings).toContain('fight')
}, 60_000)

test('nobody searches a shelf while the last clean air shrinks', () => {
  const world = stage({ marisol: { x: 17, z: 14.5 } })
  world.state.now = 20
  world.state.shelves = [{ id: 'shelf', name: 'shelf', room: 'G4', position: { x: 17, z: 13.4 }, checkedBy: [] }]
  const pocket = { room: 'G4' as const, centre: { x: 22, z: 14 }, radius: 9, startRadius: 9, shrinksAt: 0, endsAt: 90 }
  Object.assign(world.state, { open: ['G4'], pocket })
  run(world, 40)
  expect(world.state.shelves[0]!.checkedBy).toEqual([])
})

test('nobody turns back and forth beside a door that is about to close', () => {
  // The way across the lobby runs close by the door to the closing visitor administration.
  for (const [now, sealsAt] of [[0, 30], [0, 6]] as const) {
    const world = stage({ marisol: { x: 9, z: 10.5 } })
    const { marisol } = world.state.interns
    world.state.now = now
    world.state.warning = { closing: ['G3'], retained: ['G1', 'G2', 'G4'], routes: { G3: ['G3', 'G1'] }, issuedAt: now, sealsAt }
    marisol.errand = { x: 1, z: 10.5 }
    let [turns, before, way] = [0, { ...marisol.position }, { x: 0, z: 0 }]
    run(world, sealsAt - now, () => {
      const step = { x: marisol.position.x - before.x, z: marisol.position.z - before.z }
      before = { ...marisol.position }
      if (Math.hypot(step.x, step.z) < 0.005) return
      if (step.x * way.x + step.z * way.z < 0) turns++
      way = step
    })
    expect(turns).toBeLessThan(4)
    expect(marisol.room).toBe('G1')
  }
})

test('a rival greets Nia differently as the shift goes on, and never twice with the same words', () => {
  const world = stage({ marisol: { x: 7, z: 2 }, nia: { x: 7, z: 4 } })
  const { noticed, again, late } = temperaments.marisol.lines
  const meet = () => {
    const before = world.state.notices.at(-1)?.id ?? -1
    Object.assign(world.state.interns.marisol, { mood: 'unaware', position: { x: 7, z: 2 }, facing: 0 })
    world.state.interns.nia.position = { x: 7, z: 4 }
    run(world, 2)
    world.state.now += 60
    return world.state.notices.filter(({ id, kind }) => id > before && kind === 'speech').map(({ text }) => text)
  }
  const greetings = [...noticed, ...again, ...late]
  const heard = Array.from({ length: 6 }, meet).flat().filter(text => greetings.includes(text))
  expect(noticed).toContain(heard[0]!)
  expect(heard.slice(1).every(text => again.includes(text))).toBe(true)
  expect(new Set(heard).size).toBe(heard.length)
  expect(heard.length).toBe(1 + again.length)
  world.state.open = world.state.open.slice(0, Math.floor(world.state.roundRooms.length / 2))
  expect(meet().filter(text => late.includes(text))).toHaveLength(1)
})

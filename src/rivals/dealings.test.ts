import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepCombat } from '../combat/combat.ts'
import { distance } from '../simulation/points.ts'
import { roomOf } from '../simulation/geometry.ts'
import { setRegard } from '../simulation/regards.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { makeTruce } from './dealings.ts'
import { mindOf } from './mind.ts'
import { stepRivals } from './rivals.ts'

function stage(places: Partial<Record<InternId, Point>>, open: World['state']['open'], seed = 5): World {
  const random = seededRandom(seed)
  const state = startState(seed, 'normal', random)
  Object.assign(state, { pickups: [], open })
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

// ---- Truces ----

/** Celeste and Aaron face each other near Nia. Some seeds agree and some refuse. */
const meeting = (seed: number, open: World['state']['open'] = ['G2', 'G3', 'G4']) => {
  const world = stage({ celeste: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 }, nia: { x: 19.5, z: 13.5 } }, open, seed)
  world.state.interns.aaron.facing = Math.PI
  return world
}
const seeds = Array.from({ length: 16 }, (_, index) => index + 1)
const trust = ({ state: { interns } }: World) => [interns.celeste.regards?.aaron, interns.aaron.regards?.celeste]
function agreed(): World {
  for (const seed of seeds) {
    const world = meeting(seed)
    run(world, 2)
    if (trust(world).includes('trusts')) return world
  }
  throw new Error('No seed led to a truce.')
}

test('two rivals who meet under pressure sometimes agree on a truce, out loud', () => {
  const results = seeds.map(seed => {
    const world = meeting(seed)
    run(world, 2)
    return [heard(world, /Celeste: .*truce/i) ? 'asked' : 'silent', ...trust(world)].join()
  })
  expect(new Set(results)).toEqual(new Set(['asked,trusts,trusts', 'asked,,', 'silent,,']))
})

/** In how many rounds Celeste and Aaron agree, when Aaron may already have promised June the same. */
const countTruces = (open: World['state']['open'], hasPartner: boolean) => seeds.filter(seed => {
  const world = meeting(seed, open)
  if (hasPartner) {
    Object.assign(world.state.interns.june, { outcome: undefined, knockedOutUntil: 999, position: { x: 25, z: 1 }, room: 'G2' })
    makeTruce(world, world.state.interns.june, world.state.interns.aaron)
  }
  run(world, 2)
  return trust(world).includes('trusts')
}).length

test('once half of the rooms are shut, nobody who has a partner makes a second promise', () => {
  expect(countTruces(['G2', 'G3', 'G4'], true)).toBeGreaterThan(0)
  expect(countTruces(['G2', 'G4'], false)).toBeGreaterThan(0)
  expect(countTruces(['G2', 'G4'], true)).toBe(0)
})

test('nobody offers a truce before the first warning', () => {
  const world = meeting(1, ['G1', 'G2', 'G3', 'G4'])
  run(world, 3)
  expect(heard(world, /truce/i)).toBe(false)
})

test('a truce ends as agreed when the next room seals, with no hard feelings', () => {
  const world = agreed()
  world.state.open = ['G2', 'G4']
  run(world, tickSeconds)
  expect(trust(world)).toEqual([undefined, undefined])
})

test('Celeste breaks a truce when her partner is weak, and the partner blames her', () => {
  const world = agreed()
  const { aaron, celeste } = world.state.interns
  aaron.health = 40
  run(world, 0.5, () => {
    Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 })
    Object.assign(aaron, { position: { x: 16, z: 15.5 } })
  })
  expect(heard(world, /Celeste: .*deal is off/i)).toBe(true)
  expect(trust(world)).toEqual([undefined, 'blames'])
})

test('a blow between partners breaks the truce too', () => {
  const world = agreed()
  world.events.emit('hit', { intern: 'celeste', by: 'aaron', damage: 14 })
  run(world, tickSeconds * 2)
  expect(trust(world)).toEqual(['blames', undefined])
})

test('somebody who saw Marisol keep a truce always accepts the next one', () => {
  const second = seeds.map(seed => {
    const world = stage({ marisol: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 } }, ['G1', 'G2', 'G4'], seed)
    const { marisol, aaron } = world.state.interns
    const meet = () => {
      Object.assign(marisol, { position: { x: 16, z: 13 }, room: 'G4', facing: 0 })
      Object.assign(aaron, { position: { x: 16, z: 15.5 }, room: 'G4', facing: Math.PI })
    }
    meet()
    run(world, 2, meet)
    const isFirstKept = aaron.regards?.marisol === 'trusts'
    world.state.open = ['G2', 'G4']
    run(world, 2, meet)
    return { isFirstKept, isSecondAccepted: aaron.regards?.marisol === 'trusts' }
  })
  const kept = second.filter(({ isFirstKept }) => isFirstKept)
  expect(kept.length).toBeGreaterThan(0)
  expect(kept.every(({ isSecondAccepted }) => isSecondAccepted)).toBe(true)
  expect(second.every(({ isSecondAccepted }) => isSecondAccepted)).toBe(false)
})

test('backing Celeste buys a truce with her until the next room seals', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15 } }, ['G2', 'G4'])
  Object.assign(world.state.offer, { state: 'resolved', choice: 'back-accusation' })
  run(world, 6)
  expect(heard(world, /Celeste: .*I owe you/)).toBe(true)
  expect(world.state.interns.nia.health).toBe(100)
  Object.assign(world.state.interns.celeste, { position: { x: 16, z: 13 }, room: 'G4' })
  world.state.open = ['G4']
  world.state.pocket = { room: 'G4', centre: { x: 16, z: 15 }, radius: 30, startRadius: 30, shrinksAt: 0, endsAt: 200 }
  run(world, 8)
  expect(world.state.interns.nia.health).toBeLessThan(100)
})

// ---- A shared warning ----

const closing = (world: World) => {
  world.state.warning = {
    closing: ['G4'], retained: ['G1', 'G2', 'G3'], routes: { G4: ['G4', 'G2'] }, issuedAt: 0, sealsAt: 60,
  }
}

test('Marisol tells Nia which way to go when the room is closing', () => {
  const world = stage({ marisol: { x: 19.2, z: 20 }, nia: { x: 19.2, z: 15.5 } }, ['G1', 'G2', 'G3', 'G4'])
  world.state.interns.marisol.facing = Math.PI
  closing(world)
  run(world, 2)
  expect(heard(world, /Marisol: Nia, .*Client meeting suite/)).toBe(true)
  run(world, 3)
  expect(world.state.notices.filter(({ text }) => text.startsWith('Marisol: Nia,'))).toHaveLength(1)
})

const secondsInsideFor = (hasMarisol: boolean) => {
  const world = stage({ aaron: { x: 19.2, z: 15.5 }, ...(hasMarisol ? { marisol: { x: 19.2, z: 20 } } : {}) }, ['G1', 'G2', 'G3', 'G4'])
  closing(world)
  const { aaron, marisol } = world.state.interns
  marisol.facing = Math.PI
  aaron.errand = { x: 19.2, z: 15 }
  let inside = 0
  run(world, 50, () => { if (aaron.room === 'G4') inside += tickSeconds })
  return inside
}

test('a warned rival leaves earlier than they would have', () => {
  expect(secondsInsideFor(true)).toBeLessThan(secondsInsideFor(false) - 5)
})

/** Aaron is hurt in a closing room, and Celeste stands in front of him with a heal. */
const hurtInClosingRoom = (hasCheckedTheWay: boolean, health = 45, { knowsTheWay = false, prepare = () => undefined }: { knowsTheWay?: boolean; prepare?: (world: World) => void } = {}) => {
  const world = stage({ celeste: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 }, nia: { x: 19.5, z: 13.5 } }, ['G1', 'G2', 'G3', 'G4'])
  const { celeste, aaron } = world.state.interns
  Object.assign(aaron, { facing: Math.PI, health })
  celeste.carrying = ['heal']
  world.state.warning = { closing: ['G4'], retained: ['G1', 'G2', 'G3'], routes: { G4: ['G4', 'G2'] }, issuedAt: 0, sealsAt: 60 }
  if (knowsTheWay) mindOf(aaron, 0).visitedAt.set('G2', 0)
  if (hasCheckedTheWay) mindOf(celeste, 0).visitedAt.set('G2', 0)
  prepare(world)
  run(world, 1.5, () => {
    Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 })
    Object.assign(aaron, { position: { x: 16, z: 15.5 }, facing: Math.PI })
  })
  return world
}

test('Celeste buys a truce with a way out she checked, and keeps her heal', () => {
  const world = hurtInClosingRoom(true)
  expect(heard(world, /Aaron: .*need a way out/)).toBe(true)
  expect(heard(world, /Celeste: Aaron, Client meeting suite is clear. I checked/)).toBe(true)
  expect(trust(world)).toEqual(['trusts', 'trusts'])
  expect(world.state.interns.celeste.carrying).toEqual(['heal'])
})

test('Celeste does not sell a way out that she has not seen, or one that nobody needs', () => {
  const unseen = hurtInClosingRoom(false)
  expect(heard(unseen, /Aaron: .*need a way out/)).toBe(true)
  expect(heard(unseen, /I checked/)).toBe(false)
  const unneeded = hurtInClosingRoom(true, 100, { knowsTheWay: true })
  expect(heard(unneeded, /need a way out|which way|I checked/)).toBe(false)
})

test('somebody who has never been through the way out needs it too', () => {
  const world = hurtInClosingRoom(true, 100)
  expect(heard(world, /Aaron: .*which way/)).toBe(true)
  expect(heard(world, /Celeste: Aaron, .*I checked/)).toBe(true)
})

test('Celeste sells a way out to Nia, and leaves her alone until the room shuts', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15.5 } }, ['G1', 'G2', 'G4'])
  const { celeste, nia } = world.state.interns
  Object.assign(celeste, { facing: 0 })
  world.state.warning = { closing: ['G4'], retained: ['G1', 'G2'], routes: { G4: ['G4', 'G2'] }, issuedAt: 0, sealsAt: 60 }
  mindOf(celeste, 0).visitedAt.set('G2', 0)
  run(world, 5, () => Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 }))
  expect(heard(world, /Celeste: Nia, Client meeting suite is clear. I checked/)).toBe(true)
  expect(celeste.regards?.nia).toBe('trusts')
  expect(nia.health).toBe(100)
})

// ---- Accusations ----

/** Aaron lies knocked out beside Nia. Marisol arrives and did not see who did it. */
const bodyFound = (hasWitness: boolean) => {
  const world = stage({
    marisol: { x: 16, z: 13 }, nia: { x: 16, z: 18 }, aaron: { x: 16.8, z: 18.5 },
    ...(hasWitness ? { celeste: { x: 15, z: 14 } } : {}),
  }, ['G2', 'G4'])
  world.state.interns.aaron.knockedOutUntil = 999
  return world
}

test('Marisol blames whoever stands over somebody hurt, says so, and goes after them', () => {
  const world = bodyFound(false)
  run(world, 1.5)
  expect(heard(world, /Marisol: Nia, .*Aaron/)).toBe(true)
  expect(world.state.interns.marisol.regards?.nia).toBe('blames')
  run(world, 3)
  expect(distance(world.state.interns.marisol.position, world.state.interns.nia.position)).toBeLessThan(2.5)
})

test('a listener who believes the accusation blames the same person', () => {
  const world = bodyFound(true)
  run(world, 1.5)
  expect(world.state.interns.celeste.regards?.nia).toBe('blames')
})

test('somebody who saw what really happened sets the accuser straight', () => {
  const world = stage({
    marisol: { x: 16, z: 13 }, aaron: { x: 17, z: 19.5 }, celeste: { x: 16, z: 21.5 }, nia: { x: 16, z: 20 },
  }, ['G2', 'G4'])
  const { marisol, aaron, nia, celeste } = world.state.interns
  // Marisol has her back turned, so only Aaron watches Celeste do it.
  marisol.facing = Math.PI
  aaron.facing = -Math.PI / 6
  celeste.regards = { nia: 'trusts', aaron: 'trusts', marisol: 'trusts' }
  const hold = () => {
    Object.assign(aaron, { position: { x: 17, z: 19.5 }, facing: -Math.PI / 6 })
    Object.assign(marisol, { position: { x: 16, z: 13 }, facing: Math.PI })
  }
  run(world, 1, hold)
  world.events.emit('hit', { intern: 'nia', by: 'celeste', damage: 34 })
  run(world, tickSeconds, hold)
  nia.knockedOutUntil = 999
  run(world, tickSeconds, hold)
  // Celeste walks off, and Marisol finds Aaron beside the body.
  Object.assign(celeste, { position: { x: 25, z: 1 }, room: 'G2' })
  run(world, 1.5, () => {
    Object.assign(aaron, { position: { x: 17, z: 19.5 } })
    Object.assign(marisol, { position: { x: 16, z: 14 }, facing: 0 })
  })
  // The two may agree a truce straight after, so look only at the blame.
  expect(marisol.regards?.celeste).toBe('blames')
  expect(marisol.regards?.nia).toBeUndefined()
  expect(aaron.regards?.marisol).toBeUndefined()
})

test('somebody who wakes up tells the rival who blamed the wrong person', () => {
  const world = stage({ marisol: { x: 25, z: 1 }, aaron: { x: 16, z: 18.5 }, celeste: { x: 16, z: 20 }, nia: { x: 17, z: 18.5 } }, ['G2', 'G4'])
  const { marisol, aaron, celeste } = world.state.interns
  run(world, tickSeconds)
  aaron.knockedOutUntil = 999
  world.events.emit('hit', { intern: 'aaron', by: 'celeste', damage: 34 })
  run(world, tickSeconds)
  Object.assign(celeste, { position: { x: 25, z: 1 }, room: 'G2' })
  Object.assign(marisol, { position: { x: 16, z: 14.5 }, room: 'G4', facing: 0 })
  run(world, 1.5, () => Object.assign(marisol, { position: { x: 16, z: 14.5 }, facing: 0 }))
  expect(marisol.regards?.nia).toBe('blames')
  aaron.knockedOutUntil = undefined
  run(world, 1.5, () => {
    Object.assign(marisol, { position: { x: 16, z: 15.5 }, facing: 0 })
    Object.assign(aaron, { position: { x: 16, z: 18.5 }, facing: Math.PI })
  })
  expect(heard(world, /Aaron: It wasn’t Nia. Celeste did this to me/)).toBe(true)
  // The two may also agree a truce by now, which is another matter.
  expect(marisol.regards?.nia).toBeUndefined()
  expect(marisol.regards?.celeste).toBe('blames')
})

test('blame that the story set stays when an accusation about the same person fades', () => {
  const world = bodyFound(false)
  const { marisol, nia } = world.state.interns
  run(world, 1.5)
  expect(marisol.regards?.nia).toBe('blames')
  setRegard(marisol, 'nia', 'blames', true)
  nia.outcome = 'incapacitated'
  run(world, 65)
  expect(marisol.regards?.nia).toBe('blames')
})

const swingsAtNia = (wasAttacked: boolean) => {
  const world = stage({ aaron: { x: 16, z: 15.5 }, celeste: { x: 16, z: 13 }, nia: { x: 25, z: 1 } }, ['G1', 'G2', 'G3', 'G4'])
  const { aaron, celeste, nia } = world.state.interns
  aaron.facing = Math.PI
  run(world, tickSeconds)
  // Celeste was not there when it happened.
  if (wasAttacked) world.events.emit('hit', { intern: 'aaron', by: 'nia', damage: 14 })
  run(world, 1.5, () => {
    Object.assign(aaron, { position: { x: 16, z: 15.5 }, facing: Math.PI })
    Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 })
  })
  aaron.outcome = 'escaped'
  Object.assign(nia, { position: { x: 16, z: 17 }, room: 'G4' })
  run(world, 1, () => { celeste.facing = 0 })
  let swings = 0
  world.events.on('swing', () => { swings++ })
  run(world, 6)
  return swings
}

test('somebody attacked for no reason tells the next person, who then needs less of an edge to act', () => {
  expect(swingsAtNia(false)).toBe(0)
  expect(swingsAtNia(true)).toBeGreaterThan(0)
})

test('people pass on the same warning in different words', () => {
  const world = stage({ aaron: { x: 16, z: 15.5 }, celeste: { x: 16, z: 13 }, ellis: { x: 14.8, z: 14.2 }, nia: { x: 19.5, z: 13.5 } }, ['G1', 'G2', 'G3', 'G4'])
  const { aaron, celeste, ellis } = world.state.interns
  run(world, tickSeconds)
  world.events.emit('hit', { intern: 'aaron', by: 'nia', damage: 14 })
  const lines = new Set<string>()
  run(world, 4, () => {
    Object.assign(aaron, { position: { x: 16, z: 15.5 }, facing: Math.PI })
    Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 })
    Object.assign(ellis, { position: { x: 14.8, z: 14.2 }, facing: Math.PI / 2 })
    for (const { kind, text } of world.state.notices) if (kind === 'speech' && text.includes('Nia')) lines.add(text.replace(/Celeste|Ellis/, 'you'))
  })
  expect(lines.size).toBe(2)
})

test('blame fades', () => {
  const world = bodyFound(false)
  run(world, 1.5)
  world.state.interns.nia.outcome = 'incapacitated'
  run(world, 65)
  expect(world.state.interns.marisol.regards?.nia).toBeUndefined()
})

// ---- June, Nolan, Yara and Ellis ----

/** Aaron lies knocked out beside Nia, and Nolan did it. Marisol arrives with a listener beside her. */
const nolansWork = (isNolanNear: boolean) => {
  const world = stage({ marisol: { x: 16, z: 13 }, nia: { x: 17, z: 18.5 }, aaron: { x: 16, z: 18.5 }, nolan: { x: 16, z: 21 }, june: { x: 15.2, z: 13 } }, ['G2', 'G4'])
  const { marisol, aaron, june, nolan } = world.state.interns
  const away = () => {
    Object.assign(marisol, { facing: Math.PI })
    Object.assign(june, { facing: Math.PI })
  }
  run(world, tickSeconds, away)
  aaron.knockedOutUntil = 999
  world.events.emit('hit', { intern: 'aaron', by: 'nolan', damage: 34 })
  run(world, tickSeconds, away)
  const at = isNolanNear ? { x: 16, z: 21 } : { x: 25, z: 1 }
  Object.assign(nolan, { position: at, room: roomOf(at) })
  run(world, 1.5, () => {
    Object.assign(marisol, { position: { x: 16, z: 14.5 }, facing: 0 })
    Object.assign(june, { position: { x: 15.2, z: 13 }, facing: Math.PI })
    Object.assign(nolan, { position: { ...at } })
  })
  return world
}

test('Nolan owns up when somebody else is blamed for what he did', () => {
  const world = nolansWork(true)
  expect(heard(world, /Nolan: Leave them out of it. That was me/)).toBe(true)
  expect(world.state.interns.marisol.regards).toEqual({ nolan: 'blames' })
})

test('June does not take somebody’s word for an accusation', () => {
  const world = nolansWork(false)
  expect(world.state.interns.marisol.regards?.nia).toBe('blames')
  expect(world.state.interns.june.regards?.nia).toBeUndefined()
})

test('June warns whoever is with her in a closing room', () => {
  const world = stage({ june: { x: 19.2, z: 20 }, nia: { x: 19.2, z: 15.5 } }, ['G1', 'G2', 'G3', 'G4'])
  world.state.interns.june.facing = Math.PI
  closing(world)
  run(world, 2)
  expect(heard(world, /June: Nia, .*Client meeting suite/)).toBe(true)
})

test('Yara never breaks a truce she offered, however weak her partner is', () => {
  const truces = seeds.map(seed => {
    const world = stage({ yara: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 }, nia: { x: 19.5, z: 13.5 } }, ['G2', 'G3', 'G4'], seed)
    const { yara, aaron } = world.state.interns
    aaron.facing = Math.PI
    run(world, 2)
    if (yara.regards?.aaron !== 'trusts') return undefined
    aaron.health = 5
    run(world, 0.5, () => {
      Object.assign(yara, { position: { x: 16, z: 13 }, facing: 0 })
      Object.assign(aaron, { position: { x: 16, z: 15.5 } })
    })
    return yara.regards?.aaron
  }).filter(each => each !== undefined)
  expect(truces.length).toBeGreaterThan(0)
  expect(new Set(truces)).toEqual(new Set(['trusts']))
})

test('Ellis pays for a truce with a heal he saw, and the other can then go for it', () => {
  const deals = seeds.map(seed => {
    const world = stage({ ellis: { x: 16, z: 13 }, aaron: { x: 16, z: 15.5 }, nia: { x: 19.5, z: 13.5 } }, ['G2', 'G3', 'G4'], seed)
    const { ellis, aaron } = world.state.interns
    aaron.facing = Math.PI
    mindOf(ellis, 0).heals.set('heal-9', { x: 22, z: 4 })
    run(world, 2)
    return { isAsked: heard(world, /Ellis: Aaron, I saw a heal in/), isAgreed: aaron.regards?.ellis === 'trusts', knows: mindOf(aaron, 0).heals.has('heal-9') }
  })
  expect(deals.some(({ isAsked }) => isAsked)).toBe(true)
  for (const { isAsked, isAgreed, knows } of deals) expect([isAgreed, knows]).toEqual([isAsked, isAsked])
})

test('a deal made in the middle of a fight ends the fight', () => {
  for (const seed of seeds) {
    const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 14.4 } }, ['G2', 'G3', 'G4'], seed)
    const { nia } = world.state.interns
    let blows = 0
    world.events.on('hit', ({ intern }) => { if (intern === 'nia') blows++ })
    mindOf(world.state.interns.celeste, 0).grudges.set('nia', 60)
    run(world, 1)
    nia.health = 60
    Object.assign(world.state.offer, { state: 'resolved', choice: 'back-accusation' })
    run(world, 0.5)
    const before = blows
    run(world, 12)
    expect(blows).toBe(before)
  }
})

test('a new deal is kept for its full time, whatever was promised before it', () => {
  const world = stage({ celeste: { x: 16, z: 13 }, nia: { x: 16, z: 15 } }, ['G2', 'G3', 'G4'])
  const { nia, celeste } = world.state.interns
  Object.assign(nia, { health: 40, surrender: { to: 'celeste', since: 0, offers: 'leave' } })
  mindOf(celeste, 0).answer = { id: 'nia', since: 0, at: 0.5, isYes: true }
  const stay = () => {
    Object.assign(celeste, { position: { x: 16, z: 13 }, facing: 0 })
    Object.assign(nia, { position: { x: 16, z: 15 } })
  }
  run(world, 10, stay)
  expect(celeste.regards?.nia).toBe('trusts')
  Object.assign(world.state.offer, { state: 'resolved', choice: 'back-accusation' })
  run(world, 18, stay)
  expect(heard(world, /I owe you/)).toBe(true)
  expect(celeste.regards?.nia).toBe('trusts')
})

test('buying a truce with a way out settles an older score', () => {
  const world = hurtInClosingRoom(true, 45, { prepare: ({ state: { interns } }) => {
    mindOf(interns.celeste, 0).grudges.set('aaron', 60)
    mindOf(interns.aaron, 0).grudges.set('celeste', 60)
  } })
  expect(heard(world, /I checked/)).toBe(true)
  const { celeste, aaron } = world.state.interns
  expect([celeste, aaron].map(each => mindOf(each, world.state.now).grudges.size)).toEqual([0, 0])
})

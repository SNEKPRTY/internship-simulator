import { combatRules, headingOf } from '../combat/combat.ts'
import { copierRules } from '../exits/copier.ts'
import { handOf, isWeapon } from '../items/inventory.ts'
import { move, type Gait } from '../interns/movement.ts'
import type { RoomId } from '../office/office.ts'
import { onMapOf, roomOf } from '../simulation/geometry.ts'
import { canHear, canSee, sightRules } from '../simulation/perception.ts'
import { add, distance, scale } from '../simulation/points.ts'
import type { Intern, InternId, Point } from '../simulation/types.ts'
import { activeInterns, isKnockedOut, type World } from '../simulation/world.ts'
import type { Mind } from './mind.ts'
import { temperaments, type RivalId } from './temperaments.ts'

export const senseRules = {
  /** June's quiet steps carry this share of anybody else's, at the same health. */
  junesQuietShare: 0.5,
  swingHeardWithin: 5, knockoutHeardWithin: 7,
  quietShare: 0.6, sprintShare: 1.6,
  glimpse: 0.35, forgetsIn: 2,
  /** How long somebody who slips out of view still counts as seen. */
  grace: 0.5,
  grudgeSeconds: 40,
  /** A blow this soon after one from the other side is an answer, not an attack. */
  answersWithin: 20,
  /** A sound this near to somebody just seen, this recently, is no news. */
  expectedWithin: 6, expectedFor: 8,
} as const

type Noise = { at: Point; room: RoomId; within: number; by?: InternId; isAlarming: boolean }
export type Blow = { victim: InternId; by: InternId }
export type Swing = { by: InternId; isHeavy: boolean }
export type Heard = { noises: Noise[]; blows: Blow[]; swings: Swing[]; knockouts: Blow[] }

const ears = new WeakMap<World, Heard>()

/** Everything that made a sound since the last call. The first call starts listening. */
export function listen(world: World): Heard {
  const known = ears.get(world)
  const now: Heard = { noises: [], blows: [], swings: [], knockouts: [] }
  if (known) {
    now.noises = known.noises.splice(0)
    now.blows = known.blows.splice(0)
    now.swings = known.swings.splice(0)
    now.knockouts = known.knockouts.splice(0)
    return now
  }
  const heard: Heard = { noises: [], blows: [], swings: [], knockouts: [] }
  ears.set(world, heard)
  const { events, state } = world
  const make = (at: Point, within: number, by?: InternId, isAlarming = true) =>
    heard.noises.push({ at: { ...at }, room: roomOf(at), within, by, isAlarming })
  const makeAt = (id: InternId, within: number) => make(state.interns[id].position, within, id)
  events.on('step', ({ intern, gait, position }) => make(position, footstepRadius(state.interns[intern], gait), intern, false))
  events.on('diversion', ({ position, by, within }) => make(position, within ?? copierRules.heardWithin, by))
  events.on('door', ({ intern, position, within }) => make(position, within, intern, false))
  events.on('vault', ({ intern, position, hasLanded, within }) => {
    if (hasLanded) make(position, within, intern)
  })
  events.on('swing', ({ intern, heavy }) => {
    makeAt(intern, senseRules.swingHeardWithin)
    heard.swings.push({ by: intern, isHeavy: heavy })
  })
  events.on('hit', ({ intern, by }) => {
    makeAt(intern, combatRules.hitHeardWithin)
    heard.blows.push({ victim: intern, by })
  })
  events.on('knockout', ({ intern, by }) => {
    makeAt(intern, senseRules.knockoutHeardWithin)
    heard.knockouts.push({ victim: intern, by })
  })
  events.on('shot', ({ intern }) => makeAt(intern, combatRules.pistol.heardWithin))
  events.on('finisher', ({ intern, kind }) => makeAt(intern, combatRules.finishers[kind].heardWithin))
  return now
}

const footstepRadius = (intern: Intern, gait: Gait) =>
  move({ ...intern, restedFor: 0 }, gait, 0).heardWithin * (intern.id === 'june' && gait === 'quiet' ? senseRules.junesQuietShare : 1)

/** What one look tells about somebody. */
const glance = (other: Intern) => ({
  position: { ...other.position }, room: other.room, health: other.health, stamina: other.stamina,
  isDown: isKnockedOut(other), isLeaving: other.exitProgress !== undefined, isArmed: isWeapon(handOf(other)),
})

/** Update who the rival sees. Sight that is lost stops updating the place. */
export function look(world: World, rival: Intern, mind: Mind, seconds: number) {
  const { state } = world
  const heading = headingOf(rival.facing)
  const { noticesIn } = temperaments[rival.id as RivalId]
  const active = activeInterns(world)
  for (const id of mind.contacts.keys()) if (state.interns[id].outcome) mind.contacts.delete(id)
  for (const other of active) {
    if (other === rival) continue
    const known = mind.contacts.get(other.id)
    // Somebody who stands still behind a desk is as hidden as somebody who creeps.
    const isQuiet = other.gait === 'quiet' || other.gait === 'still'
    if (canSee(rival.position, heading, { position: other.position, isQuiet }, state)) {
      const metres = distance(rival.position, onMapOf(rival.position, other.position))
      const nearness = 1.5 - metres / sightRules.metres
      const show = other.gait === 'quiet' ? senseRules.quietShare : other.gait === 'sprint' ? senseRules.sprintShare : 1
      const awareness = Math.min(1, (known?.awareness ?? 0) + (seconds * nearness * show) / noticesIn)
      mind.contacts.set(other.id, {
        awareness, isConfirmed: awareness >= 1 || (known?.isConfirmed ?? false), isVisible: true,
        ...glance(other), seenAt: state.now,
      })
    } else if (known) {
      known.isVisible = false
      if (known.isConfirmed && state.now - known.seenAt > senseRules.grace) known.isConfirmed = false
      if (!known.isConfirmed) known.awareness = Math.max(0, known.awareness - seconds / senseRules.forgetsIn)
    }
  }
}

/** Being hit tells a rival exactly who did it. Seeing it happen tells a witness. */
export function feelBlows(world: World, rival: Intern, mind: Mind, blows: readonly Blow[]) {
  const { state } = world
  for (const { victim, by } of blows) {
    const isMe = victim === rival.id
    const attacker = state.interns[by]
    if (attacker.outcome) continue
    const hasSeen = isMe || by === rival.id || mind.contacts.get(by)?.isConfirmed
    if (hasSeen) mind.seenBlows.set(`${by}>${victim}`, state.now)
    if (by === rival.id) continue
    const wasProvoked = state.now - (mind.seenBlows.get(`${victim}>${by}`) ?? -Infinity) < senseRules.answersWithin
    if (hasSeen && !wasProvoked) {
      mind.aggressors.add(by)
      if (isMe) mind.attackedBy.add(by)
    }
    const caresForOthers = temperaments[rival.id as RivalId].attitude === 'neighbour'
    if (!isMe && !(caresForOthers && mind.contacts.get(by)?.isConfirmed)) continue
    mind.spared.delete(by)
    mind.pauses.delete(by)
    if (isMe) mind.peace.delete(by)
    mind.grudges.set(by, state.now + senseRules.grudgeSeconds)
    if (isMe)
      mind.contacts.set(by, {
        awareness: 1, isConfirmed: true, isVisible: true, ...glance(attacker), seenAt: state.now,
      })
  }
}

/** The loudest new sound, with the place a little off. A sound never says who made it. */
export function hear(world: World, rival: Intern, mind: Mind, noises: readonly Noise[]): Point | undefined {
  const { state, random } = world
  const { ear } = temperaments[rival.id as RivalId]
  const isExpected = (noise: Noise) => [...mind.contacts.values()].some(contact =>
    contact.isVisible
      ? distance(contact.position, noise.at) < 1.5
      : state.now - contact.seenAt < senseRules.expectedFor && distance(contact.position, noise.at) < senseRules.expectedWithin)
  let best: Noise | undefined
  for (const noise of noises) {
    if (noise.by === rival.id || (best && best.within >= noise.within)) continue
    if (!canHear(rival, { position: noise.at, room: noise.room }, noise.within * ear, state)) continue
    if (!noise.isAlarming && (mind.isFetching || isExpected(noise))) continue
    best = noise
  }
  if (!best) return undefined
  const blur = distance(rival.position, best.at) * 0.08
  const guess = add(best.at, scale({ x: random() * 2 - 1, z: random() * 2 - 1 }, blur))
  return roomOf(guess) === best.room ? guess : best.at
}

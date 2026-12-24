import { handOf } from '../items/inventory.ts'
import { roomOf } from '../simulation/geometry.ts'
import { hasOpenWay } from '../simulation/perception.ts'
import { direction, distance, dot, subtract } from '../simulation/points.ts'
import type { Intern, InternId, Point } from '../simulation/types.ts'
import { canAct, isKnockedOut, type World } from '../simulation/world.ts'
import { combatRules } from './rules.ts'

/**
 * Whom an attack is meant for, and who must not be hurt by it. `spares` is asked again when the blow lands. `towards` is
 * where the player looks, which comes before where the body faces when an attack starts.
 */
export type Aim = { at?: Intern; spares?: (other: Intern) => boolean; towards?: Point }

/** What the rules keep about one fighter beside the shared state. */
export type Fighter = {
  /** Whether the blow of the current attack is still to come. */
  isBlowDue?: boolean
  /** Whom that attack is for. */
  aim?: Aim
  /** When it began, and whom the attacker turned to. */
  struckAt?: number
  target?: InternId
  /** After an answer to their surrender no blow lands until then, unless they strike first. */
  graceUntil?: number
  dash?: Point
  /** When their last evade began. */
  evadedAt?: number
  /** Who stood close when the evade began. */
  evadedFrom?: Intern
  /** The end of a stagger, or of the recovery after an evade. */
  staggeredUntil?: number
  /** Until then a light hit does not stagger them again. */
  steadyUntil?: number
  /** Light attacks in a row, and when the last one ends. */
  chain?: { length: number; endsAt: number }
}
const fighters = new WeakMap<Intern, Fighter>()

export function fighterOf(intern: Intern): Fighter {
  const known = fighters.get(intern)
  if (known) return known
  const fighter: Fighter = {}
  fighters.set(intern, fighter)
  return fighter
}

/** Whether an attack, an evade, a vault, a stagger or a surrender holds someone. They cannot walk or start anything else. */
export function isBusy({ state: { now } }: World, intern: Intern): boolean {
  if (intern.surrender) return true
  const ends = [intern.attackingUntil, intern.evadingUntil, intern.vault?.endsAt, fighterOf(intern).staggeredUntil]
  return ends.some(end => end !== undefined && end > now)
}

/** Drop whatever somebody was doing. Stamina that is already spent stays spent. */
export function interrupt(world: World, intern: Intern): void {
  const fighter = fighterOf(intern)
  if (intern.healProgress !== undefined) world.events.emit('heal', { intern: intern.id, stage: 'stopped' })
  if (intern.reloadingUntil !== undefined) world.events.emit('reload', { intern: intern.id, stage: 'stopped' })
  intern.reloadingUntil = intern.isAiming = undefined
  fighter.isBlowDue = fighter.dash = fighter.evadedFrom = undefined
  intern.attack = intern.finishing = intern.attackingUntil = intern.evadingUntil = intern.healProgress = undefined
}

/**
 * Stop somebody with a hit. Somebody steady keeps their attack or evade through a light one, but never a heal, a
 * finisher or a reload. It never frees them sooner than what they had started, or an earlier hit, would have.
 */
export function stagger(world: World, intern: Intern, seconds: number, heavy: boolean): void {
  const fighter = fighterOf(intern)
  const { now } = world.state
  if (!heavy && (fighter.steadyUntil ?? 0) > now) {
    if (intern.healProgress !== undefined || intern.finishing || intern.reloadingUntil !== undefined) interrupt(world, intern)
    return
  }
  const until = Math.max(
    now + seconds, fighter.staggeredUntil ?? 0, intern.attackingUntil ?? 0, intern.evadingUntil ?? 0)
  interrupt(world, intern)
  fighter.staggeredUntil = until
  fighter.steadyUntil = now + combatRules.steadyFor
}

type Blow = Record<'damage' | 'stamina' | 'reach' | 'landsAfter' | 'seconds' | 'staggers', number>
/** The numbers of an attack with whatever is in the hand. Anything that is not a melee weapon counts as a bare hand. */
export function blowOf(intern: Intern, heavy: boolean): Blow {
  const hand = handOf(intern)
  const kind = heavy ? 'heavy' : 'light'
  const weapon = hand === 'stapler' || hand === 'umbrella' ? combatRules.weapons[hand][kind] : undefined
  return { ...combatRules[kind], ...weapon }
}

const rounded = (value: number) => Math.round(value * 1e6) / 1e6
/** The opposite of `facingOf`. It rounds for the same reason. */
export const headingOf = (facing: number): Point => ({ x: rounded(Math.sin(facing)), z: rounded(Math.cos(facing)) })

/** Low furniture does not stop an arm. Walls, glass, shut doors and tall furniture do. */
export const canReach = ({ state }: World, from: Intern, to: Intern, metres: number) =>
  distance(from.position, to.position) <= metres
  && hasOpenWay(from.position, to.position, state)

const nearest = (from: Intern, choices: Intern[]): Intern | undefined =>
  choices.toSorted((left, right) => distance(from.position, left.position) - distance(from.position, right.position))[0]

/** How far beside the line between two people somebody still stands in the way of a blow. */
const blocksWithin = 0.25

/** Whether somebody on their feet stands between two people, so no arm gets past. */
export const isBlocked = (world: World, from: Intern, to: Intern): boolean => {
  const metres = distance(from.position, to.position)
  if (metres < 2 * blocksWithin) return false
  const line = direction(from.position, to.position)
  return Object.values(world.state.interns).some(other => {
    if (other === from || other === to || !canAct(other)) return false
    const gap = subtract(other.position, from.position)
    const ahead = dot(gap, line)
    return ahead > blocksWithin && ahead < metres - blocksWithin && Math.abs(gap.x * line.z - gap.z * line.x) < blocksWithin
  })
}

/** Whoever the attack is meant for, or the nearest other opponent in reach. `cone` is the cosine of the widest angle from the facing. */
export function opponentInReach(world: World, attacker: Intern, metres: number, cone: number, { at, spares, towards }: Aim = {}): Intern | undefined {
  const heading = towards ?? headingOf(attacker.facing)
  const inReach = Object.values(world.state.interns).filter(other =>
    other !== attacker && !spares?.(other) && canAct(other) && canReach(world, attacker, other, metres)
    && !isBlocked(world, attacker, other)
    && (distance(attacker.position, other.position) < 0.2
      || dot(heading, direction(attacker.position, other.position)) >= cone))
  return at && inReach.includes(at) ? at : nearest(attacker, inReach)
}

/**
 * For a moment, hands up holds back everybody except the person they yield to, who has an answer to give. Whoever is let
 * go keeps as long to leave.
 */
export function hasGrace({ state: { now } }: World, attacker: Intern, other: Intern): boolean {
  const { surrender: offered } = other
  if (offered && offered.to !== attacker.id && now - offered.since < combatRules.surrender.grace) return true
  return (fighterOf(other).graceUntil ?? -Infinity) > now
}

/** Whether anybody other than `except` has struck at somebody within the last `seconds`. */
export const isStruckAt = (world: World, { id }: Intern, except: Intern, seconds: number): boolean =>
  Object.values(world.state.interns).some(each => {
    const { target, struckAt = -Infinity } = fighterOf(each)
    return each !== except && canAct(each) && target === id && world.state.now - struckAt < seconds
  })

/** The nearest knocked-out intern in reach, on any side. */
export const downedInReach = (world: World, attacker: Intern, metres: number): Intern | undefined =>
  nearest(attacker, Object.values(world.state.interns).filter(other =>
    other !== attacker && !other.outcome && isKnockedOut(other) && canReach(world, attacker, other, metres)))

export const placeOf = ({ position }: Intern) => ({ position, room: roomOf(position) })
export const nameOf = (id: InternId) => id[0]!.toUpperCase() + id.slice(1)

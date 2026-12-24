import { combatRules } from '../combat/combat.ts'
import { handOf, isWeapon } from '../items/inventory.ts'
import { distance } from '../simulation/points.ts'
import type { Intern, InternId } from '../simulation/types.ts'
import { activeInterns, type World } from '../simulation/world.ts'
import type { Contact, Mind } from './mind.ts'
import { temperaments, type RivalId } from './temperaments.ts'

export type Stance = 'fight' | 'avoid' | 'follow' | 'ignore'

const stanceRules = {
  tiredWeight: 0.12,
  /** In a long opening the peace does not last until the first seal. */
  settlesIn: 180,
  /** Small enough that nobody attacks an equal before the final stand. Hiding and stepping aside has to stay worth it. */
  sealedRoomWeight: 0.08,
  /** Somebody who attacks people is a threat to everyone, so they need less of an advantage. */
  aggressorWeight: 0.35,
  /** What a weapon in the hand is worth, theirs or the other's. */
  armedWeight: 0.12,
  /** Two people can win. With many more than that in the contest, waiting looks worse and worse. */
  crowdWeight: 0.06, crowdOver: 4,
  /** They keep after somebody they were chasing for this long, rather than turn to a new goal at every corner. */
  commitsFor: 2,
  /** Somebody who only defends themselves hits back this close. */
  defendsWithin: 2.4,
} as const

/** Once the last safe area shrinks there is nowhere to step aside to, and the places are still to be won. */
export const isFinalStand = ({ state: { pocket, now } }: World) => pocket !== undefined && now >= pocket.shrinksAt

const sealedRooms = ({ state }: World) => state.roundRooms.length - state.open.length

/**
 * What a glance at somebody says about the odds. Each seal makes waiting worse, and the crowd counts in full once a
 * quarter of the rooms are shut, so the whole office does not fight all at once.
 */
function edgeOver(world: World, rival: Intern, other: Contact, isAggressor: boolean): number {
  return (rival.health - other.health) / 100
    + (1 - other.stamina / 100) * stanceRules.tiredWeight
    + Math.max(0, sealedRooms(world) - 1) * stanceRules.sealedRoomWeight
    + (Number(isWeapon(handOf(rival))) - Number(other.isArmed)) * stanceRules.armedWeight
    + (isAggressor ? stanceRules.aggressorWeight : 0)
    + Math.max(0, activeInterns(world).length - stanceRules.crowdOver) * stanceRules.crowdWeight
      * Math.min(1, sealedRooms(world) / (world.state.roundRooms.length / 4))
}

/** Whether they still stay out of the way of whoever beat them or let them go. */
export const keepsClearOf = (world: World, mind: Mind, id: InternId) =>
  !isFinalStand(world) && (mind.beatenBy.get(id) ?? -1) > world.state.now

/** Whether a promise or trust holds between them, and no fresh blow has ended it. In the final stand nothing does. */
export function isAtPeace(world: World, rival: Intern, mind: Mind, id: InternId): boolean {
  const { now } = world.state
  if (isFinalStand(world)) return false
  return (mind.peace.get(id) ?? -1) > now || (rival.regards?.[id] === 'trusts' && (mind.grudges.get(id) ?? -1) <= now)
}

/** Whom a blow or a shot meant for somebody else must not hit. It is asked again when the blow lands. */
export const sparedBy = (world: World, rival: Intern, mind: Mind, target: InternId) => ({ id }: Intern): boolean =>
  isAtPeace(world, rival, mind, id) || (id !== target && keepsClearOf(world, mind, id))

/** It goes by how the other one looked when last seen. */
function stanceTo(world: World, rival: Intern, mind: Mind, id: InternId, other: Contact): Stance {
  const temperament = temperaments[rival.id as RivalId]
  const isLast = isFinalStand(world)
  const regard = rival.regards?.[id]
  const hasGrudge = regard === 'blames' || (mind.grudges.get(id) ?? -1) > world.state.now
  // Everybody gets the opening to find their feet, so nobody hunts until a room has shut or a few minutes have passed.
  // Whoever breaks that peace gives it up.
  const isAggressor = mind.aggressors.has(id)
  const mayHunt = sealedRooms(world) > 0 || isAggressor || world.state.now >= stanceRules.settlesIn
  const isSpared = (mind.spared.get(id) ?? -1) > world.state.now
  if (!isLast && (mind.peace.get(id) ?? -1) > world.state.now) return 'ignore'
  if (other.isDown && regard === 'trusts' && !isLast) return 'ignore'
  if (other.isDown) {
    // They let a first knockout go. Somebody who attacked them for no reason and comes back gets no second chance.
    const isOwed = temperament.attitude !== 'avoider' && (mind.attackedBy.has(id) || mind.unforgiven.has(id))
    const isEarly = temperament.finishesEarly && world.state.open.length <= Math.max(2, world.state.roundRooms.length / 4)
    return isLast || (!isSpared && (isOwed || isEarly)) ? 'fight' : 'ignore'
  }
  if (isLast) return 'fight'
  // They never start it with somebody they trust, but a fresh blow still counts.
  if (regard === 'trusts' && !hasGrudge) return 'ignore'
  if ((rival.health < temperament.retreatsBelow && rival.health < other.health) || (mind.beatenBy.get(id) ?? -1) > world.state.now) return 'avoid'
  // Whoever gets out takes a place from everyone else. Only an avoider would rather lose the place than fight for it.
  if (other.isLeaving && temperament.attitude !== 'avoider') return 'fight'
  if (isSpared || (!mind.unforgiven.has(id) && (mind.pauses.get(id) ?? -1) > world.state.now)) return temperament.attitude === 'avoider' ? 'avoid' : 'ignore'
  if (temperament.attitude === 'avoider')
    return hasGrudge && distance(rival.position, other.position) < stanceRules.defendsWithin ? 'fight' : 'avoid'
  if (hasGrudge) return 'fight'
  if (temperament.attitude === 'neighbour') return 'ignore'
  return mayHunt && edgeOver(world, rival, other, isAggressor) >= temperament.edgeWanted ? 'fight' : 'follow'
}

const urgency: Record<Stance, number> = { fight: 3, avoid: 2, follow: 1, ignore: 0 }
export type Focus = { id: InternId; contact: Contact; stance: Stance }

/** The one person who matters most now: a fight first, then a threat, then the nearest. */
export function chooseFocus(world: World, rival: Intern, mind: Mind): Focus | undefined {
  let best: (Focus & { metres: number; weight: number }) | undefined
  for (const [id, contact] of mind.contacts) {
    const metres = distance(rival.position, contact.position)
    const isCommitted = mind.chase?.id === id && metres > combatRules.light.reach && world.state.now - contact.seenAt < stanceRules.commitsFor
    if (!contact.isConfirmed && !isCommitted) continue
    const stance = stanceTo(world, rival, mind, id, contact)
    // Among several fights, somebody they blame comes first, then whoever hit them,
    // then anybody they saw swing, then the nearest. Somebody who keeps their hands down is the last to be attacked.
    const isBlamed = rival.regards?.[id] === 'blames'
    const hasHitThem = (mind.grudges.get(id) ?? -1) > world.state.now
    const weight = urgency[stance] + (stance !== 'fight' ? 0 : isBlamed ? 1 : hasHitThem ? 0.5 : mind.dangers.has(id) ? 0.25 : 0)
    if (!best || weight > best.weight || (weight === best.weight && metres < best.metres))
      best = { id, contact, stance, metres, weight }
  }
  return best
}

/** The quiet way when there is time for it and nobody is watching. */
export function finisherFor(world: World, rival: Intern, mind: Mind, victim: InternId): 'incapacitate' | 'kill' {
  const { warning, now } = world.state
  const isWatched = [...mind.contacts].some(([id, { isVisible }]) => isVisible && id !== victim)
  const isRushed = warning?.closing.includes(rival.room) &&
    warning.sealsAt - now < temperaments[rival.id as RivalId].leavesWith + combatRules.finishers.incapacitate.seconds + 8
  return isWatched || isRushed ? 'kill' : 'incapacitate'
}

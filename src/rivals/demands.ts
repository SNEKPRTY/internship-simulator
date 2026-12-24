import { handOf } from '../items/inventory.ts'
import { itemNames } from '../items/rules.ts'
import type { RoomId } from '../office/office.ts'
import { canHear } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { Intern, Item } from '../simulation/types.ts'
import { canAct, internsOf, notify, type World } from '../simulation/world.ts'
import { dealRules } from './dealings.ts'
import type { Mind } from './mind.ts'
import type { Focus } from './stance.ts'
import { temperaments, type RivalId } from './temperaments.ts'
import { goTo, stand } from './travel.ts'

export const demandRules = {
  /** The least and most seconds after a room seals. Later would run into the next warning. */
  comesAfterSeal: [6, 24],
  /** A long opening gets one demand too. Without it nothing threatens Nia until the first room shuts at seven minutes. */
  seeksFrom: 180,
  /** They hear where Nia is only from time to time, and they give up after a while. */
  asksAroundEvery: 20,
  seeksFor: 90,
  speaksWithin: 3.2, looksWithin: 0.9,
  /** How long Nia has to answer with what she does. */
  waits: 6,
  /** Somebody this far away has left. */
  isGoneAt: 8,
  /**
   * Whoever gave in or was hurt for it is left alone for this long, and whoever did not is after it for at most this long.
   * With 40 seconds a hurt Nia was attacked again right after "That was your warning", which decided most lost rounds.
   */
  leavesAloneFor: 150,
  insistsFor: 14,
  /** Once they have cost her this much health, they have made their point. */
  hurtsUpTo: 25,
  /** Before any room has shut, one blow is enough, and then Nia has peace from them until about the first seal. */
  opening: { hurtsUpTo: 1, leavesAloneFor: 300 },
  /** A long shift has minutes between its warnings, so somebody comes back for more, but one blow is enough each time. */
  longShift: { hurtsUpTo: 1, leavesAloneFor: 180, comesAgainAfter: 200 },
} as const

/** `held` counts how many of the item Nia had, since she can carry two of a kind. */
export type Demand = { item?: Item; held: number; room: RoomId; until: number; healthThen: number }

/** Every room is still open. */
export const isOpening = ({ state: { open, roundRooms } }: World) => open.length === roundRooms.length
const isLongShift = ({ state: { roundRooms } }: World) => roundRooms.length > 4
/** One blow makes the point, and they come looking for Nia when they do not see her. */
export const isWarningOnly = (world: World) => isOpening(world) || isLongShift(world)
const rulesFor = (world: World) => (isOpening(world) ? demandRules.opening : isLongShift(world) ? demandRules.longShift : demandRules)

/** Celeste asks. On a long shift, somebody else ruthless takes over once she is out of the round. */
function makesDemands(world: World, rival: Intern): boolean {
  const asker = internsOf(world).find(({ id, outcome }) => !outcome && id !== 'nia' && temperaments[id as RivalId].makesDemands)
    ?? (isLongShift(world) ? internsOf(world).find(({ id, outcome }) => !outcome && id !== 'nia' && temperaments[id as RivalId].attitude === 'opportunist') : undefined)
  return asker === rival
}

const countOf = (nia: Intern, item: Item | undefined) => nia.carrying.filter(each => each === item).length

/**
 * Somebody ruthless who follows Nia ends it with a demand: what she holds, or the room. She can put it down, leave
 * the room that is asked for, or stand her ground, and nothing happens until the time is up. Returns whether this used the tick.
 */
export function press(world: World, rival: Intern, mind: Mind, focus: Focus | undefined, seconds: number): boolean {
  const { state } = world
  const { now, open, interns: { nia } } = state
  if (!makesDemands(world, rival)) return false
  if (mind.demand) return awaitAnswer(world, rival, mind, mind.demand, focus, seconds)
  if (isLongShift(world) && mind.pressing?.isDone && mind.pressing.open === open.length && now > mind.pressing.at + demandRules.longShift.comesAgainAfter)
    mind.pressing = { open: open.length, at: now }
  if (mind.pressing?.open !== open.length) {
    const [least, most] = demandRules.comesAfterSeal
    mind.pressing = { open: open.length, at: now + least + world.random() * (most - least) }
  }
  // Everybody has the first stretch to find their feet, and a closing room or the last one is threat enough.
  const isQuietTime = !state.warning && !state.pocket && (!isOpening(world) || now >= demandRules.seeksFrom) && state.offer.state !== 'open'
  if (!isQuietTime || mind.hasMadeThePoint || mind.pressing.isDone || now < mind.pressing.at) return false
  if (isWarningOnly(world) && focus?.id !== 'nia') return seek(world, rival, mind, focus, seconds)
  if (focus?.id !== 'nia' || focus.stance !== 'follow' || !focus.contact.isVisible || !canAct(nia)) return false
  if (distance(rival.position, focus.contact.position) > demandRules.speaksWithin)
    return goTo(world, rival, mind, focus.contact.position, 'walk', seconds, demandRules.speaksWithin * 0.9) !== 'blocked'
  const item = handOf(nia)
  mind.pressing.isDone = true
  mind.demand = { held: countOf(nia, item), room: nia.room, until: now + demandRules.waits, healthThen: nia.health, ...(item && { item }) }
  speak(world, rival, item ? `Put that ${itemNames[item]} down and step away, Nia. I won’t ask twice.` : 'This room is mine, Nia. Walk out, or I walk you out.')
  return true
}

/** Walk to where somebody last told them Nia was. */
function seek(world: World, rival: Intern, mind: Mind, focus: Focus | undefined, seconds: number): boolean {
  const { now, interns: { nia } } = world.state
  const isOff = isMadeUp(world, rival, mind) || (mind.spared.get('nia') ?? -1) > now || (mind.beatenBy.get('nia') ?? -1) > now
  if (isOff || !canAct(nia) || focus?.stance === 'avoid') return false
  mind.seeks ??= { until: now + demandRules.seeksFor, asksAt: now, at: rival.position }
  if (now >= mind.seeks.until) {
    mind.pressing!.isDone = true
    mind.seeks = undefined
    return false
  }
  if (now >= mind.seeks.asksAt) Object.assign(mind.seeks, { asksAt: now + demandRules.asksAroundEvery, at: { ...nia.position } })
  // All the way, because from a few metres off Nia may still be behind a wall or a desk.
  const step = goTo(world, rival, mind, mind.seeks.at, 'walk', seconds, demandRules.looksWithin)
  if (step !== 'there') return step === 'moving'
  // She is not here any more, so they look around until they next hear of her.
  const angle = Math.floor(now / 1.2) * 2.4
  stand(world, rival, seconds, { x: rival.position.x + Math.sin(angle), z: rival.position.z + Math.cos(angle) })
  return true
}

function speak(world: World, rival: Intern, words: string) {
  if (!canHear(world.state.interns.nia, rival, dealRules.heardByNiaWithin, world.state)) return
  notify(world, { kind: 'speech', text: `${rival.id[0]!.toUpperCase()}${rival.id.slice(1)}: ${words}`, position: { ...rival.position } })
}

const isPutDown = ({ state }: World, mind: Mind, { item, held }: Demand) =>
  item !== undefined && mind.contacts.get('nia')?.isVisible === true && countOf(state.interns.nia, item) < held

function hasLeft({ state: { now } }: World, rival: Intern, mind: Mind, { item, room }: Demand): boolean {
  const contact = mind.contacts.get('nia')
  if (item !== undefined) return false
  if (!contact?.isVisible) return now - (contact?.seenAt ?? 0) > 1
  return contact.room !== room || distance(rival.position, contact.position) > demandRules.isGoneAt
}

const hasHitBack = ({ lastHit }: Intern, insists: Demand) => lastHit?.by === 'nia' && lastHit.at > insists.until

/** A talk about the offer, a truce or an accepted surrender is worth more than what they asked for. */
const isMadeUp = ({ state: { offer, now } }: World, { regards }: Intern, mind: Mind) =>
  offer.state === 'open' || regards?.nia === 'trusts' || (mind.peace.get('nia') ?? -1) > now

/** Tell the screen who waits for an answer, and until when. */
export function showDemand({ state }: World, minds: readonly (readonly [Intern, Mind])[]): void {
  const [rival, mind] = minds.find(each => each[1].demand) ?? []
  const demand = mind?.demand
  state.demand = rival && demand && {
    by: rival.id, isGiven: demand.item !== undefined && countOf(state.interns.nia, demand.item) < demand.held, askedAt: demand.until - demandRules.waits, until: demand.until, ...(demand.item && { item: demand.item }),
  }
}

/** They stop as soon as they have what they wanted, late or not. */
export function settleDemand(world: World, rival: Intern, mind: Mind): void {
  const { insists } = mind
  if (isMadeUp(world, rival, mind)) {
    if (insists && !hasHitBack(rival, insists)) mind.grudges.delete('nia')
    mind.demand = mind.insists = undefined
    return
  }
  if (!insists) return
  const { now } = world.state
  if (now > (mind.grudges.get('nia') ?? 0) || hasHitBack(rival, insists)) {
    mind.insists = undefined
    return
  }
  const contact = mind.contacts.get('nia')
  const hasMadeThePoint = contact?.isVisible && !contact.isDown && insists.healthThen - contact.health >= rulesFor(world).hurtsUpTo
  if (hasMadeThePoint) {
    // A demand in the opening is a first taste, so they may come back once rooms have shut.
    mind.hasMadeThePoint = !isWarningOnly(world)
    speak(world, rival, 'That was your warning. Stay out of my way.')
  } else if (!isPutDown(world, mind, insists) && !hasLeft(world, rival, mind, insists)) return
  mind.insists = undefined
  mind.grudges.delete('nia')
  mind.spared.set('nia', now + rulesFor(world).leavesAloneFor)
}

function awaitAnswer(world: World, rival: Intern, mind: Mind, demand: Demand, focus: Focus | undefined, seconds: number): boolean {
  const { now, interns: { nia } } = world.state
  // A blow, a closing room or a knockout settles it another way.
  if (!canAct(nia) || world.state.warning || focus?.stance === 'fight') {
    mind.demand = undefined
    return false
  }
  const hasPutItDown = isPutDown(world, mind, demand)
  const contact = mind.contacts.get('nia')
  if (hasPutItDown || hasLeft(world, rival, mind, demand)) {
    mind.demand = undefined
    mind.spared.set('nia', now + rulesFor(world).leavesAloneFor)
    if (hasPutItDown) speak(world, rival, 'Smart. Now go.')
    return false
  }
  if (now >= demand.until) {
    mind.demand = undefined
    // Whatever happened to her before the time was up is no part of the warning.
    mind.insists = { ...demand, healthThen: contact?.health ?? demand.healthThen }
    mind.grudges.set('nia', now + demandRules.insistsFor)
    speak(world, rival, 'Your choice, then.')
    return false
  }
  stand(world, rival, seconds, contact?.position)
  return true
}

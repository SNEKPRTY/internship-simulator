import { handOf } from '../items/inventory.ts'
import { itemNames } from '../items/rules.ts'
import type { RoomId } from '../office/office.ts'
import { distance } from '../simulation/points.ts'
import type { Intern, Item } from '../simulation/types.ts'
import { canAct, notify, type World } from '../simulation/world.ts'
import type { Mind } from './mind.ts'
import type { Focus } from './stance.ts'
import type { Temperament } from './temperaments.ts'
import { goTo, stand } from './travel.ts'

export const demandRules = {
  /** The least and most seconds after a room seals. Later would run into the next warning. */
  comesAfterSeal: [6, 24],
  speaksWithin: 3.2,
  /** How long Nia has to answer with what she does. */
  waits: 6,
  /** Somebody this far away has left. */
  isGoneAt: 8,
  /** Whoever gave in is left alone for this long, and whoever did not is after it for at most this long. */
  leavesAloneFor: 40,
  insistsFor: 14,
  /** Once they have cost her this much health, they have made their point. */
  hurtsUpTo: 25,
} as const

export type Demand = { item?: Item; room: RoomId; until: number; healthThen: number }

/**
 * Somebody ruthless who follows Nia ends it with a demand: what she holds, or the room. She can put it down, go, or
 * stand her ground, and nothing happens until the time is up. Returns whether this used the tick.
 */
export function press(world: World, rival: Intern, mind: Mind, temperament: Temperament, focus: Focus | undefined, seconds: number): boolean {
  const { state } = world
  const { now, open, interns: { nia } } = state
  if (temperament.attitude !== 'opportunist') return false
  if (mind.demand) return awaitAnswer(world, rival, mind, mind.demand, focus, seconds)
  if (mind.pressing?.open !== open.length) {
    const [least, most] = demandRules.comesAfterSeal
    mind.pressing = { open: open.length, at: now + least + world.random() * (most - least) }
  }
  // Everybody has the first stretch to find their feet, and a closing room or the last one is threat enough.
  const isQuietTime = !state.warning && !state.pocket && open.length < state.roundRooms.length && state.offer.state !== 'open'
  if (!isQuietTime || mind.hasMadeThePoint || mind.pressing.isDone || now < mind.pressing.at) return false
  if (focus?.id !== 'nia' || focus.stance !== 'follow' || !focus.contact.isVisible || !canAct(nia)) return false
  if (distance(rival.position, focus.contact.position) > demandRules.speaksWithin)
    return goTo(world, rival, mind, focus.contact.position, 'walk', seconds, demandRules.speaksWithin * 0.9) !== 'blocked'
  const item = handOf(nia)
  mind.pressing.isDone = true
  mind.demand = { room: nia.room, until: now + demandRules.waits, healthThen: nia.health, ...(item && { item }) }
  speak(world, rival, item ? `Put that ${itemNames[item]} down and step away, Nia. I won’t ask twice.` : 'This room is mine, Nia. Walk out, or I walk you out.')
  return true
}

const speak = (world: World, rival: Intern, words: string) =>
  notify(world, { kind: 'speech', text: `${rival.id[0]!.toUpperCase()}${rival.id.slice(1)}: ${words}`, position: { ...rival.position } })

const isPutDown = ({ state }: World, mind: Mind, { item }: Demand) =>
  item !== undefined && mind.contacts.get('nia')?.isVisible === true && !state.interns.nia.carrying.includes(item)

function hasLeft({ state: { now } }: World, rival: Intern, mind: Mind, { item, room }: Demand): boolean {
  const contact = mind.contacts.get('nia')
  if (item !== undefined) return false
  if (!contact?.isVisible) return now - (contact?.seenAt ?? 0) > 1
  return contact.room !== room || distance(rival.position, contact.position) > demandRules.isGoneAt
}

/** They stop as soon as they have what they wanted, late or not. */
export function settleDemand(world: World, rival: Intern, mind: Mind): void {
  const { insists } = mind
  if (!insists) return
  const { now } = world.state
  if (now > (mind.grudges.get('nia') ?? 0) || (rival.lastHit?.by === 'nia' && rival.lastHit.at > insists.until)) {
    mind.insists = undefined
    return
  }
  const contact = mind.contacts.get('nia')
  const hasMadeThePoint = contact?.isVisible && !contact.isDown && insists.healthThen - contact.health >= demandRules.hurtsUpTo
  if (hasMadeThePoint) {
    mind.hasMadeThePoint = true
    speak(world, rival, 'That was your warning. Stay out of my way.')
  } else if (!isPutDown(world, mind, insists) && !hasLeft(world, rival, mind, insists)) return
  mind.insists = undefined
  mind.grudges.delete('nia')
  mind.spared.set('nia', now + demandRules.leavesAloneFor)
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
    mind.spared.set('nia', now + demandRules.leavesAloneFor)
    if (hasPutItDown) speak(world, rival, 'Smart. Now go.')
    return false
  }
  if (now >= demand.until) {
    mind.demand = undefined
    mind.insists = demand
    mind.grudges.set('nia', now + demandRules.insistsFor)
    speak(world, rival, 'Your choice, then.')
    return false
  }
  stand(world, rival, seconds, contact?.position)
  return true
}

import { leaveRounds, takeRounds } from '../combat/rounds.ts'
import { barriersFor, keepClear } from '../simulation/geometry.ts'
import type { Intern, Item, Pickup, Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { itemRules } from './rules.ts'

/** What a drop, a swap or a fight uses. It is always something they still have. */
export const handOf = ({ carrying, inHand }: Intern): Item | undefined =>
  inHand && carrying.includes(inHand) ? inHand : carrying[0]

export const isWeapon = (item: Item | undefined) => item === 'stapler' || item === 'umbrella' || item === 'pistol'

/** Move a pickup from the room to somebody with a free slot. Only one person can have it. */
export function takeItem(world: World, intern: Intern, pickup: Pickup): boolean {
  if (pickup.takenBy || intern.carrying.length >= itemRules.slots) return false
  pickup.takenBy = intern.id
  const hand = handOf(intern)
  intern.inHand = !hand || (isWeapon(pickup.item) && !isWeapon(hand)) ? pickup.item : hand
  intern.carrying.push(pickup.item)
  takeRounds(intern, pickup)
  world.events.emit('pickup', { intern: intern.id, pickup: pickup.id })
  return true
}

/** Use an item up or hand it over. Returns false when they do not have it. */
export function loseItem(intern: Intern, item: Item): boolean {
  const slot = intern.carrying.indexOf(item)
  if (slot < 0) return false
  intern.carrying.splice(slot, 1)
  intern.inHand = handOf(intern)
  return true
}

/** Hand an item over. It lies beside somebody with full slots, and then this returns false. */
export function giveItem(world: World, from: Intern, to: Intern, item: Item): boolean {
  if (!loseItem(from, item)) return false
  const handed: Pick<Pickup, 'item' | 'rounds'> = { item }
  leaveRounds(from, handed)
  if (to.carrying.length >= itemRules.slots) {
    Object.assign(layItem(world, item, to.position), handed)
    return false
  }
  to.inHand = handOf(to) ?? item
  to.carrying.push(item)
  takeRounds(to, handed)
  return true
}

/** Lay an item on the floor, where anybody can take it. */
export function layItem({ state }: World, item: Item, at: Point): Pickup {
  const pickup: Pickup = {
    id: `${item}-${state.pickups.length + 1}`, item, position: keepClear(at, barriersFor(state)),
    ...(item in itemRules.rounds && { rounds: itemRules.rounds[item as keyof typeof itemRules.rounds] }),
  }
  state.pickups.push(pickup)
  return pickup
}

export function dropItem(world: World, intern: Intern, item = handOf(intern), at = intern.position): Pickup | undefined {
  if (!item || !loseItem(intern, item)) return undefined
  const pickup = layItem(world, item, at)
  leaveRounds(intern, pickup)
  world.events.emit('drop', { intern: intern.id, pickup: pickup.id })
  return pickup
}

/** Move the hand to the next different item. */
export function changeHand(intern: Intern): void {
  const kinds = [...new Set(intern.carrying)]
  const hand = handOf(intern)
  if (hand) intern.inHand = kinds[(kinds.indexOf(hand) + 1) % kinds.length]
}

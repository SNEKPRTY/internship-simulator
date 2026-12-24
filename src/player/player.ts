import { isBusy } from '../combat/fighters.ts'
import { isShutDoorInReach } from '../doors/doors.ts'
import { exitInReach } from '../exits/exits.ts'
import { walk } from '../interns/walk.ts'
import { dropItem, handOf, loseItem, takeItem } from '../items/inventory.ts'
import { itemNames, itemRules, withArticle } from '../items/rules.ts'
import { hasOpenWay } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { Item, Pickup } from '../simulation/types.ts'
import { canAct, notify, type System, type World } from '../simulation/world.ts'
import { offerAction, startActions } from './action.ts'

export const playerRules = { reach: 1.4, healSeconds: 2.5, healAmount: 45 } as const

const pickupInReach = ({ state }: World, without?: Item): Pickup | undefined => {
  const { position: at } = state.interns.nia
  return state.pickups.filter(({ takenBy, position, item }) => !takenBy && item !== without && distance(position, at) <= playerRules.reach && hasOpenWay(at, position, state))
    .toSorted((left, right) => distance(left.position, at) - distance(right.position, at))[0]
}

/**
 * Take what is in reach. With full hands, the prompt says what would stay behind. A swap leaves something in the same
 * place, so it would offer itself again for ever: a shut door comes first, and the same thing is never offered.
 */
function offerPickup(world: World) {
  const { nia } = world.state.interns
  if (nia.surrender || exitInReach(world, nia)) return
  const hand = nia.carrying.length < itemRules.slots ? undefined : handOf(nia)
  // One pistol may hold more rounds than another.
  const pickup = pickupInReach(world, hand === 'pistol' ? undefined : hand)
  if (!pickup || (hand && isShutDoorInReach(world, nia))) return
  const name = itemNames[pickup.item]
  const isPressed = offerAction(world, hand
    ? { action: 'swap', text: `Swap your ${itemNames[hand]} for the ${name}`, label: 'Swap' }
    : { action: 'take', text: `Take the ${name}`, label: 'Take' })
  if (!isPressed) return
  if (hand) dropItem(world, nia)
  if (!takeItem(world, nia, pickup)) return
  notify(world, { kind: 'status', text: hand ? `You swapped your ${itemNames[hand]} for ${withArticle(pickup.item)}.` : `You took ${withArticle(pickup.item)}.` })
}

/** Nia moves, heals and picks things up. Fights belong to combat. */
export const stepPlayer: System = (world, input, seconds) => {
  const { nia } = world.state.interns
  world.state.prompt = undefined
  startActions(world, input)
  if (!canAct(nia)) {
    if (nia.healProgress !== undefined) world.events.emit('heal', { intern: 'nia', stage: 'stopped' })
    nia.healProgress = undefined
    nia.gait = 'still'
    return
  }
  const isHealing = input.heal && !nia.finishing && !isBusy(world, nia) && nia.carrying.includes('heal') && nia.health < 100
  walk(world, nia, isHealing ? { x: 0, z: 0 } : input.move, input.quiet ? 'quiet' : input.sprint ? 'sprint' : 'walk', seconds)

  // Letting go early keeps the heal.
  if (isHealing !== (nia.healProgress !== undefined))
    world.events.emit('heal', { intern: 'nia', stage: isHealing ? 'started' : 'stopped' })
  nia.healProgress = isHealing ? (nia.healProgress ?? 0) + seconds / playerRules.healSeconds : undefined
  if (nia.healProgress !== undefined && nia.healProgress >= 1) {
    nia.healProgress = undefined
    loseItem(nia, 'heal')
    nia.health = Math.min(100, nia.health + playerRules.healAmount)
    world.events.emit('heal', { intern: 'nia', stage: 'finished' })
  }

  offerPickup(world)
}

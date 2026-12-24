import { isBusy } from '../combat/fighters.ts'
import { walk } from '../interns/walk.ts'
import { distance } from '../simulation/points.ts'
import type { Pickup } from '../simulation/types.ts'
import { canAct, notify, type System, type World } from '../simulation/world.ts'

export const playerRules = { reach: 1.4, healSeconds: 2.5, healAmount: 45 } as const

const pickupInReach = ({ state }: World): Pickup | undefined =>
  state.pickups.find(({ takenBy, position }) =>
    !takenBy && distance(position, state.interns.nia.position) <= playerRules.reach)

/** Nia moves, heals and picks things up. Fights belong to combat. */
export const stepPlayer: System = (world, input, seconds) => {
  const { nia } = world.state.interns
  world.state.prompt = undefined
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
    nia.carrying.splice(nia.carrying.indexOf('heal'), 1)
    nia.health = Math.min(100, nia.health + playerRules.healAmount)
    world.events.emit('heal', { intern: 'nia', stage: 'finished' })
  }

  const pickup = pickupInReach(world)
  if (!pickup) return
  world.state.prompt = { action: 'take', text: 'Take the heal' }
  if (!input.action) return
  pickup.takenBy = 'nia'
  nia.carrying.push(pickup.item)
  world.state.prompt = undefined
  world.events.emit('pickup', { intern: 'nia', pickup: pickup.id })
  notify(world, { kind: 'status', text: 'You took a heal.' })
}

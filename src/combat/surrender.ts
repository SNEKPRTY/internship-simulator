import { movementRules } from '../interns/movement.ts'
import { giveItem, handOf } from '../items/inventory.ts'
import { itemNames, withArticle } from '../items/rules.ts'
import { offerAction } from '../player/action.ts'
import { direction, distance, facingOf, length } from '../simulation/points.ts'
import type { GameEvents, Input, Intern, Surrender } from '../simulation/types.ts'
import { canAct, internsOf, notify, type World } from '../simulation/world.ts'
import { canReach, interrupt, isBusy, nameOf } from './fighters.ts'
import { combatRules } from './rules.ts'

type Stage = GameEvents['surrender']['stage']
/** When somebody's last surrender ended, on the round clock. */
const endedAt = new WeakMap<Intern, number>()
const rules = combatRules.surrender

/**
 * Yield to somebody close by. They stay in the round with their hands up until the other accepts, hits them, leaves or
 * takes too long. Returns false when they are busy, down, too far away or do not have what they offer.
 */
export function surrender(world: World, intern: Intern, to: Intern, offers: Surrender['offers']): boolean {
  if (intern === to || !canAct(intern) || !canAct(to) || isBusy(world, intern) || to.surrender) return false
  if (!canReach(world, intern, to, rules.within) || (offers !== 'leave' && !intern.carrying.includes(offers))) return false
  interrupt(world, intern)
  intern.surrender = { to: to.id, offers, since: world.state.now }
  intern.facing = facingOf(direction(intern.position, to.position))
  world.events.emit('surrender', { intern: intern.id, to: to.id, offers, stage: 'offered' })
  if (to.id === 'nia') {
    const price = offers === 'leave' ? '' : ` and offers you ${withArticle(offers)}`
    notify(world, { kind: 'status', text: `${nameOf(intern.id)} surrenders${price}.`, position: { ...intern.position } })
  }
  return true
}

const niasWords: Partial<Record<Stage, (other: string) => string>> = {
  accepted: other => `${other} accepts your surrender.`,
  refused: () => 'Your surrender is refused.',
  withdrawn: () => 'You lower your hands.',
}

function end(world: World, intern: Intern, stage: Stage) {
  if (!intern.surrender) return
  const { to, offers } = intern.surrender
  intern.surrender = undefined
  endedAt.set(intern, world.state.now)
  world.events.emit('surrender', { intern: intern.id, to, offers, stage })
  const words = niasWords[stage]
  if (intern.id === 'nia' && words) notify(world, { kind: 'status', text: words(nameOf(to)) })
}

/** Take what was offered and let them go. What either does next is their own choice. */
export function acceptSurrender(world: World, by: Intern, intern: Intern): boolean {
  if (intern.surrender?.to !== by.id || !canAct(by)) return false
  const { offers } = intern.surrender
  if (offers !== 'leave') giveItem(world, intern, by, offers)
  end(world, intern, 'accepted')
  return true
}

/** Break it off or change their mind. */
export const withdrawSurrender = (world: World, intern: Intern) => end(world, intern, 'withdrawn')
/** A hit is an answer too. */
export const refuseSurrender = (world: World, intern: Intern) => end(world, intern, 'refused')

/** Nobody keeps their hands up for a person who left, fell or does not answer. */
export function continueSurrender(world: World, intern: Intern): void {
  if (!intern.surrender) return
  const to = world.state.interns[intern.surrender.to]
  const hasLeft = !canAct(to) || distance(to.position, intern.position) > rules.within
  if (!canAct(intern) || hasLeft || world.state.now - intern.surrender.since > rules.waits) withdrawSurrender(world, intern)
}

/** Moving or fighting takes Nia's surrender back. */
export function reconsider(world: World, { move, attack, heavy, evade }: Input): void {
  const { nia } = world.state.interns
  if (nia.surrender && (length(move) > 0.3 || attack || heavy || evade)) withdrawSurrender(world, nia)
}

/** Whoever struck Nia lately and is still close enough to hear her. */
function strikerOf(world: World): Intern | undefined {
  const { now, interns } = world.state
  const { nia } = interns
  if (!nia.lastHit || now - nia.lastHit.at > rules.offeredFor || now - (endedAt.get(nia) ?? -Infinity) < rules.restsFor) return undefined
  const striker = interns[nia.lastHit.by]
  return canAct(striker) && !striker.surrender && canReach(world, nia, striker, rules.within) ? striker : undefined
}

/** Let Nia answer a surrender, or offer her own when she is badly hurt. */
export function offerSurrender(world: World): void {
  const { nia } = world.state.interns
  if (!canAct(nia) || nia.finishing || isBusy(world, nia)) return
  const yielding = internsOf(world).find(intern => intern.surrender?.to === 'nia')
  if (yielding) {
    const { offers } = yielding.surrender!
    const name = nameOf(yielding.id)
    const text = offers === 'leave' ? `Let ${name} go` : `Accept the ${itemNames[offers]} and let ${name} go`
    if (offerAction(world, { action: 'surrender', text, label: 'Accept' }, yielding.id)) acceptSurrender(world, nia, yielding)
    return
  }
  const striker = nia.health < movementRules.severeBelow ? strikerOf(world) : undefined
  if (!striker) return
  const hand = handOf(nia)
  const text = hand ? `Surrender your ${itemNames[hand]} to ${nameOf(striker.id)}` : `Surrender to ${nameOf(striker.id)}`
  if (offerAction(world, { action: 'surrender', text, label: 'Yield' }, striker.id)) surrender(world, nia, striker, hand ?? 'leave')
}

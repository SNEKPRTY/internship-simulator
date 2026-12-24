import { movementRules } from '../interns/movement.ts'
import { giveItem, handOf } from '../items/inventory.ts'
import { itemNames, withArticle } from '../items/rules.ts'
import { offerAction } from '../player/action.ts'
import { direction, distance, facingOf, length } from '../simulation/points.ts'
import type { GameEvents, Input, Intern, InternId, Surrender } from '../simulation/types.ts'
import { canAct, internsOf, notify, type System, type World } from '../simulation/world.ts'
import { canReach, fighterOf, interrupt, isBusy, nameOf } from './fighters.ts'
import { combatRules } from './rules.ts'

/** Whether a strike that began at `struckAt` was already on its way, or as good as, when the other one yielded. */
export const hasJustYielded = (to: Intern, { surrender: offered }: Intern, struckAt: number) =>
  offered?.to === to.id && struckAt - offered.since < rules.stopsBlowsFor

type Stage = GameEvents['surrender']['stage']
/** When somebody's last surrender ended, on the round clock. */
const endedAt = new WeakMap<Intern, number>()
/** What the screen offered Nia to give up and to whom, and when she pressed the button for exactly that. */
type Yielding = { to: InternId; offers: Surrender['offers']; pressedAt?: number }
const yieldings = new WeakMap<Intern, Yielding>()
/** When the button last did something else, such as opening a door. */
const otherPromptAt = new WeakMap<Intern, number>()
const rules = combatRules.surrender
/** What Nia still holds down from before her surrender. */
const held = new WeakMap<Surrender, { isMoving: boolean; isHealing: boolean }>()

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

function end(world: World, intern: Intern, stage: Stage, told = niasWords[stage]?.(intern.surrender ? nameOf(intern.surrender.to) : '')) {
  if (!intern.surrender) return
  const { to, offers } = intern.surrender
  intern.surrender = undefined
  endedAt.set(intern, world.state.now)
  world.events.emit('surrender', { intern: intern.id, to, offers, stage })
  if (intern.id === 'nia' && told) notify(world, { kind: 'status', text: told })
}

/** Take what was offered and let them go. What either does next is their own choice. */
export function acceptSurrender(world: World, by: Intern, intern: Intern): boolean {
  if (intern.surrender?.to !== by.id || !canAct(by)) return false
  const { offers } = intern.surrender
  const hasRoom = offers === 'leave' || giveItem(world, intern, by, offers)
  if (!hasRoom && by.id === 'nia')
    notify(world, { kind: 'status', text: `Your pockets are full, so the ${itemNames[offers]} lies on the floor.` })
  if (by.id === 'nia') intern.madeUpWithNiaAt = world.state.now
  if (intern.id === 'nia') by.madeUpWithNiaAt = world.state.now
  fighterOf(intern).graceUntil = world.state.now + rules.grace
  end(world, intern, 'accepted')
  return true
}

/** Say no without a blow. They get a moment to lower their hands, and Nia hears why. */
export function turnDown(world: World, by: Intern, intern: Intern): void {
  if (intern.surrender?.to !== by.id) return
  const { offers } = intern.surrender
  const { pocket, now } = world.state
  const isLastStand = pocket !== undefined && now >= pocket.shrinksAt
  fighterOf(intern).graceUntil = now + rules.graceAfterNo
  const why = isLastStand ? ' Nobody can step aside any more.' : offers === 'leave' ? ' You had nothing to hand over.' : ''
  end(world, intern, 'refused', `${nameOf(by.id)} refuses your surrender.${why}`)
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

/**
 * Moving or fighting takes Nia's surrender back. People surrender while they run, so movement that never stopped since
 * the press does not count until she lets go and moves again.
 */
export function reconsider(world: World, { move, attack, heavy, evade, heal }: Input): void {
  const { surrender: offered } = world.state.interns.nia
  if (!offered) return
  const isMoving = length(move) > 0.3
  const before = held.get(offered) ?? { isMoving: true, isHealing: false }
  held.set(offered, { isMoving: before.isMoving && isMoving, isHealing: heal })
  if (heal && !before.isHealing) notify(world, { kind: 'status', text: 'Your hands are up. Move to lower them before you heal.' })
  if (attack || heavy || evade || (isMoving && !before.isMoving)) withdrawSurrender(world, world.state.interns.nia)
}

/** Whoever struck Nia lately and is still close enough to hear her. */
function strikerOf(world: World): Intern | undefined {
  const { now, interns } = world.state
  const { nia } = interns
  if (!nia.lastHit || now - nia.lastHit.at > rules.offeredFor || now - (endedAt.get(nia) ?? -Infinity) < rules.restsFor) return undefined
  const striker = interns[nia.lastHit.by]
  if (nia.lastHit.at <= (striker.madeUpWithNiaAt ?? -Infinity)) return undefined
  return canAct(striker) && !striker.surrender && canReach(world, nia, striker, rules.within) ? striker : undefined
}

const isFree = (world: World) => {
  const { nia } = world.state.interns
  return canAct(nia) && !nia.finishing && !isBusy(world, nia)
}

/** Let Nia accept a surrender. */
export function answerYielding(world: World): void {
  if (!isFree(world)) return
  const { nia } = world.state.interns
  const yielding = internsOf(world).find(intern => intern.surrender?.to === 'nia')
  if (!yielding) return
  const { offers } = yielding.surrender!
  const name = nameOf(yielding.id)
  const text = offers === 'leave' ? `Let ${name} go` : `Accept the ${itemNames[offers]} and let ${name} go`
  if (offerAction(world, { action: 'surrender', text, label: 'Accept' }, yielding.id)) acceptSurrender(world, nia, yielding)
}

/** Whom a badly hurt Nia could yield to, also while she still reels from the blow. */
function yieldsTo(world: World): Intern | undefined {
  const { nia } = world.state.interns
  const isAble = canAct(nia) && !nia.finishing && !nia.surrender && nia.health < movementRules.severeBelow
  return isAble ? strikerOf(world) : undefined
}

/** Whether yielding matters more than forcing an exit, which takes long and stops at the next blow. */
export function yieldsBeforeExits(world: World): boolean {
  const { now, interns: { nia } } = world.state
  return nia.lastHit !== undefined && now - nia.lastHit.at < rules.beforeExitsFor
    && nia.exitProgress === undefined && yieldsTo(world) !== undefined
}

/** Let a badly hurt Nia offer her own. It runs after vaults and doors, because a way out matters more. */
export const stepYield: System = (world, { attack, heavy, evade }) => {
  const { state } = world
  const { now, interns: { nia } } = state
  if (state.prompt) otherPromptAt.set(nia, now)
  const striker = yieldsTo(world)
  if (!striker) {
    yieldings.delete(nia)
    return
  }
  const hand = handOf(nia)
  const offers = hand ?? 'leave'
  // A press counts only for the person and the item that the screen named, so any change starts again.
  // Once it counts, a door that takes the button when she can act again does not undo it.
  let offered = yieldings.get(nia)
  if (offered?.to !== striker.id || offered.offers !== offers) {
    // A press right after the words change was still meant for the old ones.
    if (offered) otherPromptAt.set(nia, now)
    offered = { to: striker.id, offers }
    yieldings.set(nia, offered)
  }
  const text = hand ? `Surrender your ${itemNames[hand]} to ${nameOf(striker.id)}` : `Surrender to ${nameOf(striker.id)}`
  const isPressed = offerAction(world, { action: 'surrender', text, label: 'Yield' }, `${striker.id} ${offers}`)
  if (isPressed && now - (otherPromptAt.get(nia) ?? -Infinity) >= rules.readFor) offered.pressedAt = now
  if (attack || heavy || evade) offered.pressedAt = undefined
  if (now - (offered.pressedAt ?? -Infinity) > rules.pressLasts || isBusy(world, nia)) return
  yieldings.delete(nia)
  surrender(world, nia, striker, offers)
}

import { isBusy, nameOf } from '../combat/fighters.ts'
import { combatRules } from '../combat/rules.ts'
import { giveItem, handOf } from '../items/inventory.ts'
import { itemNames, itemRules } from '../items/rules.ts'
import { offerAction } from '../player/action.ts'
import { distance } from '../simulation/points.ts'
import { setRegard } from '../simulation/regards.ts'
import type { Intern, Item } from '../simulation/types.ts'
import { activeInterns, canAct, notify, type System, type World } from '../simulation/world.ts'
import { wantsArm } from './arms.ts'
import { agree, dealingsOf, dealRules, isBesideOf, isSureOf, say } from './dealings.ts'
import { mindOf } from './mind.ts'
import { isFinalStand } from './stance.ts'
import { temperaments, type RivalId, type Temperament } from './temperaments.ts'

export const niasDealRules = {
  /** Nobody bargains this soon after Nia and anybody traded a blow. The screen shows a fight for as long. */
  calmFor: 6,
  /** How likely somebody with nothing against her agrees to a truce that costs her nothing. */
  agrees: { avoider: 0.8, neighbour: 0.7, opportunist: 0.4 } satisfies Record<Temperament['attitude'], number>,
  /** Somebody ruthless who is this much healthier sees no reason to agree. */
  wontAt: 25,
  /** The words must be up this long before a press counts, so a press meant for a door or a shelf never makes a deal. */
  readFor: combatRules.surrender.readFor,
  /** Longer before an item goes, because the question before it has only just been answered. */
  readPriceFor: 0.5,
} as const

/** The deal that the screen offers now, and since when. */
const onScreen = new WeakMap<Intern, { text: string; since: number }>()

const temperamentOf = ({ id }: Intern) => temperaments[id as RivalId]

function wants(rival: Intern, item: Item): boolean {
  if (item !== 'heal') return wantsArm(rival, temperamentOf(rival), item)
  return rival.carrying.length < itemRules.slots && !rival.carrying.includes('heal') && rival.health < temperamentOf(rival).wantsHealBelow
}

function isFighting({ state: { now } }: World, nia: Intern, rival: Intern): boolean {
  const isStruck = (one: Intern, other: Intern) =>
    one.lastHit?.by === other.id && now - one.lastHit.at < niasDealRules.calmFor && one.lastHit.at > (rival.madeUpWithNiaAt ?? -Infinity)
  return isStruck(nia, rival) || isStruck(rival, nia) || (rival.attack !== undefined && (rival.watching ?? 'nia') === 'nia')
}

/** Whether these two could talk terms now: free to talk, face to face, and sure of each other. */
function canBargain(world: World, nia: Intern, rival: Intern): boolean {
  const { now } = world.state
  return canAct(rival) && !rival.surrender && !rival.finishing && !isBusy(world, rival)
    && rival.regards?.nia !== 'trusts' && isSureOf(rival, nia, now) && isBesideOf(world, nia, rival, dealRules.talkWithin)
}

/** Why somebody says no to a truce that costs Nia nothing, or undefined when they agree. */
function refusalOf(world: World, nia: Intern, rival: Intern): string | undefined {
  const { now } = world.state
  const { attitude } = temperamentOf(rival)
  if (rival.regards?.nia === 'blames' || (mindOf(rival, now).grudges.get('nia') ?? -1) > now) return 'Not after what you did.'
  if (attitude === 'opportunist' && rival.health - nia.health >= niasDealRules.wontAt) return 'Why would I? You’re hurt and I’m not.'
  if (dealingsOf(world).sawKeep.get('nia')?.has(rival.id)) return undefined
  return world.random() < niasDealRules.agrees[attitude] ? undefined : 'No. I can’t trust that.'
}

function shake(world: World, nia: Intern, rival: Intern, isPaid: boolean) {
  setRegard(rival, 'nia', 'trusts')
  // Somebody who was paid keeps to it, whatever the odds become.
  agree(world, { by: 'nia', to: rival.id, roomsOpen: world.state.open.length, ...(isPaid && { keptUntil: Infinity }) })
  notify(world, { kind: 'status', text: `You and ${nameOf(rival.id)} have a truce until the next room shuts.` })
}

/**
 * Nia offers a deal herself: a truce until the next room shuts. She asks for it first. Somebody who said no may still
 * take what she holds for it. She can try each once with each person before a room shuts, and every other use of the
 * action button comes first.
 */
export const stepNiasDeals: System = world => {
  const { state } = world
  const { nia } = state.interns
  const { asked, truces } = dealingsOf(world)
  const shown = onScreen.get(nia)
  onScreen.delete(nia)
  const isUnderPressure = state.warning !== undefined || state.open.length < state.roundRooms.length
  if (state.prompt || !isUnderPressure || state.open.length < 2 || isFinalStand(world) || state.offer.state === 'open' || state.demand) return
  if (!canAct(nia) || nia.surrender || nia.finishing || nia.healProgress !== undefined || nia.exitProgress !== undefined || isBusy(world, nia)) return
  const rivals = activeInterns(world).filter(each => each !== nia)
  if (rivals.some(each => canAct(each) && isFighting(world, nia, each))) return
  // Only two people get out, so from half-time on nobody keeps more than one promise.
  const isLate = state.open.length <= state.roundRooms.length / 2
  const isTaken = ({ id }: Intern) => isLate && truces.some(({ by, to }) => by === id || to === id)
  // She has one deal of her own at a time, so whom she asks matters.
  if (isTaken(nia) || truces.some(({ by }) => by === 'nia')) return

  const hand = handOf(nia)
  const termsFor = (rival: Intern) => {
    if (!asked.has(`nia asks ${rival.id}`)) return { key: `nia asks ${rival.id}` }
    const isForSale = hand && !asked.has(`nia pays ${rival.id}`) && rival.regards?.nia !== 'blames' && wants(rival, hand)
    return isForSale ? { key: `nia pays ${rival.id}`, price: hand } : undefined
  }
  const [rival] = rivals
    .filter(each => !isTaken(each) && canBargain(world, nia, each) && termsFor(each))
    .toSorted((left, right) => distance(left.position, nia.position) - distance(right.position, nia.position))
  if (!rival) return
  const { key, price } = termsFor(rival)!
  const name = nameOf(rival.id)
  const text = price ? `Give ${name} your ${itemNames[price]} for a truce until the next room shuts` : `Ask ${name} for a truce until the next room shuts`
  const since = shown?.text === text ? shown.since : state.now
  onScreen.set(nia, { text, since })
  const isPressed = offerAction(world, { action: 'talk', text, label: 'Deal' })
  if (!isPressed || state.now - since < (price ? niasDealRules.readPriceFor : niasDealRules.readFor)) return

  asked.add(key)
  if (price) {
    say(world, nia, `${name}, take my ${itemNames[price]}. Truce until the next room shuts.`)
    giveItem(world, nia, rival, price)
    say(world, rival, 'That’s fair. Deal.')
    shake(world, nia, rival, true)
    return
  }
  say(world, nia, `${name}, truce until the next room shuts?`)
  const refusal = refusalOf(world, nia, rival)
  say(world, rival, refusal ?? (dealingsOf(world).sawKeep.get('nia')?.has(rival.id) ? 'You kept your word last time. Deal.' : 'Okay. Until the next room.'))
  if (!refusal) shake(world, nia, rival, false)
}

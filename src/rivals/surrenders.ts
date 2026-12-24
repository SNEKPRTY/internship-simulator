import { acceptSurrender, surrender } from '../combat/combat.ts'
import { movementRules } from '../interns/movement.ts'
import { distance } from '../simulation/points.ts'
import type { GameEvents, Intern, InternId } from '../simulation/types.ts'
import { canAct, internsOf, isKnockedOut, type World } from '../simulation/world.ts'
import { dealRules } from './dealings.ts'
import { mindOf, type Mind } from './mind.ts'
import { isFinalStand, type Focus } from './stance.ts'
import type { Temperament } from './temperaments.ts'

const surrenderRules = {
  /** Only a fresh blow makes somebody yield, and only to whoever is still in front of them. */
  yieldsAfterBlow: 4,
  yieldsWithin: 3,
  /** Nobody pleads again and again. */
  restsFor: 45,
  /** The least and most seconds a rival looks at somebody who yields before they answer. */
  thinksFor: [0.8, 1.8],
  /** Whoever was let go keeps clear of the other for this long. */
  leavesFor: 30,
} as const

export type Yielding = GameEvents['surrender']
const heard = new WeakMap<World, Yielding[]>()

/** Every offer and answer since the last call. The first call starts listening. */
export function listenForSurrenders(world: World): Yielding[] {
  const known = heard.get(world)
  if (known) return known.splice(0)
  const events: Yielding[] = []
  heard.set(world, events)
  world.events.on('surrender', event => events.push(event))
  return []
}

/** Badly hurt and just hit again, with nobody to help: some of them put their hands up. */
export function yieldTo(world: World, rival: Intern, mind: Mind, temperament: Temperament, focus: Focus | undefined): boolean {
  const { now, interns } = world.state
  const { lastHit } = rival
  if (rival.health >= movementRules.severeBelow || !lastHit || isFinalStand(world)) return false
  if (now - lastHit.at > surrenderRules.yieldsAfterBlow || mind.lastBlowConsidered === lastHit.at) return false
  const other = interns[lastHit.by]
  const contact = focus?.id === other.id ? focus.contact : mind.contacts.get(other.id)
  if (!contact?.isVisible || !canAct(other) || distance(rival.position, contact.position) > surrenderRules.yieldsWithin) return false
  mind.lastBlowConsidered = lastHit.at
  if (now < (mind.yieldsAgainAt ?? 0) || mind.refusedBy.has(other.id) || world.random() >= temperament.yieldShare) return false
  const offers = rival.carrying.includes('heal') ? 'heal' : rival.carrying[0] ?? 'leave'
  if (!surrender(world, rival, other, offers)) return false
  mind.yieldsAgainAt = now + surrenderRules.restsFor
  return true
}

/** Hold still in front of somebody with their hands up, then accept or refuse. Returns whom they are looking at. */
export function answerSurrender(world: World, rival: Intern, mind: Mind, temperament: Temperament): Intern | undefined {
  const { now } = world.state
  const yielding = internsOf(world).find(each => each.surrender?.to === rival.id)
  if (!yielding?.surrender || !canAct(rival) || isKnockedOut(yielding)) {
    mind.answer = undefined
    return undefined
  }
  const { offers, since } = yielding.surrender
  if (mind.answer?.since !== since || mind.answer.id !== yielding.id) {
    const [least, most] = surrenderRules.thinksFor
    // Something real to hand over makes the choice easy.
    const share = isFinalStand(world) ? 0 : offers === 'leave' ? temperament.mercyShare : Math.max(temperament.mercyShare, 0.85)
    mind.answer = { id: yielding.id, since, at: now + least + world.random() * (most - least), isYes: world.random() < share }
  }
  if (now < mind.answer.at) return yielding
  if (!mind.answer.isYes) return undefined
  if (acceptSurrender(world, rival, yielding)) {
    // Whatever was between them before is settled.
    mind.peace.set(yielding.id, now + dealRules.mercySeconds)
    mind.grudges.delete(yielding.id)
    mind.dangers.delete(yielding.id)
    mind.chase = undefined
  }
  return yielding
}

/** What the two of them and everybody watching take away from it. Truces between them are kept in the dealings. */
export function rememberSurrenders(world: World, events: readonly Yielding[]): void {
  const { now } = world.state
  for (const { intern, to, stage } of events) {
    if (stage !== 'accepted' && stage !== 'refused') continue
    for (const each of internsOf(world)) {
      if (each.id === 'nia' || each.id === to || !canAct(each)) continue
      const mind = mindOf(each, now)
      if (each.id !== intern && !mind.contacts.get(to)?.isConfirmed) continue
      if (stage === 'refused') {
        mind.aggressors.add(to)
        mind.merciful.delete(to)
        if (each.id === intern) mind.refusedBy.add(to)
        continue
      }
      mind.merciful.add(to)
      mind.aggressors.delete(to)
      if (each.id === intern) keepClear(mind, to, now)
    }
  }
}

function keepClear(mind: Mind, of: InternId, now: number) {
  mind.grudges.delete(of)
  mind.beatenBy.set(of, now + surrenderRules.leavesFor)
}

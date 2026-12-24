import { headingOf } from '../combat/combat.ts'
import { offerAction } from '../player/action.ts'
import { makeTruce } from '../rivals/dealings.ts'
import { canHear, canSee, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import { setRegard } from '../simulation/regards.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { activeInterns, canAct, notify, type World } from '../simulation/world.ts'
import { accusedScene, partnerScene } from './missing-file.ts'
import { accusedWords, nameOfIntern, partnerWords, sawTheft } from './words.ts'

export const accusedRules = {
  /** Close enough to speak to somebody without shouting. */
  talkWithin: 6,
  /** How long the accused stays with Nia to look for a partner. */
  followsFor: 120,
  /** This near, they notice where she goes without looking at her. */
  noticesWithin: 8,
} as const

type Following = { until: number; lastSawNia: Point; isPromised: boolean }
const followings = new WeakMap<World, Following>()

const say = (world: World, speaker: Intern, line: string) =>
  notify(world, { kind: 'speech', text: `${nameOfIntern[speaker.id]}: ${line}`, position: { ...speaker.position } })

/** Whether they can talk: near each other, with nothing between them, and neither in a fight. */
function canTalk({ state }: World, one: Intern, other: Intern): boolean {
  const isBusy = ({ attackingUntil = 0, evadingUntil = 0 }: Intern) => Math.max(attackingUntil, evadingUntil) > state.now
  return canAct(one) && canAct(other) && !isBusy(one) && !isBusy(other) &&
    distance(one.position, other.position) <= accusedRules.talkWithin && canHear(other, one, accusedRules.talkWithin, state) &&
    hasClearView(one.position, { position: other.position, isQuiet: false }, state)
}

/** Anybody else still in the shift who has nothing against the accused or Nia. */
function findPartner(world: World, accused: Intern): Intern | undefined {
  const { interns, offer } = world.state
  return activeInterns(world).find(each =>
    ![interns.nia, accused].includes(each) && each.id !== offer.terms?.offeredBy &&
    each.regards?.nia !== 'blames' && each.regards?.[accused.id] === undefined && accused.regards?.[each.id] === undefined)
}

/**
 * After the offer, Nia can still tell the accused what is being said about them, and then find them somebody better to
 * stand with. A lie rules this out.
 */
export function stepAccused(world: World, play: (scene: string) => void): void {
  const { state } = world
  const { offer, interns, now } = state
  const { terms, choice } = offer
  if (offer.state !== 'resolved' || !terms || choice === 'back-accusation' || offer.accused === 'partnered' || state.warning) return
  const { nia } = interns
  const accused = interns[terms.accused]
  const name = nameOfIntern[accused.id]
  if (!canAct(nia) || !canAct(accused) || accused.outcome) return
  // Nobody needs a warning about somebody who is gone.
  if (!offer.accused && interns[terms.offeredBy].outcome) return

  if (!offer.accused) {
    if (!canTalk(world, nia, accused) || accused.regards?.nia === 'blames') return
    if (!offerAction(world, { action: 'talk', text: `Tell ${name} what ${nameOfIntern[terms.offeredBy]} says`, label: 'Talk' })) return
    offer.accused = 'told'
    const isPromised = findPartner(world, accused) !== undefined
    followings.set(world, { until: now + accusedRules.followsFor, lastSawNia: { ...nia.position }, isPromised })
    setRegard(accused, 'nia', 'trusts', true)
    const words = accusedWords(terms, sawTheft(state, terms))
    say(world, nia, words.news)
    say(world, accused, words.reply)
    say(world, nia, words.account)
    // Her own account has now reached somebody involved, which is what the mission asks for.
    if (offer.missionActive && choice !== 'limited-account')
      notify(world, { kind: 'story', text: 'A Heal for Your Word: You gave your own account.' })
    if (isPromised) notify(world, { kind: 'status', text: `${name} will follow you to find a partner.` })
    return play(accusedScene)
  }

  const following = followings.get(world)
  const partner = findPartner(world, accused)
  if (!following || !partner || now >= following.until) {
    accused.errand = undefined
    if (following?.isPromised) notify(world, { kind: 'status', text: `${name} stops following you.` })
    followings.delete(world)
    return
  }
  if (canHear(accused, nia, accusedRules.noticesWithin, state) ||
    canSee(accused.position, headingOf(accused.facing), { position: nia.position, isQuiet: nia.gait === 'quiet' }, state))
    following.lastSawNia = { ...nia.position }
  accused.errand = following.lastSawNia
  if (!canTalk(world, nia, partner) || !canTalk(world, accused, partner)) return
  if (!offerAction(world, { action: 'talk', text: `Ask ${nameOfIntern[partner.id]} to team up with ${name}`, label: 'Talk' })) return
  offer.accused = 'partnered'
  offer.partner = partner.id
  accused.errand = undefined
  makeTruce(world, partner, accused)
  const words = partnerWords(accused.id)
  say(world, nia, words.request)
  say(world, partner, words.reply)
  notify(world, { kind: 'status', text: `${nameOfIntern[partner.id]} and ${name} stand together until the next room shuts.` })
  play(partnerScene)
}

import { nameOf } from '../combat/fighters.ts'
import { neighbours, roomNames, type RoomId } from '../office/office.ts'
import { canHear, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import { isLastingRegard, setRegard } from '../simulation/regards.ts'
import { pick } from '../simulation/random.ts'
import { roomOf } from '../simulation/geometry.ts'
import type { Intern, InternId, Point } from '../simulation/types.ts'
import { activeInterns, canAct, isKnockedOut, notify, type World } from '../simulation/world.ts'
import { mindOf, settleScore } from './mind.ts'
import type { Blow } from './senses.ts'
import type { Yielding } from './surrenders.ts'
import { temperaments } from './temperaments.ts'

export const dealRules = {
  /** How near two rivals stand to agree on something. */
  talkWithin: 4,
  /** Nia hears an offer from a little further away, since Celeste follows her at that distance. */
  offersNiaWithin: 6,
  offersAfterWarning: 3,
  /** Somebody hurt this much says that they need a way out. */
  asksBelow: 80,
  earshot: 7,
  /** Nia catches a line from this far away. */
  heardByNiaWithin: 14,
  /** The least seconds between two offers in the whole contest, so the talk stays worth hearing. */
  offersRestFor: 20,
  /** How often they ask at all when they could. */
  asksShare: 0.6,
  /** How often somebody accepts a truce from a rival who has not proved anything yet. */
  acceptShare: 0.5,
  /** A voice carries to somebody they noticed a little while ago, in sight or not. */
  warnWithin: 11,
  remembersFor: 15,
  /** Whoever stands this close to somebody knocked out looks guilty. */
  looksGuiltyWithin: 3,
  blameSeconds: 60,
  /** Even Celeste leaves somebody who surrendered alone for this long. */
  mercySeconds: 20,
  /** Celeste only sells a way out that she walked herself this recently. */
  checkedWithin: 90,
} as const

/** Whoever accepts a surrender keeps to it at least until `keptUntil`. */
type Truce = { by: InternId; to: InternId; roomsOpen: number; keptUntil?: number }
type Knockout = { victim: InternId; by: InternId | undefined; seenBy: Set<InternId>; accusedBy: Set<InternId> }
type Dealings = {
  truces: Truce[]
  /** Pairs who already talked about a truce since the last room sealed. */
  asked: Set<string>
  nextOfferAt: number
  roomsOpen: number
  hasThankedNia: boolean
  /** For each intern who kept a truce they offered, everybody who knows it first hand. */
  sawKeep: Map<InternId, Set<InternId>>
  /** Who was told about which warning. */
  told: Set<string>
  /** How many times somebody was told to look out for an attacker. */
  lookOuts: number
  knockouts: Knockout[]
  /** Blame that came from an accusation. It fades, and it never replaces what the story set. */
  blames: { holder: InternId; about: InternId; until: number; wrongAbout?: Knockout }[]
  /** The last blow on each intern, and who saw it. */
  lastBlows: Map<InternId, { by: InternId; seenBy: InternId[] }>
}
const allDealings = new WeakMap<World, Dealings>()
export function dealingsOf(world: World): Dealings {
  const known = allDealings.get(world)
  if (known) return known
  const dealings: Dealings = {
    truces: [], asked: new Set(), nextOfferAt: 0, hasThankedNia: false, roomsOpen: world.state.open.length, sawKeep: new Map(), told: new Set(), lookOuts: 0,
    knockouts: [], blames: [], lastBlows: new Map(),
  }
  allDealings.set(world, dealings)
  return dealings
}

const isRival = ({ id }: Intern) => id !== 'nia'
/** Nia decides for herself, so she has no temperament. */
const temperamentOf = ({ id }: Intern) => (id === 'nia' ? undefined : temperaments[id])
export const isBesideOf = (world: World, one: Intern, other: Intern, metres: number) =>
  distance(one.position, other.position) <= metres &&
  hasClearView(one.position, { position: other.position, isQuiet: false }, world.state)
export const isSureOf = (one: Intern, other: Intern, now: number) => mindOf(one, now).contacts.get(other.id)?.isConfirmed ?? false

export function say(world: World, speaker: Intern, line: string) {
  const { nia } = world.state.interns
  if (canAct(nia) && canHear(nia, speaker, dealRules.heardByNiaWithin, world.state))
    notify(world, { kind: 'speech', text: `${nameOf(speaker.id)}: ${line}`, position: { ...speaker.position } })
}

// ---- Truces ----

/** A pair has one truce at a time. A new one settles the score for whoever agreed to it, and never cuts an earlier promise short. */
export function agree(world: World, truce: Truce) {
  const { truces } = dealingsOf(world)
  const { interns, now } = world.state
  const isSamePair = ({ by, to }: Truce) => [by, to].toSorted().join() === [truce.by, truce.to].toSorted().join()
  const earlier = truces.findIndex(isSamePair)
  const keptUntil = Math.max(truce.keptUntil ?? 0, earlier < 0 ? 0 : truces.splice(earlier, 1)[0]!.keptUntil ?? 0)
  truces.push({ ...truce, keptUntil })
  for (const [holder, about] of [[truce.by, truce.to], [truce.to, truce.by]] as const)
    if (interns[holder].regards?.[about] === 'trusts') settleScore(mindOf(interns[holder], now), about)
}

function endTruce({ state: { interns } }: World, dealings: Dealings, truce: Truce) {
  dealings.truces.splice(dealings.truces.indexOf(truce), 1)
  for (const [holder, about] of [[truce.by, truce.to], [truce.to, truce.by]] as const)
    if (interns[holder].regards?.[about] === 'trusts') setRegard(interns[holder], about, undefined)
}

/** A truce ends at the next seal, when a partner is hit by the other, or when somebody like Celeste sees a better deal. */
function keepOrBreak(world: World, dealings: Dealings, blows: readonly Blow[]) {
  const { interns, open, now } = world.state
  for (const truce of dealings.truces.slice()) {
    const pair = [interns[truce.by], interns[truce.to]] as const
    if (pair.some(each => each.outcome)) {
      endTruce(world, dealings, truce)
      continue
    }
    if (open.length < truce.roomsOpen) {
      endTruce(world, dealings, truce)
      // The partner knows it was kept, and so does anybody who can see whoever offered it.
      const [keeper] = pair
      const witnesses = activeInterns(world).filter(each => each !== keeper && (pair.includes(each) || isSureOf(each, keeper, now)))
      dealings.sawKeep.set(keeper.id, new Set([...dealings.sawKeep.get(keeper.id) ?? [], ...witnesses.map(({ id }) => id)]))
      continue
    }
    const blow = blows.find(({ victim, by }) => pair.some(({ id }) => id === victim) && pair.some(({ id }) => id === by))
    const other = (each: Intern) => pair.find(one => one !== each)!
    const traitor = now >= (truce.keptUntil ?? 0) && pair.find(each => canAct(each) && isSureOf(each, other(each), now) &&
      isBesideOf(world, each, other(each), dealRules.earshot) &&
      each.health - other(each).health >= (temperamentOf(each)?.betraysAt ?? Infinity))
    if (!blow && !traitor) continue
    endTruce(world, dealings, truce)
    if (blow) {
      blame(world, dealings, interns[blow.victim], blow.by)
      continue
    }
    if (!traitor) continue
    const partner = other(traitor)
    say(world, traitor, `You’re hurt and I’m not, ${nameOf(partner.id)}. The deal is off.`)
    if (canAct(partner) && canHear(partner, traitor, dealRules.earshot, world.state)) blame(world, dealings, partner, traitor.id)
  }
}

/** An accepted surrender works like a truce, for whoever accepted it. The other one only wants to get away. */
function letGo(world: World, yieldings: readonly Yielding[]) {
  const { interns, now, open } = world.state
  for (const { intern, to, stage } of yieldings) {
    if (stage !== 'accepted' || !isRival(interns[to])) continue
    setRegard(interns[to], intern, 'trusts')
    agree(world, { by: to, to: intern, roomsOpen: open.length, keptUntil: now + dealRules.mercySeconds })
  }
}

/** Backing Celeste's story is worth something to her. The truce ends like any other. */
function repayNia(world: World, dealings: Dealings) {
  const { offer, interns, open, now } = world.state
  const { celeste } = interns
  if (dealings.hasThankedNia || offer.choice !== 'back-accusation' || !canAct(celeste)) return
  dealings.hasThankedNia = true
  say(world, celeste, 'You backed me up, Nia. I owe you until the next room shuts.')
  setRegard(celeste, 'nia', 'trusts')
  // She does not go back on it at once.
  agree(world, { by: 'celeste', to: 'nia', roomsOpen: open.length, keptUntil: now + dealRules.mercySeconds })
}

const plainTruceLines = ['NAME, truce? Just until the next room shuts.']
/** Each of them asks in their own way, but the terms are always the same. */
const truceLines: Partial<Record<InternId, readonly string[]>> = {
  celeste: ['NAME, truce? Just until the next room shuts.', 'NAME. We both want the next room. Truce until it shuts?', 'You’re more useful awake, NAME. Truce until the next room shuts?'],
  marisol: ['NAME, we don’t have to do this. Truce until the next room shuts?', 'NAME, watch my back and I’ll watch yours. Until the next room shuts.', 'Hey, NAME. Truce? Until the next room shuts.'],
  yara: ['NAME. Terms: nobody swings until the next room shuts.', 'NAME, a deal. Hands down until the next room shuts.'],
  ellis: ['NAME, truce until the next room shuts? It’s the better bet for both of us.'],
}

/** Ellis pays for a truce with a heal he has seen himself and the other has not. */
function factFor({ state }: World, by: Intern, to: Intern): { id: string; at: Point } | undefined {
  const known = mindOf(to, state.now).heals
  const fact = [...mindOf(by, state.now).heals].find(([id, at]) => !known.has(id) && state.open.includes(roomOf(at)))
  return fact && { id: fact[0], at: fact[1] }
}

/** Two interns agree to leave each other alone until the next room seals. */
export function makeTruce(world: World, by: Intern, to: Intern) {
  setRegard(by, to.id, 'trusts')
  setRegard(to, by.id, 'trusts')
  agree(world, { by: by.id, to: to.id, roomsOpen: world.state.open.length })
}

function offerTruces(world: World, dealings: Dealings) {
  const { state, random } = world
  if (state.now < dealings.nextOfferAt) return
  const isUnderPressure = state.warning !== undefined || dealings.roomsOpen < state.roundRooms.length
  if (!isUnderPressure || state.open.length < 2 || state.offer.state === 'open') return
  // Only two people get out, so from half-time on nobody keeps more than one promise.
  const isLate = state.open.length <= state.roundRooms.length / 2
  const isTaken = ({ id }: Intern) => isLate && dealings.truces.some(({ by, to }) => [by, to].includes(id))
  const rivals = activeInterns(world).filter(each => isRival(each) && canAct(each))
  for (const by of rivals.filter(each => temperamentOf(each)?.offersTruces))
    for (const to of rivals) {
      const pair = [by.id, to.id].toSorted().join()
      if (by === to || isTaken(by) || isTaken(to) || dealings.asked.has(pair) || !isBesideOf(world, by, to, dealRules.talkWithin)) continue
      if (!isSureOf(by, to, state.now) || !isSureOf(to, by, state.now)) continue
      // Nobody asks for peace from somebody they blame, or from somebody they are about to beat.
      if (by.regards?.[to.id] || to.regards?.[by.id]) continue
      if (by.health - to.health >= (temperamentOf(by)?.betraysAt ?? Infinity)) continue
      dealings.asked.add(pair)
      const isProven = mindOf(to, state.now).merciful.has(by.id) || (dealings.sawKeep.get(by.id)?.has(to.id) ?? false)
      if (!isProven && random() >= dealRules.asksShare) continue
      dealings.nextOfferAt = state.now + dealRules.offersRestFor
      const fact = by.id === 'ellis' ? factFor(world, by, to) : undefined
      say(world, by, fact ? `${nameOf(to.id)}, I saw a heal in ${roomNames[roomOf(fact.at)]}. Truce until the next room shuts?`
        : pick(world.random, truceLines[by.id] ?? plainTruceLines).replace('NAME', nameOf(to.id)))
      // He pays with the fact when he says it, so it is theirs whatever they answer.
      if (fact) mindOf(to, state.now).heals.set(fact.id, fact.at)
      if (!isProven && !fact && random() >= dealRules.acceptShare) {
        say(world, to, 'No. I can’t trust that.')
        continue
      }
      say(world, to, isProven ? 'You kept your word last time. Deal.' : fact ? 'Good to know. Deal.' : 'Okay. Until the next room.')
      makeTruce(world, by, to)
    }
}

// ---- A shared warning ----

/**
 * A rival in a closing room says what they need when they are hurt or have never been through the way out. Celeste hears
 * that a way out meets it just as well as her heal, so she pays for a truce with a room she has checked and keeps the
 * heal. Nia has no such line, so Celeste makes her the offer once, unasked.
 */
function sellWayOut(world: World, dealings: Dealings) {
  const { warning, interns, now, open } = world.state
  const { celeste } = interns
  if (!warning || !canAct(celeste)) return
  const hasChecked = (room: RoomId) => now - (mindOf(celeste, now).visitedAt.get(room) ?? -Infinity) <= dealRules.checkedWithin
  for (const each of activeInterns(world)) {
    // Nia values a safe place to go next even when her own room stays open.
    const out = warning.routes[each.room]?.[1] ?? (isRival(each) ? undefined : neighbours(each.room, new Set(warning.retained)).find(hasChecked))
    const key = isRival(each) ? `needs a way out ${warning.issuedAt} ${each.id}` : 'needs a way out nia'
    // The first warning belongs to her other offer, and Nia needs a moment to take in what the PA said.
    if (!isRival(each) && (world.state.offer.state === 'open' || open.length === world.state.roundRooms.length || now - warning.issuedAt < dealRules.offersAfterWarning)) continue
    if (each === celeste || !out || !canAct(each) || dealings.told.has(`sold ${key}`)) continue
    const isTalkingTo = (other: Intern) => other !== each && canAct(other) && (!isRival(each) || isSureOf(each, other, now))
      && isBesideOf(world, each, other, isRival(each) ? dealRules.talkWithin : dealRules.offersNiaWithin)
    if (isRival(each) && !dealings.told.has(key)) {
      const isHurt = each.health < dealRules.asksBelow
      if ((!isHurt && mindOf(each, now).visitedAt.has(out)) || !activeInterns(world).some(isTalkingTo)) continue
      dealings.told.add(key)
      say(world, each, isHurt ? 'I’m hurt. I just need a way out of here.' : 'I don’t know which way is safe.')
    }
    if (!isTalkingTo(celeste) || !isSureOf(celeste, each, now)) continue
    if (!hasChecked(out)) continue
    if (celeste.regards?.[each.id] || each.regards?.celeste) continue
    // A rival who takes it settles the score. Nia is not offered anything in the middle of a fight.
    if (!isRival(each) && (mindOf(celeste, now).grudges.get('nia') ?? -1) > now) continue
    dealings.told.add(`sold ${key}`)
    say(world, celeste, `${nameOf(each.id)}, ${roomNames[out]} is clear. I checked. That buys me a truce until the doors shut.`)
    setRegard(celeste, each.id, 'trusts')
    if (isRival(each)) setRegard(each, 'celeste', 'trusts')
    // She knew how they were when she offered, so that is no reason to break it.
    agree(world, { by: 'celeste', to: each.id, roomsOpen: open.length, keptUntil: warning.sealsAt })
    if (!isRival(each)) continue
    say(world, each, 'Deal. Thank you.')
    mindOf(each, now).isLeavingFor = warning.issuedAt
  }
}

/** Marisol and June tell whoever is with them in a closing room. A rival who hears it leaves at once. */
function shareWarning(world: World, dealings: Dealings, speaker: Intern) {
  const { warning, now } = world.state
  const out = warning?.routes[speaker.room]?.[1]
  if (!warning || !out || !canAct(speaker)) return
  for (const each of activeInterns(world)) {
    const key = `${warning.issuedAt} ${each.id}`
    if (each === speaker || !canAct(each) || each.room !== speaker.room || dealings.told.has(key)) continue
    if (speaker.regards?.[each.id] === 'blames' || distance(speaker.position, each.position) > dealRules.warnWithin) continue
    const contact = mindOf(speaker, now).contacts.get(each.id)
    if (!contact || now - contact.seenAt > dealRules.remembersFor) continue
    dealings.told.add(key)
    say(world, speaker, `${nameOf(each.id)}, this room is closing. Get to ${roomNames[out]}.`)
    if (isRival(each)) mindOf(each, now).isLeavingFor = warning.issuedAt
  }
}

/** Several people can pass on the same warning in one round, so each new one is put another way. */
const lookOutLines: readonly ((listener: string, about: string) => string)[] = [
  (listener, about) => `${listener}, look out for ${about}. I did nothing and got hit.`,
  (listener, about) => `Keep away from ${about}, ${listener}. That was not a fair fight.`,
  (listener, about) => `${listener}, don't turn your back on ${about}.`,
  (listener, about) => `${about} hits people for no reason, ${listener}.`,
]

/** Somebody who was attacked without a reason tells whoever they meet to look out. */
function warnAboutAggressors(world: World, dealings: Dealings) {
  const { interns, now } = world.state
  const rivals = activeInterns(world).filter(each => isRival(each) && canAct(each))
  for (const teller of rivals) {
    for (const about of mindOf(teller, now).attackedBy) {
      if (interns[about].outcome) continue
      for (const listener of rivals) {
        const key = `look out ${about} ${listener.id}`
        if (listener === teller || listener.id === about || dealings.told.has(key)) continue
        if (!isSureOf(teller, listener, now) || !isBesideOf(world, teller, listener, dealRules.talkWithin)) continue
        dealings.told.add(key)
        if (mindOf(listener, now).aggressors.has(about)) continue
        mindOf(listener, now).aggressors.add(about)
        say(world, teller, lookOutLines[dealings.lookOuts++ % lookOutLines.length]!(nameOf(listener.id), nameOf(about)))
      }
    }
  }
}

// ---- Accusations ----

function blame(world: World, dealings: Dealings, holder: Intern, about: InternId, wrongAbout?: Knockout) {
  if (isLastingRegard(holder, about)) return
  if (!isRival(holder) || holder.id === about || holder.regards?.[about] === 'blames') return
  if (holder.regards?.[about] === 'trusts' && !dealings.truces.some(({ by, to }) =>
    [by, to].includes(holder.id) && [by, to].includes(about))) return
  setRegard(holder, about, 'blames')
  dealings.blames.push({ holder: holder.id, about, until: world.state.now + dealRules.blameSeconds, wrongAbout })
}

function forgive(world: World, dealings: Dealings, isOver: (entry: Dealings['blames'][number]) => boolean) {
  dealings.blames = dealings.blames.filter(entry => {
    if (!isOver(entry)) return true
    const holder = world.state.interns[entry.holder]
    if (holder.regards?.[entry.about] === 'blames') setRegard(holder, entry.about, undefined)
    return false
  })
}

function rememberBlows(world: World, dealings: Dealings, blows: readonly Blow[]) {
  const { interns, now } = world.state
  for (const { victim, by } of blows) {
    const seenBy = activeInterns(world).filter(each =>
      each.id === victim || each.id === by || (canAct(each) && isRival(each) && isSureOf(each, interns[by], now))).map(({ id }) => id)
    dealings.lastBlows.set(victim, { by, seenBy })
  }
}

/** Keep one record for each knockout. Nobody reads who did it unless they saw it. */
function rememberKnockouts(world: World, dealings: Dealings) {
  const downed = activeInterns(world).filter(isKnockedOut)
  dealings.knockouts = dealings.knockouts.filter(({ victim }) => downed.some(({ id }) => id === victim))
  for (const { id } of downed) {
    if (dealings.knockouts.some(({ victim }) => victim === id)) continue
    const blow = dealings.lastBlows.get(id)
    dealings.knockouts.push({ victim: id, by: blow?.by, seenBy: new Set(blow?.seenBy), accusedBy: new Set() })
  }
}

/**
 * A rival who finds somebody knocked out blames whoever stands over them, right or wrong. Everybody in earshot who
 * did not see it believes them, unless somebody who saw it is there to say who it really was.
 */
function accuse(world: World, dealings: Dealings) {
  const { interns, now } = world.state
  const awake = activeInterns(world).filter(canAct)
  for (const knockout of dealings.knockouts) {
    // One claim is made about each knockout. After that it travels or gets corrected.
    if (knockout.accusedBy.size) continue
    const victim = interns[knockout.victim]
    for (const finder of awake) {
      if (!isRival(finder) || knockout.seenBy.has(finder.id) || knockout.accusedBy.has(finder.id)) continue
      if (!isSureOf(finder, victim, now)) continue
      const suspect = awake.find(each => each !== finder && isSureOf(finder, each, now) &&
        distance(each.position, victim.position) <= dealRules.looksGuiltyWithin)
      if (!suspect || finder.regards?.[suspect.id] || distance(finder.position, suspect.position) > dealRules.earshot + 2) continue
      knockout.accusedBy.add(finder.id)
      say(world, finder, `${nameOf(suspect.id)}, what did you do to ${nameOf(victim.id)}?`)
      const listeners = awake.filter(each => each !== suspect && isRival(each) &&
        (each === finder || (!knockout.seenBy.has(each.id) && canHear(each, finder, dealRules.earshot, world.state))))
      const { by } = knockout
      const isWrong = by !== undefined && by !== suspect.id
      const owner = isWrong ? awake.find(({ id }) => id === by && id !== 'nia') : undefined
      const confessor = owner && temperamentOf(owner)?.ownsUp && canHear(finder, owner, dealRules.earshot, world.state) ? owner : undefined
      const witness = !confessor && isWrong && awake.find(each => isRival(each) && each.id !== by &&
        knockout.seenBy.has(each.id) && canHear(finder, each, dealRules.earshot, world.state))
      if (confessor) say(world, confessor, 'Leave them out of it. That was me.')
      if (witness) say(world, witness, `No, I saw it. It was ${nameOf(by)}.`)
      for (const listener of listeners) {
        // They heard one account between them, so nobody accuses the same person again.
        knockout.accusedBy.add(listener.id)
        const isSettled = confessor || witness
        if (listener === finder || isSettled || temperamentOf(listener)?.believesClaims)
          blame(world, dealings, listener, isSettled && by ? by : suspect.id, isSettled || !isWrong ? undefined : knockout)
      }
    }
  }
}

/** A wrong claim holds until its believer meets somebody who saw what happened. */
function correct(world: World, dealings: Dealings) {
  const { interns, now } = world.state
  for (const entry of dealings.blames.slice()) {
    const { wrongAbout } = entry
    const holder = interns[entry.holder]
    if (!wrongAbout?.by || !canAct(holder)) continue
    const { by, victim, seenBy } = wrongAbout
    const witness = activeInterns(world).find(each => isRival(each) && canAct(each) && each !== holder && seenBy.has(each.id) &&
      (each.id !== by || temperamentOf(each)?.ownsUp) && isBesideOf(world, each, holder, dealRules.talkWithin) && isSureOf(each, holder, now))
    if (!witness) continue
    say(world, witness, witness.id === by ? `${nameOf(entry.about)} never touched ${nameOf(victim)}. That was me.`
      : `It wasn’t ${nameOf(entry.about)}. ${witness.id === victim ? `${nameOf(by)} did this to me` : `I saw ${nameOf(by)} do it`}.`)
    forgive(world, dealings, each => each === entry)
    blame(world, dealings, holder, by)
  }
}

/** Everything rivals agree, share and claim. Each line is one that Nia can hear, and each changes what somebody does. */
export function stepDealings(world: World, blows: readonly Blow[], yieldings: readonly Yielding[] = []): void {
  const dealings = dealingsOf(world)
  const { open, now } = world.state
  rememberBlows(world, dealings, blows)
  rememberKnockouts(world, dealings)
  letGo(world, yieldings)
  keepOrBreak(world, dealings, blows)
  if (open.length < dealings.roomsOpen) {
    dealings.roomsOpen = open.length
    dealings.asked.clear()
    dealings.nextOfferAt = 0
  }
  forgive(world, dealings, ({ until }) => now >= until)
  accuse(world, dealings)
  correct(world, dealings)
  repayNia(world, dealings)
  sellWayOut(world, dealings)
  offerTruces(world, dealings)
  for (const each of activeInterns(world)) if (temperamentOf(each)?.warns) shareWarning(world, dealings, each)
  warnAboutAggressors(world, dealings)
}

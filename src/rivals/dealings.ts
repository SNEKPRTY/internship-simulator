import { nameOf } from '../combat/fighters.ts'
import { roomNames } from '../office/office.ts'
import { canHear, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import { isLastingRegard, setRegard } from '../simulation/regards.ts'
import { pick } from '../simulation/random.ts'
import type { Intern, InternId } from '../simulation/types.ts'
import { activeInterns, canAct, isKnockedOut, notify, type World } from '../simulation/world.ts'
import { mindOf, settleScore } from './mind.ts'
import type { Blow } from './senses.ts'
import type { Yielding } from './surrenders.ts'

export const dealRules = {
  /** How near two rivals stand to agree on something. */
  talkWithin: 4,
  /** Somebody hurt this much says that they need a way out. */
  asksBelow: 80,
  earshot: 7,
  /** Nia catches a line from this far away. */
  heardByNiaWithin: 14,
  /** How often they ask at all when they could. */
  asksShare: 0.6,
  /** How often somebody accepts a truce from a rival who has not proved anything yet. */
  acceptShare: 0.5,
  /** Celeste breaks a truce with a partner who is this many points of health behind her. */
  betraysAt: 25,
  /** A voice carries to somebody Marisol noticed a little while ago, in sight or not. */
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
  roomsOpen: number
  hasThankedNia: boolean
  /** Everyone who knows first hand that Marisol kept a truce. */
  sawMarisolKeep: Set<InternId>
  /** Who was told about which warning. */
  told: Set<string>
  knockouts: Knockout[]
  /** Blame that came from an accusation. It fades, and it never replaces what the story set. */
  blames: { holder: InternId; about: InternId; until: number; wrongAbout?: Knockout }[]
  /** The last blow on each intern, and who saw it. */
  lastBlows: Map<InternId, { by: InternId; seenBy: InternId[] }>
}
const allDealings = new WeakMap<World, Dealings>()
function dealingsOf(world: World): Dealings {
  const known = allDealings.get(world)
  if (known) return known
  const dealings: Dealings = {
    truces: [], asked: new Set(), hasThankedNia: false, roomsOpen: world.state.open.length, sawMarisolKeep: new Set(), told: new Set(),
    knockouts: [], blames: [], lastBlows: new Map(),
  }
  allDealings.set(world, dealings)
  return dealings
}

const isRival = ({ id }: Intern) => id !== 'nia'
const isBesideOf = (world: World, one: Intern, other: Intern, metres: number) =>
  distance(one.position, other.position) <= metres &&
  hasClearView(one.position, { position: other.position, isQuiet: false }, world.state)
const isSureOf = (one: Intern, other: Intern, now: number) => mindOf(one, now).contacts.get(other.id)?.isConfirmed ?? false

function say(world: World, speaker: Intern, line: string) {
  const { nia } = world.state.interns
  if (canAct(nia) && canHear(nia, speaker, dealRules.heardByNiaWithin, world.state))
    notify(world, { kind: 'speech', text: `${nameOf(speaker.id)}: ${line}`, position: { ...speaker.position } })
}

// ---- Truces ----

/** A pair has one truce at a time. A new one settles the score for whoever agreed to it, and never cuts an earlier promise short. */
function agree(world: World, truce: Truce) {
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

/** A truce ends at the next seal, when a partner is hit by the other, or when Celeste sees a better deal. */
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
      if (truce.by !== 'marisol' && truce.to !== 'marisol') continue
      // Her partner knows it, and so does anybody who can see her now.
      for (const each of activeInterns(world))
        if (each.id !== 'marisol' && (pair.includes(each) || isSureOf(each, interns.marisol, now))) dealings.sawMarisolKeep.add(each.id)
      continue
    }
    const blow = blows.find(({ victim, by }) => pair.some(({ id }) => id === victim) && pair.some(({ id }) => id === by))
    const celeste = pair.find(({ id }) => id === 'celeste')
    const partner = pair.find(each => each !== celeste)!
    const isBetrayed = now >= (truce.keptUntil ?? 0) && celeste && canAct(celeste) && isSureOf(celeste, partner, now) &&
      isBesideOf(world, celeste, partner, dealRules.earshot) &&
      celeste.health - partner.health >= dealRules.betraysAt
    if (!blow && !isBetrayed) continue
    endTruce(world, dealings, truce)
    if (blow) {
      blame(world, dealings, interns[blow.victim], blow.by)
      continue
    }
    say(world, celeste!, `You’re hurt and I’m not, ${nameOf(partner.id)}. The deal is off.`)
    if (canAct(partner) && canHear(partner, celeste!, dealRules.earshot, world.state)) blame(world, dealings, partner, 'celeste')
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

/** Each of them asks in their own way, but the terms are always the same. */
const truceLines = {
  celeste: ['NAME, truce? Just until the next room shuts.', 'NAME. We both want the next room. Truce until it shuts?', 'You’re more useful awake, NAME. Truce until the next room shuts?'],
  marisol: ['NAME, we don’t have to do this. Truce until the next room shuts?', 'NAME, watch my back and I’ll watch yours. Until the next room shuts.', 'Hey, NAME. Truce? Until the next room shuts.'],
} as const

/** Two interns agree to leave each other alone until the next room seals. */
export function makeTruce(world: World, by: Intern, to: Intern) {
  setRegard(by, to.id, 'trusts')
  setRegard(to, by.id, 'trusts')
  agree(world, { by: by.id, to: to.id, roomsOpen: world.state.open.length })
}

function offerTruces(world: World, dealings: Dealings) {
  const { state, random } = world
  const isUnderPressure = state.warning !== undefined || dealings.roomsOpen < state.roundRooms.length
  if (!isUnderPressure || state.open.length < 2 || state.offer.state === 'open') return
  const rivals = activeInterns(world).filter(each => isRival(each) && canAct(each))
  for (const by of rivals.filter(({ id }) => id === 'celeste' || id === 'marisol'))
    for (const to of rivals) {
      const pair = [by.id, to.id].toSorted().join()
      if (by === to || dealings.asked.has(pair) || !isBesideOf(world, by, to, dealRules.talkWithin)) continue
      if (!isSureOf(by, to, state.now) || !isSureOf(to, by, state.now)) continue
      // Nobody asks for peace from somebody they blame, or from somebody they are about to beat.
      if (by.regards?.[to.id] || to.regards?.[by.id]) continue
      if (by.id === 'celeste' && by.health - to.health >= dealRules.betraysAt) continue
      dealings.asked.add(pair)
      const isProven = mindOf(to, state.now).merciful.has(by.id) || (by.id === 'marisol' && dealings.sawMarisolKeep.has(to.id))
      if (!isProven && random() >= dealRules.asksShare) continue
      say(world, by, pick(random, truceLines[by.id === 'celeste' ? 'celeste' : 'marisol']).replace('NAME', nameOf(to.id)))
      if (!isProven && random() >= dealRules.acceptShare) {
        say(world, to, 'No. I can’t trust that.')
        continue
      }
      say(world, to, isProven ? 'You kept your word last time. Deal.' : 'Okay. Until the next room.')
      makeTruce(world, by, to)
    }
}

// ---- A shared warning ----

/**
 * A hurt rival in a closing room says what they need. Celeste hears that a way out meets it just as well as her heal,
 * so she pays for a truce with a room she has checked and keeps the heal.
 */
function sellWayOut(world: World, dealings: Dealings) {
  const { warning, interns, now, open } = world.state
  const { celeste } = interns
  if (!warning) return
  for (const each of activeInterns(world)) {
    const out = warning.routes[each.room]?.[1]
    const key = `needs a way out ${warning.issuedAt} ${each.id}`
    if (!isRival(each) || each === celeste || !out || !canAct(each) || each.health >= dealRules.asksBelow || dealings.told.has(`sold ${key}`)) continue
    const isTalkingTo = (other: Intern) => other !== each && canAct(other) && isSureOf(each, other, now) && isBesideOf(world, each, other, dealRules.talkWithin)
    if (!dealings.told.has(key)) {
      if (!activeInterns(world).some(isTalkingTo)) continue
      dealings.told.add(key)
      say(world, each, 'I’m hurt. I just need a way out of here.')
    }
    const checkedAt = mindOf(celeste, now).visitedAt.get(out)
    if (!canAct(celeste) || !isTalkingTo(celeste) || !isSureOf(celeste, each, now)) continue
    if (checkedAt === undefined || now - checkedAt > dealRules.checkedWithin) continue
    if (celeste.regards?.[each.id] || each.regards?.celeste) continue
    dealings.told.add(`sold ${key}`)
    say(world, celeste, `${nameOf(each.id)}, ${roomNames[out]} is clear. I checked. That buys me a truce until this room shuts.`)
    say(world, each, 'Deal. Thank you.')
    setRegard(celeste, each.id, 'trusts')
    setRegard(each, 'celeste', 'trusts')
    // She knew they were hurt when she offered, so that is no reason to break it.
    agree(world, { by: 'celeste', to: each.id, roomsOpen: open.length, keptUntil: warning.sealsAt })
    mindOf(each, now).isLeavingFor = warning.issuedAt
  }
}

/** Marisol tells whoever is with her in a closing room. A rival who hears it leaves at once. */
function shareWarning(world: World, dealings: Dealings) {
  const { warning, interns, now } = world.state
  const { marisol } = interns
  const out = warning?.routes[marisol.room]?.[1]
  if (!warning || !out || !canAct(marisol)) return
  for (const each of activeInterns(world)) {
    const key = `${warning.issuedAt} ${each.id}`
    if (each === marisol || !canAct(each) || each.room !== marisol.room || dealings.told.has(key)) continue
    if (marisol.regards?.[each.id] === 'blames' || distance(marisol.position, each.position) > dealRules.warnWithin) continue
    const contact = mindOf(marisol, now).contacts.get(each.id)
    if (!contact || now - contact.seenAt > dealRules.remembersFor) continue
    dealings.told.add(key)
    say(world, marisol, `${nameOf(each.id)}, this room is closing. Get to ${roomNames[out]}.`)
    if (isRival(each)) mindOf(each, now).isLeavingFor = warning.issuedAt
  }
}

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
        say(world, teller, `${nameOf(listener.id)}, look out for ${nameOf(about)}. I did nothing and got hit.`)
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
      const witness = by && by !== suspect.id && awake.find(each => isRival(each) && each.id !== by &&
        knockout.seenBy.has(each.id) && canHear(finder, each, dealRules.earshot, world.state))
      if (witness) say(world, witness, `No, I saw it. It was ${nameOf(by)}.`)
      for (const listener of listeners) {
        // They heard one account between them, so nobody accuses the same person again.
        knockout.accusedBy.add(listener.id)
        blame(world, dealings, listener, witness ? by : suspect.id, witness || by === suspect.id ? undefined : knockout)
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
    const { by, seenBy } = wrongAbout
    const witness = activeInterns(world).find(each => isRival(each) && canAct(each) && each !== holder && each.id !== by &&
      seenBy.has(each.id) && isBesideOf(world, each, holder, dealRules.talkWithin) && isSureOf(each, holder, now))
    if (!witness) continue
    say(world, witness, `It wasn’t ${nameOf(entry.about)}. ${witness.id === wrongAbout.victim ? `${nameOf(by)} did this to me` : `I saw ${nameOf(by)} do it`}.`)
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
  }
  forgive(world, dealings, ({ until }) => now >= until)
  accuse(world, dealings)
  correct(world, dealings)
  repayNia(world, dealings)
  sellWayOut(world, dealings)
  offerTruces(world, dealings)
  shareWarning(world, dealings)
  warnAboutAggressors(world, dealings)
}

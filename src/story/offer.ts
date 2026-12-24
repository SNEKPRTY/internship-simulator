import { headingOf } from '../combat/combat.ts'
import { isInGas } from '../lockout/pocket.ts'
import type { RoomId } from '../office/office.ts'
import { giveItem } from '../items/inventory.ts'
import { copierPosition, roomOf } from '../simulation/geometry.ts'
import { isStillOrQuiet } from '../simulation/awareness.ts'
import { canHear, canSee, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { setRegard } from '../simulation/regards.ts'
import type { Intern, InternId, OfferChoice, Pickup, Point } from '../simulation/types.ts'
import { activeInterns, canAct, notify, type System, type World } from '../simulation/world.ts'
import { stepAccused } from './accused.ts'
import {
  accusedScene, answerScene, coverScene, finishScene, handoffScene, missingFile, offerScene, partnerScene, playAtOnce, playNext,
  queueScene, saturdayScene, triggersMissingFile, witnessScene,
} from './missing-file.ts'
import { honestAccount, nameOfIntern, sawTheft, type OfferTerms } from './words.ts'

export const offerRules = {
  /** Celeste goes for a heal once somebody else has had time to get near it. */
  searchAfter: 12,
  callsWithin: 8,
  talkWithin: 4,
  /** This close, Celeste makes the offer without being asked. */
  offersWithin: 2.4,
  waitsAfterCalling: 12,
  givesUpAfter: 45,
  earshot: 7,
  /** How far Nia's question to everybody carries. */
  callCarries: 14,
  /** This close to where they last saw something, a rival notices that it is gone. */
  looksAround: 1.8,
  answerWithin: 40,
  waitsForWitness: 30,
  /** After this long, Celeste points out that nobody has come. */
  nobodyCameAfter: 14,
  answerAfterWitness: 25,
  witnessSpeaksWithin: 4,
  /** Time for Nia to leave after exposing Celeste. */
  headStart: 15,
  leavesBeyond: 6,
  remembersSeeing: 60,
  /** The memory waits until the offer has been said. */
  sceneAfter: 3.5,
  /** How long a scene that could not start waits for a calmer moment before it would be stale. */
  offerFilmedWithin: 10,
  momentFilmedWithin: 5,
  /** Losing sight of each other for a moment does not end the offer. */
  losesSightFor: 3,
  /** One round in this many goes by without any offer. */
  noOfferIn: 6,
  dangerWithin: 8,
  /** No scene starts until this long after the last blow nearby. */
  calmFor: 5,
  /** Nobody bargains with somebody they traded blows with this recently. */
  bargainsAfterFight: 10,
  /** Two memories never play back to back. */
  restsBetween: 10,
  /** The copier has done its work by then, and Nia has seen what it does. */
  learnsAfter: 7,
  seesCopierWithin: 6,
  /** Slipping past somebody means going this far quietly, but not right into them. */
  crossesMetres: 1.5,
  passesBeyond: 2.2,
} as const

/** Whether Celeste will try this at all. The seed decides, so the same seed always gives the same round. */
export const hasOffer = (seed: number) => seededRandom(seed ^ 0x0ffe)() >= 1 / offerRules.noOfferIn

/** The one intern here who would make this offer. */
const offererId: InternId = 'celeste'
/** Looking for the same heal, so there is often somebody who really saw it go. */
const searcherId: InternId = 'marisol'

/** Open floor in each room, in the order that the doors join them. */
const roundsOf: readonly Point[] = [{ x: 19, z: 8 }, { x: 19.2, z: 19 }, { x: 11.8, z: 20 }, { x: 9.5, z: 14.5 }, { x: 7, z: 9 }]

/** What the story remembers between ticks. Nobody else needs it, so it stays out of the shared state. */
type Memory = {
  calledAt?: number
  offeredAt?: number
  /** When the exposed offerer starts to blame Nia. */
  blamesAt?: number
  hasAsked: boolean
  /** When Celeste will say that nobody came. */
  nobodyCameAt?: number
  roomsAtFirst?: number
  hasGivenUp: boolean
  /** Where Nia was when she began to slip past somebody who follows a sound. */
  crossingFrom?: Point
  sceneEndedAt?: number
  niaSaw: Partial<Record<InternId, number>>
  /** When Nia watched somebody walk out of the room she was in. */
  niaSawLeave: Partial<Record<InternId, number>>
  rooms: Partial<Record<InternId, RoomId>>
  /** Where each rival last saw Nia, Celeste and the heals. They act on nothing else. */
  lastSaw: Partial<Record<InternId, Map<string, Point>>>
  /** Where the witness heard Nia ask, or last saw the one who makes the offer. */
  witnessGoesTo?: Point
  lastFightAt?: number
  /** When Nia and the one who makes the offer last went at each other. */
  quarrelAt?: number
  resolvedAt?: number
  /** When Nia and the one who makes the offer last had a clear view of each other. */
  clearAt?: number
  /** A scene that was not safe to start yet. */
  pending?: { scene: string; until: number }
  /** How many rooms Celeste has looked through. */
  stop: number
}
const memories = new WeakMap<World, Memory>()
function memoryOf(world: World): Memory {
  const known = memories.get(world)
  if (known) return known
  const memory: Memory = { hasAsked: false, hasGivenUp: false, niaSaw: {}, niaSawLeave: {}, rooms: {}, lastSaw: {}, stop: 0 }
  memories.set(world, memory)
  return memory
}

const sees = (world: World, watcher: Intern, other: Intern) =>
  canSee(watcher.position, headingOf(watcher.facing), { position: other.position, isQuiet: isStillOrQuiet(other) }, world.state)
const hears = (world: World, listener: Intern, speaker: Intern) =>
  canHear(listener, speaker, offerRules.earshot, world.state)
const isClear = (world: World, from: Intern, to: Intern) =>
  hasClearView(from.position, { position: to.position, isQuiet: false }, world.state)
const isFighting = (world: World, { attackingUntil, evadingUntil }: Intern) =>
  Math.max(attackingUntil ?? 0, evadingUntil ?? 0) > world.state.now
const isStaying = ({ state }: World, { room }: Pick<Intern, 'room'>) =>
  state.open.includes(room) && !state.warning?.closing.includes(room)

const say = (world: World, speaker: Intern, line: string) =>
  notify(world, { kind: 'speech', text: `${nameOfIntern[speaker.id]}: ${line}`, position: { ...speaker.position } })

/** What an answer to the offer leaves behind outlasts anything the rivals tell each other. */
const regard = (intern: Intern, about: InternId, opinion: 'trusts' | 'blames') => setRegard(intern, about, opinion, true)

/** Record once who saw a heal being taken. Everything said about it later rests on this. */
function watch(world: World, memory: Memory) {
  const { interns, pickups, now } = world.state
  for (const pickup of pickups) {
    if (!pickup.takenBy || pickup.seenTakenBy) continue
    const taker = interns[pickup.takenBy]
    pickup.seenTakenBy = activeInterns(world)
      .filter(each => each !== taker && canAct(each) && sees(world, each, taker)).map(each => each.id)
  }
  const { nia } = interns
  for (const other of activeInterns(world)) {
    if (other === nia) continue
    const { id, room } = other
    const isSeen = canAct(nia) && sees(world, nia, other)
    if (isSeen) memory.niaSaw[id] = now
    if (room === nia.room) delete memory.niaSawLeave[id]
    else if (isSeen && memory.rooms[id] === nia.room && memory.rooms.nia === nia.room) memory.niaSawLeave[id] = now
    memory.rooms[id] = room
  }
  memory.rooms.nia = nia.room
  for (const id of [offererId, searcherId]) if (canAct(interns[id])) look(world, memory, interns[id])
  const isFightNear = [nia, ...activeInterns(world)].some(each =>
    isFighting(world, each) && distance(each.position, nia.position) <= offerRules.dangerWithin)
  if (isFightNear) memory.lastFightAt = now
  const offerer = interns[offererId]
  const isQuarrel = distance(nia.position, offerer.position) <= offerRules.talkWithin && (isFighting(world, nia) || isFighting(world, offerer))
  if (isQuarrel) memory.quarrelAt = now
}

/** What one rival sees now. A place that turns out to be empty is forgotten. */
function look(world: World, memory: Memory, watcher: Intern) {
  const { interns, pickups } = world.state
  const known = (memory.lastSaw[watcher.id] ??= new Map())
  const heading = headingOf(watcher.facing)
  const note = (name: string, position: Point, isThere: boolean, isQuiet = false) => {
    if (isThere && canSee(watcher.position, heading, { position, isQuiet }, world.state)) known.set(name, { ...position })
    else {
      const last = known.get(name)
      if (last && distance(watcher.position, last) < offerRules.looksAround) known.delete(name)
    }
  }
  for (const { id, position, takenBy } of pickups) note(id, position, !takenBy)
  for (const id of ['nia', offererId] as const)
    if (id !== watcher.id) note(id, interns[id].position, canAct(interns[id]), isStillOrQuiet(interns[id]))
}

/** A heal that this intern took from the floor and still has. */
const takenHeal = ({ state }: World, { id, carrying }: Intern) =>
  carrying.includes('heal') ? state.pickups.find(({ item, takenBy }) => item === 'heal' && takenBy === id) : undefined

const isRecent = ({ state }: World, at = -Infinity) => state.now - at < offerRules.remembersSeeing

/** Film this moment, unless somebody could hurt Nia right now. The lines are captions either way. */
function playLive(world: World, memory: Memory, scene: string, isQuiet = isSafe(world, memory), within: number = offerRules.momentFilmedWithin) {
  const { state } = world
  state.scenes = playAtOnce(state.scenes, scene, isQuiet)
  memory.pending = state.scenes.playing === scene ? undefined : { scene, until: state.now + within }
}

/** Try again while the people in the scene are still together and the moment has not passed. */
function playPending(world: World, memory: Memory) {
  const { state } = world
  const { pending } = memory
  if (!pending) return
  const { nia } = state.interns
  const { terms } = state.offer
  const isAboutAccused = pending.scene === accusedScene || pending.scene === partnerScene
  const other = terms && state.interns[isAboutAccused ? terms.accused : terms.offeredBy]
  const isAboutOffer = pending.scene === offerScene || pending.scene === witnessScene
  const isStale = state.now >= pending.until || isAboutOffer && state.offer.state !== 'open' ||
    pending.scene === offerScene && state.scenes.played.includes(missingFile)
  if (isStale || !other) memory.pending = undefined
  else if (isWithinTalk(world, nia, other)) playLive(world, memory, pending.scene, isSafe(world, memory), pending.until - state.now)
}

/** The best person to blame did not see the truth, and Nia noticed them nearby. */
const chooseAccused = (world: World, memory: Memory, taken: Pickup) =>
  activeInterns(world)
    .filter(({ id }) => id !== 'nia' && id !== offererId)
    .map(({ id }) => ({ id, fit: (taken.seenTakenBy?.includes(id) ? 0 : 2) + (isRecent(world, memory.niaSaw[id]) ? 1 : 0) }))
    .toSorted((left, right) => right.fit - left.fit)[0]

function openOffer(world: World, memory: Memory, isMission: boolean): void {
  const { interns, now, offer } = world.state
  const offerer = interns[offererId]
  const taken = takenHeal(world, offerer)
  const accused = taken && chooseAccused(world, memory, taken)
  if (!accused) return
  const terms: OfferTerms = {
    offeredBy: offererId, accused: accused.id, sawAccusedLeave: isRecent(world, memory.niaSawLeave[accused.id]),
    heardBy: activeInterns(world).filter(each => each !== offerer && canAct(each) && hears(world, each, offerer)).map(each => each.id),
    witness: taken.seenTakenBy?.find(id => id !== 'nia' && id !== accused.id),
    witnessHasSpoken: false, expiresAt: now + offerRules.answerWithin,
  }
  memory.offeredAt = now
  memory.clearAt = now
  Object.assign(offer, { state: 'open', missionActive: isMission, terms, choices: choicesFor(terms, memory) })
  say(world, offerer, `${nameOfIntern[accused.id]} took a heal. I have a spare. Say you saw it happen, and it's yours.`)
  const heard = {
    offeredBy: offererId, accused: accused.id, heardBy: terms.heardBy, needsBacking: true,
    healHeldBy: offerer.carrying.includes('heal') ? offererId : undefined,
    // The heal was really taken by the one who offers it, so nobody can have seen the accused do it.
    witnesses: [],
  }
  if (triggersMissingFile(heard, 'nia')) world.state.scenes = queueScene(world.state.scenes, missingFile)
  playLive(world, memory, offerScene, isSafe(world, memory), offerRules.offerFilmedWithin)
}

const choicesFor = ({ witnessHasSpoken }: OfferTerms, { hasAsked }: Memory): OfferChoice[] => [
  'back-accusation', 'limited-account', ...(witnessHasSpoken || hasAsked ? [] : ['ask-witness' as const]), 'walk-away',
]

/** The middle of the next room, for somebody who knows neither where a heal is nor where Nia went. */
function nextStop(world: World, memory: Memory, { position }: Intern): Point | undefined {
  const stops = roundsOf.filter(place => isStaying(world, { room: roomOf(place) }))
  if (!stops.length) return undefined
  if (distance(position, stops[memory.stop % stops.length]!) < offerRules.looksAround) memory.stop += 1
  return stops[memory.stop % stops.length]
}

/** Bring Celeste to a heal and then to Nia. The offer can start by asking, or by Celeste coming over. */
function leadUp(world: World, memory: Memory, wantsToTalk: boolean): void {
  const { state } = world
  const offerer = state.interns[offererId]
  const { nia } = state.interns
  const searcher = state.interns[searcherId]
  offerer.errand = undefined
  searcher.errand = undefined
  if (!canAct(offerer) || memory.hasGivenUp) return
  // Nobody bargains while a door is closing. She starts again once the rooms have sealed.
  if (state.warning) {
    memory.calledAt = undefined
    return
  }
  const taken = takenHeal(world, offerer)
  if (!taken) {
    const healSeenBy = ({ id }: Intern) => state.pickups.filter(({ item }) => item === 'heal')
      .map(pickup => memory.lastSaw[id]?.get(pickup.id)).find(place => place && isStaying(world, { room: roomOf(place) }))
    searcher.errand = healSeenBy(searcher)
    if (state.now >= offerRules.searchAfter) offerer.errand = healSeenBy(offerer) ?? nextStop(world, memory, offerer)
    return
  }
  // With nobody left to blame, there is nothing to offer.
  if (!chooseAccused(world, memory, taken)) return
  if (!canAct(nia) || !state.open.includes(nia.room) || isFighting(world, nia) || isFighting(world, offerer)) return
  // After a fight they have to calm down first, and then Celeste starts again.
  const isAngry = offerer.regards?.nia === 'blames' || state.now - (memory.quarrelAt ?? -Infinity) < offerRules.bargainsAfterFight
  if (isAngry) {
    memory.calledAt = undefined
    return
  }
  const metres = distance(nia.position, offerer.position)
  const canTalk = isClear(world, offerer, nia)
  if (memory.calledAt === undefined && metres <= offerRules.callsWithin && sees(world, offerer, nia)) {
    memory.calledAt = state.now
    say(world, offerer, 'Nia. Over here. I have something you need.')
  }
  const waited = memory.calledAt === undefined ? 0 : state.now - memory.calledAt
  if (waited > offerRules.givesUpAfter) {
    memory.hasGivenUp = true
    return
  }
  if (canTalk && memory.calledAt !== undefined && metres <= offerRules.talkWithin) {
    if (wantsToTalk && !state.prompt) return openOffer(world, memory, true)
    const isCalm = isSafe(world, memory) || waited > offerRules.waitsAfterCalling
    if (metres <= offerRules.offersWithin && isCalm) return openOffer(world, memory, false)
    state.prompt ??= { action: 'talk', text: `Ask what ${nameOfIntern[offererId]} wants` }
  }
  const isWaiting = memory.calledAt !== undefined && waited < offerRules.waitsAfterCalling
  if (isWaiting) offerer.errand = { ...offerer.position }
  else {
    const lastPlace = memory.lastSaw[offererId]?.get('nia')
    offerer.errand = lastPlace && isStaying(world, { room: roomOf(lastPlace) }) ? lastPlace : nextStop(world, memory, offerer)
  }
}

/** The heal really changes hands. It is never copied. */
function giveHeal(world: World, from: Intern, to: Intern) {
  const isInHand = giveItem(world, from, to, 'heal')
  notify(world, {
    kind: 'status',
    text: `${nameOfIntern[from.id]} ${isInHand ? 'gave you the heal.' : 'put the heal down beside you. Your slots are full.'}`,
  })
}

function close(world: World, choice?: OfferChoice) {
  const { offer, interns } = world.state
  Object.assign(offer, { state: 'resolved', choice, choices: [] })
  memoryOf(world).resolvedAt = world.state.now
  for (const intern of Object.values(interns)) intern.errand = undefined
  if (!choice) notify(world, { kind: 'status', text: 'The offer is off.' })
  if (!offer.missionActive) return
  const text = choice === 'limited-account' ? 'You gave your own account.'
    : choice === 'back-accusation' ? `You said what ${nameOfIntern[offererId]} wanted, not what you saw.` : 'You have not given your own account yet.'
  notify(world, { kind: 'story', text: `A Heal for Your Word: ${text}` })
}

function answer(world: World, terms: OfferTerms, choice: OfferChoice, memory: Memory): void {
  const { interns, offer, pickups, now } = world.state
  const { nia } = interns
  const offerer = interns[terms.offeredBy]
  const accused = nameOfIntern[terms.accused]
  // Asked first, because the answer itself can turn somebody against Nia.
  const isQuiet = isSafe(world, memory)
  if (choice === 'ask-witness') {
    memory.hasAsked = true
    memory.nobodyCameAt = now + offerRules.nobodyCameAfter
    offer.choices = choicesFor(terms, memory)
    terms.expiresAt = Math.max(terms.expiresAt, now + offerRules.waitsForWitness)
    say(world, nia, 'Did anybody else see it?')
    say(world, offerer, 'I saw it. That should be enough.')
    const witness = terms.witness && interns[terms.witness]
    if (witness) {
      const hasHeard = canHear(witness, nia, offerRules.callCarries, world.state)
      memory.witnessGoesTo = hasHeard ? { ...offerer.position } : memory.lastSaw[witness.id]?.get(offerer.id)
    }
    return
  }
  if (choice === 'back-accusation') {
    say(world, nia, `I saw ${accused} take it.`)
    giveHeal(world, offerer, nia)
    for (const listener of activeInterns(world)) {
      if (listener === nia || listener === offerer || listener.id === terms.accused) continue
      if (!canAct(listener) || !hears(world, listener, nia)) continue
      const knowsBetter = pickups.some(({ item, takenBy, seenTakenBy }) => item === 'heal' && takenBy === offerer.id && seenTakenBy?.includes(listener.id))
      regard(listener, knowsBetter ? 'nia' : terms.accused, 'blames')
    }
  } else if (choice === 'limited-account') {
    say(world, nia, honestAccount(terms, sawTheft(world.state, terms)))
    if (terms.witnessHasSpoken) {
      say(world, offerer, 'Fine. Take it. We are done here.')
      giveHeal(world, offerer, nia)
      memory.blamesAt = now + offerRules.headStart
      if (terms.witness) regard(interns[terms.witness], 'nia', 'trusts')
    } else say(world, offerer, 'Then I have nothing for you.')
  } else say(world, offerer, 'Suit yourself. I am keeping it.')
  close(world, choice)
  if (isWithinTalk(world, nia, offerer)) playLive(world, memory, answerScene, isQuiet)
}

/** The offer stands until Nia answers, leaves, runs out of time or the heal is gone. */
function holdOffer(world: World, terms: OfferTerms, memory: Memory, choice?: OfferChoice): void {
  const { state } = world
  const { nia } = state.interns
  const offerer = state.interns[terms.offeredBy]
  const isOff = !canAct(nia) || !canAct(offerer) || !offerer.carrying.includes('heal') ||
    isFighting(world, nia) || isFighting(world, offerer) ||
    [nia, offerer].some(({ room }) => !state.open.includes(room))
  if (isOff) return close(world)
  const isFacing = isClear(world, offerer, nia)
  if (isFacing) memory.clearAt = state.now
  const hasLeft = distance(nia.position, offerer.position) > offerRules.leavesBeyond ||
    state.now - (memory.clearAt ?? -Infinity) > offerRules.losesSightFor
  if (hasLeft || state.now >= terms.expiresAt) {
    answer(world, terms, 'walk-away', memory)
    return notify(world, { kind: 'status', text: `You gave no answer. ${nameOfIntern[offerer.id]} keeps the heal.` })
  }
  // A heal never changes hands through a wall.
  if (choice && isFacing && state.offer.choices.includes(choice)) return answer(world, terms, choice, memory)
  offerer.errand = { ...offerer.position }

  if (!terms.witnessHasSpoken && memory.nobodyCameAt !== undefined && state.now >= memory.nobodyCameAt) {
    memory.nobodyCameAt = undefined
    say(world, offerer, 'See? Nobody. So, what do you say?')
  }
  const witness = terms.witness && state.interns[terms.witness]
  if (!witness || terms.witnessHasSpoken || !canAct(witness)) return
  const isBeside = distance(witness.position, offerer.position) <= offerRules.witnessSpeaksWithin && isClear(world, witness, offerer)
  if (!isBeside) {
    if (memory.hasAsked) witness.errand = memory.witnessGoesTo
    return
  }
  witness.errand = { ...witness.position }
  terms.witnessHasSpoken = true
  terms.expiresAt = Math.max(terms.expiresAt, state.now + offerRules.answerAfterWitness)
  state.offer.choices = choicesFor(terms, memory)
  say(world, witness, `${nameOfIntern[offerer.id]}, why did you take the heal? I watched you do it.`)
  say(world, offerer, 'That is not what happened. Nia, back me up.')
  playLive(world, memory, witnessScene)
  // Somebody came when Nia asked. That is the help the memory is about.
  if (memory.hasAsked) state.scenes = queueScene(state.scenes, saturdayScene)
}

/** The accused only learns what Nia said by coming close enough to hear about it. */
function spreadNews(world: World, terms: OfferTerms, choice?: OfferChoice): void {
  if (choice !== 'back-accusation' && choice !== 'limited-account') return
  const { interns } = world.state
  const accused = interns[terms.accused]
  if (accused.regards?.nia || !canAct(accused)) return
  const isLie = choice === 'back-accusation'
  const tellers = [interns.nia, ...(isLie ? [interns[terms.offeredBy]] : [])]
  if (!tellers.some(teller => canAct(teller) && hears(world, accused, teller))) return
  regard(accused, 'nia', isLie ? 'blames' : 'trusts')
  if (hears(world, interns.nia, accused))
    say(world, accused, isLie ? 'You said you saw me take it. You did not see anything.' : 'You told them what you saw. Thank you.')
  notify(world, { kind: 'status', text: `${nameOfIntern[accused.id]} ${isLie ? 'heard your lie and blames you.' : 'trusts you now.'}` })
}

const isWithinTalk = (world: World, one: Intern, other: Intern) =>
  distance(one.position, other.position) <= offerRules.leavesBeyond && isClear(world, one, other)

function isSafe(world: World, memory: Memory): boolean {
  const { state } = world
  const { nia } = state.interns
  if (state.pocket || isInGas(state, nia) || state.now - (memory.lastFightAt ?? -Infinity) < offerRules.calmFor) return false
  if (state.warning || !state.open.includes(nia.room) || !canAct(nia) || nia.healProgress !== undefined) return false
  const isTalkOver = state.offer.state === 'resolved' && state.now - (memory.resolvedAt ?? 0) > offerRules.momentFilmedWithin
  const talksTo = isTalkOver ? undefined : offererId
  const hasSealed = memory.roomsAtFirst !== undefined && state.open.length < memory.roomsAtFirst
  /** Seeing Nia is no threat by itself. A grudge is, and so is anybody but a friend once rooms have sealed. */
  const isAfterNia = ({ id, mood, regards }: Intern) =>
    mood === 'confirmed' && (regards?.nia === 'blames' || hasSealed && regards?.nia !== 'trusts' && id !== talksTo)
  return !isFighting(world, nia) && !activeInterns(world).some(each =>
    each !== nia && canAct(each) && (isAfterNia(each) || isFighting(world, each)) &&
    distance(each.position, nia.position) <= offerRules.dangerWithin)
}

/** A memory may follow a filmed offer at once. Otherwise the offer has to be said in full first. */
function isQuietBreak(world: World, memory: Memory): boolean {
  const { now, scenes, offer } = world.state
  const hasBeenSaid = scenes.played.includes(offerScene) || now - (memory.offeredAt ?? -Infinity) >= offerRules.sceneAfter
  // Only the missing file belongs inside the offer. The others wait until it is settled.
  if (scenes.waiting[0] === missingFile) return hasBeenSaid && isSafe(world, memory)
  const hasRested = now - (memory.sceneEndedAt ?? -Infinity) >= offerRules.restsBetween
  return hasRested && offer.state !== 'open' && isSafe(world, memory)
}

/** Two moments that no answer leads to: learning from the copier, and slipping past somebody who follows a sound. */
function watchForMoments(world: World, memory: Memory): void {
  const { state } = world
  const { nia } = state.interns
  if (!canAct(nia)) return
  const run = state.copierRuns?.G4
  const hasRun = run !== undefined && state.now - run.at >= offerRules.learnsAfter
  if (hasRun && distance(nia.position, copierPosition) <= offerRules.seesCopierWithin)
    state.scenes = queueScene(state.scenes, handoffScene)
  if (state.scenes.played.includes(coverScene) || state.offer.state === 'open') return
  const others = activeInterns(world).filter(each => each !== nia && canAct(each))
  // A rival who is busy with somebody else has not found Nia.
  const isFound = others.some(each => (each.mood === 'confirmed' || each.mood === 'searching') && sees(world, each, nia))
  // They may arrive and look around while Nia is still on her way past.
  const follows = ({ mood }: Intern) => mood === 'investigating' || memory.crossingFrom !== undefined && mood === 'searching'
  const searcher = others.find(each => follows(each) && sees(world, nia, each) &&
    distance(each.position, nia.position) <= offerRules.dangerWithin && distance(each.position, nia.position) >= offerRules.passesBeyond)
  if (isFound || !searcher || nia.gait !== 'quiet') {
    memory.crossingFrom = undefined
    return
  }
  memory.crossingFrom ??= { ...nia.position }
  if (distance(memory.crossingFrom, nia.position) >= offerRules.crossesMetres) playLive(world, memory, coverScene)
}

export const stepStory: System = (world, input) => {
  const { state } = world
  const { offer } = state
  const memory = memoryOf(world)
  if (memory.roomsAtFirst === undefined) {
    memory.roomsAtFirst = state.open.length
    memory.hasGivenUp = !hasOffer(state.seed) && !state.interns[offererId].carrying.includes('heal')
  }
  watch(world, memory)
  if (offer.state === 'none') leadUp(world, memory, input.action)
  else if (offer.state === 'open' && offer.terms) holdOffer(world, offer.terms, memory, input.choice)
  else if (offer.terms) {
    spreadNews(world, offer.terms, offer.choice)
    if (memory.blamesAt !== undefined && state.now >= memory.blamesAt) {
      regard(state.interns[offer.terms.offeredBy], 'nia', 'blames')
      memory.blamesAt = undefined
    }
    stepAccused(world, scene => playLive(world, memory, scene))
  }
  playPending(world, memory)
  watchForMoments(world, memory)
  if (state.scenes.waiting.length) state.scenes = playNext(state.scenes, isQuietBreak(world, memory))
}

export const stepScene: System = (world, input) => {
  const { state } = world
  if (!input.sceneFinished) return
  state.scenes = finishScene(state.scenes)
  memoryOf(world).sceneEndedAt = state.now
}

import type { RoomId } from '../office/office.ts'
import { giveItem } from '../items/inventory.ts'
import { roomOf } from '../simulation/geometry.ts'
import { canHear, canSee, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { Intern, InternId, OfferChoice, Pickup, Point } from '../simulation/types.ts'
import { activeInterns, canAct, notify, type System, type World } from '../simulation/world.ts'
import { finishScene, missingFile, playNext, queueScene, triggersMissingFile } from './missing-file.ts'
import { honestAccount, nameOfIntern, type OfferTerms } from './words.ts'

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
  answerWithin: 40,
  waitsForWitness: 30,
  answerAfterWitness: 25,
  witnessSpeaksWithin: 4,
  /** Time for Nia to leave after exposing Celeste. */
  headStart: 15,
  leavesBeyond: 6,
  remembersSeeing: 60,
  /** The memory waits until the offer has been said. */
  sceneAfter: 3.5,
  dangerWithin: 8,
} as const

/** The one intern here who would make this offer. */
const offererId: InternId = 'celeste'
/** Looking for the same heal, so there is often somebody who really saw it go. */
const searcherId: InternId = 'marisol'

/** What the story remembers between ticks. Nobody else needs it, so it stays out of the shared state. */
type Memory = {
  calledAt?: number
  offeredAt?: number
  /** When the exposed offerer starts to blame Nia. */
  blamesAt?: number
  hasAsked: boolean
  roomsAtFirst?: number
  hasGivenUp: boolean
  niaSaw: Partial<Record<InternId, number>>
  /** When Nia watched somebody walk out of the room she was in. */
  niaSawLeave: Partial<Record<InternId, number>>
  rooms: Partial<Record<InternId, RoomId>>
}
const memories = new WeakMap<World, Memory>()
function memoryOf(world: World): Memory {
  const known = memories.get(world)
  if (known) return known
  const memory: Memory = { hasAsked: false, hasGivenUp: false, niaSaw: {}, niaSawLeave: {}, rooms: {} }
  memories.set(world, memory)
  return memory
}

const headingOf = ({ facing }: Intern): Point => ({ x: Math.sin(facing), z: Math.cos(facing) })
const sees = (world: World, watcher: Intern, { position, gait }: Intern) =>
  canSee(watcher.position, headingOf(watcher), { position, isQuiet: gait === 'quiet' }, world.state.open)
const hears = (world: World, listener: Intern, speaker: Intern) =>
  canHear(listener, speaker, offerRules.earshot, world.state.open)
const isClear = (world: World, from: Intern, to: Intern) =>
  hasClearView(from.position, { position: to.position, isQuiet: false }, world.state.open)
const isFighting = (world: World, { attackingUntil, evadingUntil }: Intern) =>
  Math.max(attackingUntil ?? 0, evadingUntil ?? 0) > world.state.now
const isStaying = ({ state }: World, { room }: Pick<Intern, 'room'>) =>
  state.open.includes(room) && !state.warning?.closing.includes(room)

const say = (world: World, speaker: Intern, line: string) =>
  notify(world, { kind: 'speech', text: `${nameOfIntern[speaker.id]}: ${line}`, position: { ...speaker.position } })

function regard(intern: Intern, about: InternId, opinion: 'trusts' | 'blames') {
  intern.regards = { ...intern.regards, [about]: opinion }
}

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
}

/** A heal that this intern took from the floor and still has. */
const takenHeal = ({ state }: World, { id, carrying }: Intern) =>
  carrying.includes('heal') ? state.pickups.find(({ item, takenBy }) => item === 'heal' && takenBy === id) : undefined

const isRecent = ({ state }: World, at = -Infinity) => state.now - at < offerRules.remembersSeeing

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
  Object.assign(offer, { state: 'open', missionActive: isMission, terms, choices: choicesFor(terms, memory) })
  say(world, offerer, `${nameOfIntern[accused.id]} took a heal. I have a spare. Say you saw it happen, and it's yours.`)
  const heard = {
    offeredBy: offererId, accused: accused.id, heardBy: terms.heardBy, needsBacking: true,
    healHeldBy: offerer.carrying.includes('heal') ? offererId : undefined,
    // The heal was really taken by the one who offers it, so nobody can have seen the accused do it.
    witnesses: [],
  }
  if (triggersMissingFile(heard, 'nia')) world.state.scenes = queueScene(world.state.scenes, missingFile)
}

const choicesFor = ({ witnessHasSpoken }: OfferTerms, { hasAsked }: Memory): OfferChoice[] => [
  'back-accusation', 'limited-account', ...(witnessHasSpoken || hasAsked ? [] : ['ask-witness' as const]), 'walk-away',
]

/** Bring Celeste to a heal and then to Nia. The offer can start by asking, or by Celeste coming over. */
function leadUp(world: World, memory: Memory, wantsToTalk: boolean): void {
  const { state } = world
  const offerer = state.interns[offererId]
  const { nia } = state.interns
  const searcher = state.interns[searcherId]
  offerer.errand = undefined
  searcher.errand = undefined
  if (!canAct(offerer) || memory.hasGivenUp) return
  const taken = takenHeal(world, offerer)
  if (!taken) {
    const heal = state.pickups.find(({ item, takenBy, position }) => item === 'heal' && !takenBy && isStaying(world, { room: roomOf(position) }))
    if (heal) searcher.errand = { ...heal.position }
    if (heal && state.now >= offerRules.searchAfter) offerer.errand = { ...heal.position }
    return
  }
  // With nobody left to blame, there is nothing to offer.
  if (!chooseAccused(world, memory, taken)) return
  if (!canAct(nia) || !state.open.includes(nia.room) || isFighting(world, nia) || isFighting(world, offerer)) return
  const metres = distance(nia.position, offerer.position)
  const canTalk = isClear(world, offerer, nia)
  if (memory.calledAt === undefined && canTalk && metres <= offerRules.callsWithin) {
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
    if (metres <= offerRules.offersWithin) return openOffer(world, memory, false)
    state.prompt ??= { action: 'talk', text: `Ask what ${nameOfIntern[offererId]} wants` }
  }
  const isWaiting = memory.calledAt !== undefined && waited < offerRules.waitsAfterCalling
  if (isWaiting) offerer.errand = { ...offerer.position }
  else if (isStaying(world, nia)) offerer.errand = { ...nia.position }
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
  for (const intern of Object.values(interns)) intern.errand = undefined
  if (!choice) notify(world, { kind: 'status', text: 'The offer is off.' })
  if (!offer.missionActive) return
  const text = choice === 'limited-account' ? 'You gave your own account.' : 'You never gave your own account.'
  notify(world, { kind: 'story', text: `A Heal for Your Word: ${text}` })
}

function answer(world: World, terms: OfferTerms, choice: OfferChoice, memory: Memory): void {
  const { interns, offer, pickups, now } = world.state
  const { nia } = interns
  const offerer = interns[terms.offeredBy]
  const accused = nameOfIntern[terms.accused]
  if (choice === 'ask-witness') {
    memory.hasAsked = true
    offer.choices = choicesFor(terms, memory)
    terms.expiresAt = Math.max(terms.expiresAt, now + offerRules.waitsForWitness)
    say(world, nia, 'Did anybody else see it?')
    say(world, offerer, 'I saw it. That should be enough.')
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
    const sawTheft = pickups.some(({ item, takenBy, seenTakenBy }) => item === 'heal' && takenBy === offerer.id && seenTakenBy?.includes('nia'))
    say(world, nia, honestAccount(terms, sawTheft))
    if (terms.witnessHasSpoken) {
      say(world, offerer, 'Fine. Take it. We are done here.')
      giveHeal(world, offerer, nia)
      memory.blamesAt = now + offerRules.headStart
      if (terms.witness) regard(interns[terms.witness], 'nia', 'trusts')
    } else say(world, offerer, 'Then I have nothing for you.')
  } else say(world, offerer, 'Suit yourself. I am keeping it.')
  close(world, choice)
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
  // Checked before the answer, so a heal never changes hands through a wall.
  const hasLeft = distance(nia.position, offerer.position) > offerRules.leavesBeyond || !isClear(world, offerer, nia)
  if (hasLeft || state.now >= terms.expiresAt) return answer(world, terms, 'walk-away', memory)
  if (choice && state.offer.choices.includes(choice)) return answer(world, terms, choice, memory)
  offerer.errand = { ...offerer.position }

  const witness = terms.witness && state.interns[terms.witness]
  if (!witness || terms.witnessHasSpoken || !canAct(witness)) return
  const isBeside = distance(witness.position, offerer.position) <= offerRules.witnessSpeaksWithin && isClear(world, witness, offerer)
  if (!isBeside) {
    if (memory.hasAsked) witness.errand = { ...offerer.position }
    return
  }
  witness.errand = { ...witness.position }
  terms.witnessHasSpoken = true
  terms.expiresAt = Math.max(terms.expiresAt, state.now + offerRules.answerAfterWitness)
  state.offer.choices = choicesFor(terms, memory)
  say(world, witness, `${nameOfIntern[offerer.id]}, why did you take the heal? I watched you do it.`)
  say(world, offerer, 'That is not what happened. Nia, back me up.')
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
}

function isSafeForScene(world: World, memory: Memory): boolean {
  const { state } = world
  const { nia } = state.interns
  if (state.warning || !state.open.includes(nia.room) || !canAct(nia) || nia.healProgress !== undefined) return false
  if (state.now - (memory.offeredAt ?? 0) < offerRules.sceneAfter) return false
  const talksTo = state.offer.state === 'open' ? state.offer.terms?.offeredBy : undefined
  const hasSealed = memory.roomsAtFirst !== undefined && state.open.length < memory.roomsAtFirst
  /** Seeing Nia is no threat by itself. A grudge is, and so is anybody but a friend once rooms have sealed. */
  const isAfterNia = ({ id, mood, regards }: Intern) =>
    mood === 'confirmed' && (regards?.nia === 'blames' || hasSealed && regards?.nia !== 'trusts' && id !== talksTo)
  return !isFighting(world, nia) && !activeInterns(world).some(each =>
    each !== nia && canAct(each) && (isAfterNia(each) || isFighting(world, each)) &&
    distance(each.position, nia.position) <= offerRules.dangerWithin)
}

export const stepStory: System = (world, input) => {
  const { state } = world
  const { offer } = state
  const memory = memoryOf(world)
  memory.roomsAtFirst ??= state.open.length
  watch(world, memory)
  if (offer.state === 'none') leadUp(world, memory, input.action)
  else if (offer.state === 'open' && offer.terms) holdOffer(world, offer.terms, memory, input.choice)
  else if (offer.terms) {
    spreadNews(world, offer.terms, offer.choice)
    if (memory.blamesAt !== undefined && state.now >= memory.blamesAt) {
      regard(state.interns[offer.terms.offeredBy], 'nia', 'blames')
      memory.blamesAt = undefined
    }
  }
  if (state.scenes.waiting.length) state.scenes = playNext(state.scenes, isSafeForScene(world, memory))
}

export const stepScene: System = ({ state }, input) => {
  if (input.sceneFinished) state.scenes = finishScene(state.scenes)
}

import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { startActions } from '../player/action.ts'
import { stepLockout } from '../lockout/schedule.ts'
import { roomOf } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { add, direction, distance, scale } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type Input, type InternId, type OfferChoice, type GameEvents, type GameState, type Point, type StartKind } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { accusedRules } from './accused.ts'
import { accusedScene, answerScene, coverScene, handoffScene, isClockPaused, missingFile, offerScene, partnerScene, saturdayScene, witnessScene } from './missing-file.ts'
import { hasOffer, offerRules, stepScene, stepStory } from './offer.ts'
import { describeOffer } from './words.ts'

type Simulation = { state: GameState; step(input: Input): void }

/** The story and the round clock alone, so that what rivals and fights decide cannot change these tests. */
function openStory(start: StartKind, seed = 7): Simulation {
  const random = seededRandom(seed)
  const world: World = { state: startState(seed, start, random), random, events: mitt<GameEvents>() }
  return {
    state: world.state,
    step(given) {
      // The short scenes are skipped at once, so these tests only wait for the memory they are about.
      const { playing } = world.state.scenes
      const input = playing && playing !== missingFile ? { ...given, sceneFinished: true } : given
      stepScene(world, input, tickSeconds)
      if (isClockPaused(world.state.scenes)) return
      world.state.prompt = undefined
      startActions(world, input)
      stepStory(world, input, tickSeconds)
      stepLockout(world, input, tickSeconds)
    },
  }
}
const nearOffer = () => openStory('before-offer')
const texts = ({ state }: Simulation) => state.notices.map(({ text }) => text)
const put = ({ state }: Simulation, id: InternId, position: Point) => Object.assign(state.interns[id], { position, room: roomOf(position) })

/** One tick, with interns that do nothing but their errands. */
function step(simulation: Simulation, input: Partial<Input> = {}) {
  simulation.step({ ...idleInput, ...input })
  const { state } = simulation
  if (state.scenes.playing) return
  for (const { id, position, errand } of Object.values(state.interns)) {
    const next = errand && distance(position, errand) > 1.6 && findPath(position, errand, state.open)?.[0]
    if (next) put(simulation, id, add(position, scale(direction(position, next), Math.min(distance(position, next), 3 * tickSeconds))))
  }
}
/** Step until something is true, or fail after this many seconds of the round. */
function runUntil(simulation: Simulation, isDone: () => boolean, input: Partial<Input> = {}, seconds = 60) {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) {
    if (isDone()) return
    step(simulation, input)
  }
  throw new Error('It never happened.')
}
const wait = (simulation: Simulation, seconds: number) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(simulation)
}
const isOpen = ({ state }: Simulation) => () => state.offer.state === 'open'
const isPlaying = ({ state }: Simulation) => () => state.scenes.playing === missingFile
const finishMemory = (simulation: Simulation) => simulation.step({ ...idleInput, sceneFinished: true })
const choose = (simulation: Simulation, choice: OfferChoice) => simulation.step({ ...idleInput, choice })

function throughMission() {
  const simulation = nearOffer()
  runUntil(simulation, () => simulation.state.prompt?.action === 'talk')
  runUntil(simulation, isOpen(simulation), { action: true })
  return simulation
}
function withoutMission() {
  const simulation = nearOffer()
  runUntil(simulation, isOpen(simulation))
  return simulation
}

test.each([['through the mission', throughMission, true], ['without the mission', withoutMission, false]] as const)(
  'the same offer plays the same memory once %s', (_name, begin, isMission) => {
    const simulation = begin()
    expect(simulation.state.offer.missionActive).toBe(isMission)
    expect(simulation.state.offer.terms).toMatchObject({ offeredBy: 'celeste', accused: 'aaron', sawAccusedLeave: false })
    runUntil(simulation, isPlaying(simulation))
    finishMemory(simulation)
    expect(simulation.state.scenes.played).toEqual([offerScene, missingFile])
    choose(simulation, 'walk-away')
    wait(simulation, 8)
    expect(simulation.state.scenes).toEqual({ waiting: [], played: [offerScene, missingFile, answerScene] })
  },
)

test('the round stops while the memory plays, and the offer still stands after it', () => {
  const simulation = throughMission()
  runUntil(simulation, isPlaying(simulation))
  const { now } = simulation.state
  wait(simulation, 60)
  expect(simulation.state.now).toBe(now)
  finishMemory(simulation)
  expect(simulation.state.offer.state).toBe('open')
  expect(describeOffer(simulation.state)?.choices.map(({ id }) => id))
    .toEqual(['back-accusation', 'limited-account', 'ask-witness', 'walk-away'])
})

test('during a warning the memory waits, the round runs on, and an answer given meanwhile stays', () => {
  const simulation = nearOffer()
  // The first warning comes at 60 seconds, just after the offer.
  simulation.state.now = 59
  const { aaron } = simulation.state.interns
  Object.assign(aaron, { mood: 'confirmed', regards: { nia: 'blames' } })
  runUntil(simulation, isOpen(simulation), { action: true })
  expect(simulation.state.warning).toBeUndefined()
  runUntil(simulation, () => simulation.state.warning !== undefined)
  Object.assign(aaron, { mood: 'unaware', regards: undefined })
  wait(simulation, offerRules.sceneAfter + 1)
  expect(simulation.state.warning).toBeDefined()
  expect(simulation.state.scenes.waiting).toEqual([missingFile])
  expect(simulation.state.now).toBeGreaterThan(62)
  choose(simulation, 'walk-away')
  expect(simulation.state.offer).toMatchObject({ state: 'resolved', choice: 'walk-away' })
  // Nia stays where it is safe until the rooms have sealed.
  const safe = simulation.state.warning!.retained[0]!
  put(simulation, 'nia', { G1: { x: 7, z: 9 }, G2: { x: 19, z: 7.7 }, G3: { x: 7, z: 20 }, G4: { x: 19.2, z: 19 } }[safe as 'G1'])
  runUntil(simulation, isPlaying(simulation))
  expect(simulation.state.offer.choice).toBe('walk-away')
})

test('a memory waits while a rival is after Nia', () => {
  const simulation = throughMission()
  const { aaron } = simulation.state.interns
  aaron.mood = 'confirmed'
  aaron.regards = { nia: 'blames' }
  wait(simulation, 6)
  expect(simulation.state.scenes.waiting).toEqual([missingFile])
  aaron.mood = 'unaware'
  wait(simulation, 1)
  expect(isPlaying(simulation)()).toBe(true)
})

test('somebody who only watches does not hold the memory back', () => {
  const simulation = throughMission()
  simulation.state.interns.aaron.mood = 'confirmed'
  wait(simulation, offerRules.sceneAfter + 0.5)
  expect(isPlaying(simulation)()).toBe(true)
})

test('a lie moves the real heal and turns the accused against Nia', () => {
  const simulation = throughMission()
  const { nia, celeste, aaron } = simulation.state.interns
  choose(simulation, 'back-accusation')
  expect([nia.carrying, celeste.carrying]).toEqual([['heal'], []])
  wait(simulation, 1)
  expect(aaron.regards?.nia).toBe('blames')
})

test('an accused who is out of earshot only learns about the lie by coming closer', () => {
  const simulation = throughMission()
  const { aaron } = simulation.state.interns
  put(simulation, 'aaron', { x: 25, z: 23 })
  choose(simulation, 'back-accusation')
  throughScenes(simulation, 1)
  expect(aaron.regards).toBeUndefined()
  put(simulation, 'aaron', { x: 4, z: 13.5 })
  throughScenes(simulation, 0.1)
  expect(aaron.regards?.nia).toBe('blames')
})

test('an honest account costs the heal and earns trust', () => {
  const simulation = throughMission()
  const { nia, celeste, aaron } = simulation.state.interns
  choose(simulation, 'limited-account')
  expect(texts(simulation)).toContain("Nia: I didn't see Aaron take anything.")
  expect(texts(simulation)).toContain('A Heal for Your Word: You gave your own account.')
  expect([nia.carrying, celeste.carrying]).toEqual([[], ['heal']])
  wait(simulation, 1)
  expect(aaron.regards?.nia).toBe('trusts')
})

test('asking brings the real witness, and the honest account then wins the heal', () => {
  const simulation = throughMission()
  const { state } = simulation
  choose(simulation, 'ask-witness')
  runUntil(simulation, () => {
    if (isPlaying(simulation)()) finishMemory(simulation)
    return state.offer.terms!.witnessHasSpoken
  }, {}, 30)
  expect(state.offer.state).toBe('open')
  expect(state.offer.choices).not.toContain('ask-witness')
  expect(describeOffer(state)?.detail).toStartWith('Marisol says')
  // The numbers stay the same, and the question that has been answered can no longer be asked.
  expect(describeOffer(state)?.choices.map(({ isOver }) => isOver)).toEqual([false, false, true, false])
  choose(simulation, 'limited-account')
  expect(state.interns.nia.carrying).toEqual(['heal'])
  expect(state.interns.celeste.regards?.nia).toBeUndefined()
  expect(state.interns.marisol.regards?.nia).toBe('trusts')
  wait(simulation, offerRules.headStart + 1)
  expect(state.interns.celeste.regards?.nia).toBe('blames')
})

test('when nobody saw it, nobody comes and the offer runs out', () => {
  const simulation = nearOffer()
  simulation.state.pickups[0]!.seenTakenBy = []
  runUntil(simulation, isOpen(simulation))
  choose(simulation, 'ask-witness')
  runUntil(simulation, () => {
    if (isPlaying(simulation)()) finishMemory(simulation)
    return simulation.state.offer.state === 'resolved'
  }, {}, 50)
  expect(simulation.state.offer).toMatchObject({ choice: 'walk-away', terms: { witnessHasSpoken: false } })
})

test('the offer ends without a choice when the heal is gone', () => {
  const simulation = throughMission()
  simulation.state.interns.celeste.carrying = []
  simulation.step(idleInput)
  expect(simulation.state.offer).toMatchObject({ state: 'resolved', choices: [] })
  expect(simulation.state.offer.choice).toBeUndefined()
  expect(describeOffer(simulation.state)).toBeUndefined()
})

test('no heal means no offer and no memory', () => {
  const simulation = nearOffer()
  simulation.state.interns.celeste.carrying = []
  wait(simulation, 50)
  expect(simulation.state.offer.state).toBe('none')
  expect(simulation.state.scenes.waiting).toEqual([])
})

test('nobody bargains in the middle of a fight, or right after one', () => {
  const simulation = nearOffer()
  const { state } = simulation
  put(simulation, 'nia', { x: 5.5, z: 9 })
  state.interns.nia.attackingUntil = state.now + 0.5
  step(simulation)
  const foughtUntil = state.now + 0.5
  runUntil(simulation, () => state.now > foughtUntil + offerRules.bargainsAfterFight - 0.5, { action: true })
  expect(state.offer.state).toBe('none')
  expect(state.prompt).toBeUndefined()
  runUntil(simulation, isOpen(simulation), { action: true })
})

test('Celeste makes no offer to somebody she blames', () => {
  const simulation = nearOffer()
  simulation.state.interns.celeste.regards = { nia: 'blames' }
  throughScenes(simulation, 5, { action: true })
  expect(simulation.state.offer.state).toBe('none')
})

test('Celeste stops asking after Nia keeps away', () => {
  const simulation = nearOffer()
  runUntil(simulation, () => texts(simulation).some(text => text.startsWith('Celeste:')))
  put(simulation, 'nia', { x: 25, z: 22 })
  simulation.state.interns.celeste.errand = undefined
  put(simulation, 'celeste', { x: 1, z: 1 })
  const { celeste } = simulation.state.interns
  runUntil(simulation, () => {
    put(simulation, 'celeste', { x: 1, z: 1 })
    return simulation.state.now > offerRules.givesUpAfter + 2
  })
  expect(celeste.errand).toBeUndefined()
  expect(simulation.state.offer.state).toBe('none')
})

test('in an ordinary round Celeste goes for the heal, and only real witnesses are recorded', () => {
  const simulation = openStory('normal')
  const { state } = simulation
  const [heal] = state.pickups
  // Celeste looks for one, and only goes to it once she has seen it.
  runUntil(simulation, () => state.interns.celeste.errand !== undefined)
  expect(state.interns.celeste.errand).not.toEqual(heal!.position)
  put(simulation, 'celeste', { x: 9.5, z: 18.5 })
  state.interns.celeste.facing = Math.PI
  step(simulation)
  expect(state.interns.celeste.errand).toEqual(heal!.position)
  // Marisol looks at the heal from two metres away. Aaron is behind a wall.
  expect(heal!.position).toEqual({ x: 9.5, z: 14 })
  put(simulation, 'marisol', { x: 9.5, z: 16 })
  state.interns.marisol.facing = Math.PI
  put(simulation, 'celeste', heal!.position)
  put(simulation, 'aaron', { x: 1, z: 1 })
  heal!.takenBy = 'celeste'
  state.interns.celeste.carrying.push('heal')
  simulation.step(idleInput)
  expect(heal!.seenTakenBy).toEqual(['marisol'])
  runUntil(simulation, isOpen(simulation), {}, 60)
  expect(state.offer.terms!.witness).toBe('marisol')
})

function playWithWitness() {
  const simulation = throughMission()
  choose(simulation, 'ask-witness')
  wait(simulation, 3)
  finishMemory(simulation)
  wait(simulation, 30)
  return JSON.stringify(simulation.state)
}
test('the same choices always give the same round', () => {
  expect(playWithWitness()).toBe(playWithWitness())
})

test('Nia only says that somebody left after watching them walk out', () => {
  const simulation = nearOffer()
  put(simulation, 'aaron', { x: 4, z: 11 })
  step(simulation)
  put(simulation, 'aaron', { x: 4, z: 13 })
  runUntil(simulation, isOpen(simulation), { action: true })
  expect(simulation.state.offer.terms!.sawAccusedLeave).toBe(true)
  choose(simulation, 'limited-account')
  expect(texts(simulation)).toContain("Nia: I saw Aaron leave. I didn't see Aaron take anything.")
})

test('no heal changes hands through a wall', () => {
  const simulation = throughMission()
  put(simulation, 'nia', { x: 7, z: 13 })
  choose(simulation, 'back-accusation')
  expect(simulation.state.interns.nia.carrying).toEqual([])
  throughScenes(simulation, offerRules.losesSightFor + 0.1)
  expect(simulation.state.offer.choice).toBe('walk-away')
  expect(simulation.state.interns.nia.carrying).toEqual([])
})

test('Celeste does not call when nobody is left to blame', () => {
  const simulation = nearOffer()
  for (const { id } of Object.values(simulation.state.interns))
    if (id !== 'nia' && id !== 'celeste') simulation.state.interns[id].outcome = id === 'marisol' ? 'escaped' : 'dead'
  wait(simulation, 3)
  expect(texts(simulation).some(text => text.startsWith('Celeste:'))).toBe(false)
  expect(simulation.state.prompt).toBeUndefined()
})

/** Which scenes played, in order, when each is skipped at once. */
function throughScenes(simulation: Simulation, seconds: number, input: Partial<Input> = {}) {
  for (let tick = 0; tick < seconds / tickSeconds; tick++)
    step(simulation, { ...input, sceneFinished: simulation.state.scenes.playing !== undefined })
  return simulation.state.scenes.played
}

test('a danger nearby keeps the live scenes away, but not the offer', () => {
  const simulation = nearOffer()
  simulation.state.interns.aaron.regards = { nia: 'blames' }
  simulation.state.interns.aaron.mood = 'confirmed'
  runUntil(simulation, isOpen(simulation), { action: true })
  choose(simulation, 'walk-away')
  expect(simulation.state.offer.choice).toBe('walk-away')
  expect(throughScenes(simulation, 1)).toEqual([])
})

test('a witness who came because Nia asked brings the Saturday memory, once the offer is settled', () => {
  const simulation = throughMission()
  choose(simulation, 'ask-witness')
  throughScenes(simulation, 20)
  expect(simulation.state.scenes.played).toEqual([offerScene, missingFile, witnessScene])
  choose(simulation, 'limited-account')
  expect(throughScenes(simulation, offerRules.restsBetween - 1)).not.toContain(saturdayScene)
  expect(throughScenes(simulation, 2)).toEqual([offerScene, missingFile, witnessScene, answerScene, saturdayScene])
})

test('the copier brings the messy handoff once, and only when Nia is there to see it', () => {
  for (const [place, played] of [[{ x: 19, z: 21 }, [handoffScene]], [{ x: 4, z: 9 }, []]] as const) {
    const simulation = openStory('normal')
    put(simulation, 'nia', place)
    simulation.state.copierRuns = { G4: { at: 0, by: 'nia' } }
    expect(throughScenes(simulation, offerRules.learnsAfter + 3)).toEqual([...played])
  }
})

test('slipping past somebody who follows a sound is filmed, unless they found her', () => {
  for (const [mood, played] of [['investigating', [coverScene]], ['confirmed', []]] as const) {
    const simulation = openStory('normal')
    const { nia, marisol } = simulation.state.interns
    put(simulation, 'nia', { x: 15, z: 19.5 })
    put(simulation, 'marisol', { x: 16.5, z: 22.8 })
    Object.assign(nia, { gait: 'quiet', facing: 0 })
    marisol.mood = mood
    for (let moved = 0; moved < 2.6; moved += 0.05) {
      put(simulation, 'nia', { x: 15 + moved, z: 19.5 })
      throughScenes(simulation, tickSeconds)
    }
    expect(throughScenes(simulation, 0.1)).toEqual([...played])
  }
})

test('an offer that runs out says so', () => {
  const simulation = throughMission()
  throughScenes(simulation, offerRules.answerWithin + 2)
  expect(texts(simulation)).toContain('You gave no answer. Celeste keeps the heal.')
})

test('Celeste goes to where she last saw Nia, never to where Nia really is', () => {
  const simulation = nearOffer()
  const { celeste } = simulation.state.interns
  simulation.step(idleInput)
  put(simulation, 'nia', { x: 25, z: 22 })
  runUntil(simulation, () => {
    expect(celeste.errand).not.toEqual({ x: 25, z: 22 })
    return simulation.state.now > offerRules.waitsAfterCalling + 5
  })
  expect(celeste.errand).toBeDefined()
})

test.each([['still', false], ['quiet', false], ['walk', true]] as const)(
  'behind the reception desk with the gait %s, whether Celeste learns where Nia is: %s', (gait, isFound) => {
    const simulation = nearOffer()
    const { nia, celeste } = simulation.state.interns
    put(simulation, 'nia', { x: 7, z: 3 })
    put(simulation, 'celeste', { x: 7, z: 11.2 })
    nia.gait = gait
    celeste.facing = Math.PI
    simulation.step(idleInput)
    expect(celeste.errand?.x === nia.position.x && celeste.errand.z === nia.position.z).toBe(isFound)
  })

test('a witness too far away to hear the question does not come', () => {
  const simulation = throughMission()
  put(simulation, 'marisol', { x: 25, z: 23 })
  choose(simulation, 'ask-witness')
  throughScenes(simulation, 5)
  expect(simulation.state.interns.marisol.errand).toBeUndefined()
})

test('no scene starts right after a fight or in the last safe circle', () => {
  for (const isFight of [true, false]) {
    const simulation = nearOffer()
    const { state } = simulation
    if (isFight) state.interns.aaron.attackingUntil = 0.5
    else state.pocket = { room: 'G1', centre: { x: 7, z: 9 }, radius: 9, startRadius: 9, shrinksAt: 900, endsAt: 999 }
    runUntil(simulation, isOpen(simulation), { action: true })
    expect(state.scenes.playing).toBeUndefined()
    expect(throughScenes(simulation, offerRules.calmFor - 2)).toEqual([])
    expect(throughScenes(simulation, 4)).toEqual(isFight ? [offerScene, missingFile] : [])
  }
})

test('Celeste makes no offer while a door is closing', () => {
  const simulation = nearOffer()
  simulation.state.now = 59.9
  runUntil(simulation, () => simulation.state.warning !== undefined)
  wait(simulation, 5)
  expect(simulation.state.offer.state).toBe('none')
  expect(simulation.state.prompt?.action).not.toBe('talk')
})

test('some rounds go by without an offer, and Celeste leaves the heal alone', () => {
  const quietSeeds = Array.from({ length: 60 }, (_, seed) => seed).filter(seed => !hasOffer(seed))
  expect(quietSeeds.length).toBeGreaterThan(4)
  expect(quietSeeds.length).toBeLessThan(18)
  const simulation = openStory('normal', quietSeeds[0])
  runUntil(simulation, () => {
    expect(simulation.state.interns.celeste.errand).toBeUndefined()
    return simulation.state.now > 40
  })
  expect(simulation.state.offer.state).toBe('none')
})

test('losing sight of Celeste for a moment does not end the offer', () => {
  const simulation = throughMission()
  put(simulation, 'nia', { x: 7, z: 13 })
  throughScenes(simulation, offerRules.losesSightFor - 1)
  expect(simulation.state.offer.state).toBe('open')
  throughScenes(simulation, 2)
  expect(simulation.state.offer.choice).toBe('walk-away')
})

/** The offer is over, and Aaron stands near Nia. */
function besideAaron(choice: OfferChoice) {
  const simulation = throughMission()
  throughScenes(simulation, 5)
  choose(simulation, choice)
  throughScenes(simulation, 1)
  put(simulation, 'nia', { x: 9.5, z: 8 })
  put(simulation, 'aaron', { x: 7, z: 8 })
  put(simulation, 'marisol', { x: 19, z: 20 })
  throughScenes(simulation, 0.1)
  return simulation
}
const press = (simulation: Simulation) => {
  throughScenes(simulation, 0.1)
  throughScenes(simulation, 0.1, { action: true })
  throughScenes(simulation, 0.1)
}

test('Nia can tell Aaron about the offer, which completes the mission, and then find Aaron a partner', () => {
  const simulation = besideAaron('walk-away')
  const { offer, interns } = simulation.state
  expect(simulation.state.prompt?.text).toBe('Tell Aaron what Celeste says')
  press(simulation)
  expect(offer.accused).toBe('told')
  expect(interns.aaron.regards?.nia).toBe('trusts')
  expect(texts(simulation)).toContain('A Heal for Your Word: You gave your own account.')
  expect(simulation.state.scenes.played).toContain(accusedScene)
  // Aaron comes along to where Aaron last saw Nia.
  interns.aaron.facing = Math.PI / 2
  throughScenes(simulation, 0.1)
  expect(interns.aaron.errand).toEqual(interns.nia.position)
  put(simulation, 'marisol', { x: 9.5, z: 10 })
  throughScenes(simulation, 0.1)
  expect(simulation.state.prompt?.text).toBe('Ask Marisol to team up with Aaron')
  press(simulation)
  expect(offer).toMatchObject({ accused: 'partnered', partner: 'marisol' })
  expect(interns.aaron.regards?.marisol).toBe('trusts')
  expect(interns.marisol.regards?.aaron).toBe('trusts')
  expect(simulation.state.scenes.played).toContain(partnerScene)
})

test('Aaron keeps the promise to follow Nia, also when she walks past out of view, and says when it ends', () => {
  const simulation = besideAaron('walk-away')
  const { interns } = simulation.state
  interns.aaron.facing = Math.PI * 1.5
  press(simulation)
  expect(interns.aaron.errand).toEqual(interns.nia.position)
  put(simulation, 'nia', { x: 12, z: 6 })
  throughScenes(simulation, 0.1)
  expect(interns.aaron.errand).toEqual({ x: 12, z: 6 })
  // Out of earshot and view, Aaron only knows where she was.
  put(simulation, 'nia', { x: 25, z: 20 })
  throughScenes(simulation, 0.1)
  expect(interns.aaron.errand).toEqual({ x: 12, z: 6 })
  throughScenes(simulation, accusedRules.followsFor)
  expect(interns.aaron.errand).toBeUndefined()
  expect(texts(simulation)).toContain('Aaron stops following you.')
})

test('nobody warns Aaron about Celeste once she is dead', () => {
  const simulation = besideAaron('walk-away')
  expect(simulation.state.prompt?.text).toBe('Tell Aaron what Celeste says')
  simulation.state.interns.celeste.outcome = 'dead'
  throughScenes(simulation, 0.1)
  expect(simulation.state.prompt?.text).not.toBe('Tell Aaron what Celeste says')
})

test('after a lie there is nothing to tell Aaron', () => {
  const simulation = besideAaron('back-accusation')
  expect(simulation.state.prompt?.text).not.toBe('Tell Aaron what Celeste says')
})

test('each developer start for a rare scene leads to that scene in the real round', () => {
  const near = createSimulation(7, 'before-copier')
  near.step(idleInput)
  expect(near.state.prompt?.action).toBe('diversion')
  throughScenes(near, 0.1, { action: true })
  expect(throughScenes(near, offerRules.learnsAfter + 3)).toContain(handoffScene)
  const slip = createSimulation(7, 'before-slip')
  expect(throughScenes(slip, 4, { quiet: true, move: { x: -0.13, z: 0.99 } })).toContain(coverScene)
})

test('the mission says what a lie was, and the panel says that Nia waits for a witness', () => {
  const lie = throughMission()
  choose(lie, 'back-accusation')
  expect(texts(lie)).toContain('A Heal for Your Word: You said what Celeste wanted, not what you saw.')

  const alone = throughMission()
  alone.state.offer.terms!.witness = undefined
  choose(alone, 'ask-witness')
  expect(describeOffer(alone.state)!.detail).toStartWith('You asked who else saw it.')
  const nobody = 'Celeste: See? Nobody. So, what do you say?'
  throughScenes(alone, offerRules.nobodyCameAfter - 1)
  expect(texts(alone)).not.toContain(nobody)
  throughScenes(alone, 2)
  expect(texts(alone)).toContain(nobody)
})

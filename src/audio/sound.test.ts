import { readdirSync } from 'node:fs'
import { beforeEach, expect, test } from 'bun:test'
import { threeFloors } from '../lockout/pacing.ts'
import { roomIds, roomNames, type RoomId } from '../office/office.ts'
import { combatRules } from '../combat/combat.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput, tickSeconds, type Simulation } from '../simulation/types.ts'
import { readHud } from '../interface/hud.ts'
import { announcements, parts, recordings, recordingsFor } from './announcements.ts'
import type { AudioEngine, PlayOptions } from './engine.ts'
import { CUES, LOOPS, type CueName, type LoopName } from './manifest.ts'
import { loopLevels, type Moment, type Scene } from './mix.ts'
import { Sound } from './sound.ts'

let played: { name: CueName; options?: PlayOptions }[] = []
let stopped: string[] = []
let said: string[] = []
let levels: Partial<Record<LoopName, number>> = {}
let isReady = true
let isRunning = true
let requests = 0
const engine: AudioEngine = {
  unlock: () => void requests++,
  isRunning: () => isRunning,
  isReady: () => isReady,
  play: (name, options) => void played.push({ name, options }),
  say: files => void said.push(...files),
  stop: (name, by) => void stopped.push(`${name} by ${by}`),
  setLoop: (name, level) => void (levels[name] = level),
  setListener: () => {},
  setVolume: () => {},
  setSuspended: () => {},
  stopEffects: () => {},
  dispose: () => {},
}
const names = () => played.map(({ name }) => name)

beforeEach(() => {
  played = []
  stopped = []
  said = []
  levels = {}
  isReady = true
  isRunning = true
  requests = 0
})

function follow(start: Parameters<typeof createSimulation>[1] = 'normal') {
  const simulation = createSimulation(7, start)
  const sound = new Sound(engine)
  sound.connect(simulation)
  const frame = (scene: Scene = 'playing') => sound.update(scene, 0, tickSeconds)
  frame()
  return { simulation, sound, frame }
}

function run({ step }: Simulation, frame: () => void, seconds: number) {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) {
    step(idleInput)
    frame()
  }
}

test('every sound in the manifest has a file, and every file is used', () => {
  const listed = [...Object.values(CUES).flatMap(({ files }) => files), ...Object.values(LOOPS).map(({ file }) => file),
    ...Object.keys(recordings).map(name => `voice-${name}`)]
  const saved = readdirSync('public/audio').map(file => file.replace(/\.mp3$/, ''))
  expect(saved.toSorted()).toEqual(listed.toSorted())
})

test("Nia's steps are centred, and a rival behind a wall is placed and dulled", () => {
  const { simulation } = follow()
  const { state, events } = simulation
  Object.assign(state.interns.nia, { room: 'G1', position: { x: 13, z: 7 } })
  state.interns.celeste.room = 'G2'
  events.emit('step', { intern: 'nia', gait: 'walk', position: { x: 13, z: 7 } })
  events.emit('step', { intern: 'celeste', gait: 'walk', position: { x: 15, z: 6.5 } })
  events.emit('step', { intern: 'aaron', gait: 'walk', position: { x: 13, z: 5 } })
  expect(played[0]).toEqual({ name: 'stepHard', options: { gain: 0.8, by: 'nia' } })
  expect(played[1]).toMatchObject({ name: 'stepCarpet', options: { at: { x: 15, z: 6.5 } } })
  expect(played[1]!.options!.muffle).toBeGreaterThan(0)
  expect(played[2]!.options!.muffle).toBe(0)
})

test('a quiet step is softer than a walk, and a sprint is louder', () => {
  const { simulation } = follow()
  for (const gait of ['quiet', 'walk', 'sprint'] as const)
    simulation.events.emit('step', { intern: 'nia', gait, position: { x: 1, z: 1 } })
  const [quiet, walk, sprint] = played.map(({ options }) => options!.gain!)
  expect(quiet).toBeLessThan(walk!)
  expect(walk).toBeLessThan(sprint!)
})

test('a real lockout warns once, counts down and shuts the doors', () => {
  const { simulation, frame } = follow('before-warning')
  run(simulation, frame, 10)
  expect(names().filter(name => name.startsWith('pa'))).toEqual(['paWarning'])
  expect(levels.tense).toBe(1)
  played = []
  run(simulation, frame, simulation.state.warning!.sealsAt - simulation.state.now + 0.5)
  expect(names().filter(name => name === 'tick')).toHaveLength(7)
  expect(names().filter(name => name === 'tickFinal')).toHaveLength(3)
  expect(names()).toContain('doorSeal')
  expect(levels.gas).toBeGreaterThan(0)
})

test('the PA speaks every line that a real round can show', () => {
  const unspoken = new Set<string>()
  const kinds = new Set<string>()
  const everyKind = ['accepted', 'closed', 'final', 'pocket', 'warning']
  // Somebody gets out through a hidden exit in some rounds only, so it plays on until one of them has it.
  for (let seed = 1; seed <= 20 && kinds.size < everyKind.length; seed++) {
    const { state, step } = createSimulation(seed, seed % 2 ? 'normal' : 'before-warning')
    let seen = 0
    for (let tick = 0; tick < 60 * 400 && state.phase === 'playing'; tick++) {
      // Nobody falls, so the round reaches every kind of line.
      for (const intern of Object.values(state.interns)) Object.assign(intern, { health: 100, knockedOutUntil: undefined })
      step({ ...idleInput, sceneFinished: true })
      for (const { id, kind, text } of state.notices) {
        if (id <= seen) continue
        seen = id
        if (kind !== 'pa') continue
        const [first] = recordingsFor(text) ?? []
        if (first) kinds.add(first.replace(/-.*/, ''))
        else unspoken.add(text)
      }
    }
  }
  expect([...unspoken]).toEqual([])
  expect([...kinds].toSorted()).toEqual(everyKind)
}, 60_000)

const plain = (text: string) => text.replaceAll(/[,.:!]/g, '')
const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' })

test('the PA has the parts for any rooms that a full office can close together', () => {
  const wordsOf = Object.fromEntries(Object.entries(parts).map(([words, name]) => [name, words]))
  const read = (text: string) => plain((recordingsFor(text) ?? []).map(name => wordsOf[name]).join(' '))
  const texts = roomIds.flatMap((first, at) => {
    const pairs = roomIds.slice(at + 1).map(second => [first, second])
    const trios = roomIds.slice(at + 1).flatMap((second, gap) => roomIds.slice(at + gap + 2).map(third => [first, second, third]))
    return [...pairs, ...trios].flatMap(rooms => {
      const closing = listed.format(rooms.map(room => roomNames[room as RoomId]))
      const warnings = threeFloors.contractions.map(({ lead }) =>
        `Great work, team! ${closing} will close in ${lead} seconds. Please move along.`)
      return warnings.concat(`Final call! ${closing} will close in 10 seconds.`, `Now closed: ${closing}. Thank you for being a team player.`)
    })
  })
  for (const room of roomIds)
    texts.push(`Too many interns are still here. In ${threeFloors.pocket.waitSeconds} seconds, the safe area in ${roomNames[room]} will shrink. Please follow the clean air.`)
  expect(texts.filter(text => read(text) !== plain(text))).toEqual([])
  expect(recordingsFor('Final call! The roof will close in 10 seconds.')).toBeUndefined()
})

test('a lockout of the full office is read aloud from start to end', () => {
  const world = createSimulation(1, 'whole-office')
  const heard: string[] = []
  const step = (time: number) => {
    world.state.now = time - 0.001
    // The clock moves at the end of a tick, so the lockout sees the time on the second.
    for (let tick = 0; tick < 2; tick++) world.step({ ...idleInput, sceneFinished: true })
    heard.push(...world.state.notices.filter(({ kind }) => kind === 'pa').map(({ text }) => text))
  }
  step(threeFloors.contractions[0].at)
  const { sealsAt } = world.state.warning!
  step(sealsAt - 10)
  step(sealsAt)
  const lines = [...new Set(heard)]
  expect(lines.map(text => text.slice(0, 10))).toEqual(['Great work', 'Final call', 'Now closed'])
  expect(lines.filter(text => !recordingsFor(text))).toEqual([])
})

test('the voice follows the chime, with the words on the screen', () => {
  const { simulation, frame } = follow()
  frame('opening')
  frame('opening')
  expect(said).toEqual(['voice-opening'])
  frame('playing')
  const [text, name] = Object.entries(announcements)[0]!
  simulation.state.notices.push({ id: (simulation.state.notices.at(-1)?.id ?? 0) + 1, at: 0, kind: 'pa', text })
  frame()
  frame()
  expect(said).toEqual(['voice-opening', `voice-${name}`])
})

test('a PA line without a sound of its own gets the chime', () => {
  const { simulation, frame } = follow()
  const last = simulation.state.notices.at(-1)?.id ?? 0
  simulation.state.notices.push({ id: last + 1, at: 0, kind: 'pa', text: 'Hello.' })
  frame()
  frame()
  expect(names()).toEqual(['paChime'])
})

test('a hidden exit is heard when its clue is given, and other notices stay silent', () => {
  const { simulation, frame } = follow()
  const { state } = simulation
  state.exits = [
    { room: 'G3', position: { x: 0.8, z: 22.8 }, state: 'live' },
    { room: 'G4', position: { x: 14.8, z: 23.2 }, state: 'live' },
  ]
  for (const [room, position] of [...state.exits.map(exit => [exit.room, exit.position] as const), ['G1', { x: 7, z: 7 }] as const]) {
    Object.assign(state.interns.nia, { room, position: { ...position } })
    state.notices.push({ id: (state.notices.at(-1)?.id ?? 0) + 1, at: 0, kind: 'sound', text: 'A clue.', position })
    frame()
    frame()
  }
  expect(names()).toEqual(['exitDraught', 'exitRattle'])
})

test('a rival is only heard as far as the rules let Nia hear', () => {
  const { simulation } = follow()
  const { state, events } = simulation
  Object.assign(state.interns.nia, { room: 'G1', position: { x: 1, z: 1 } })
  Object.assign(state.interns.celeste, { room: 'G4', position: { x: 25, z: 23 } })
  events.emit('step', { intern: 'celeste', gait: 'sprint', position: { x: 25, z: 23 } })
  events.emit('swing', { intern: 'celeste', heavy: true })
  events.emit('outcome', { intern: 'celeste', outcome: 'escaped' })
  expect(names()).toEqual(['paSlot'])
  Object.assign(state.interns.celeste, { room: 'G1', position: { x: 3, z: 1 } })
  events.emit('step', { intern: 'celeste', gait: 'walk', position: { x: 3, z: 1 } })
  events.emit('step', { intern: 'celeste', gait: 'walk', position: { x: 6.5, z: 1 } })
  const [near, far] = played.slice(1).map(({ options }) => options!.gain!)
  expect(far).toBeLessThan(near!)
})

test('the music only knows what Nia knows', () => {
  const { simulation, frame } = follow()
  const { state } = simulation
  const { nia, celeste, aaron, marisol } = state.interns
  Object.assign(nia, { room: 'G1', position: { x: 4, z: 8 }, facing: 0 })
  for (const rival of [celeste, aaron, marisol])
    Object.assign(rival, { room: 'G4', position: { x: 25, z: 23 }, facing: 0, gait: 'walk' })

  // Searching two rooms away, then beside her.
  celeste.mood = 'searching'
  frame()
  expect(levels.tense ?? 0).toBe(0)
  Object.assign(celeste, { room: 'G1', position: { x: 4, z: 11 } })
  frame()
  expect(levels.tense).toBe(1)

  // Sure of somebody else, with her back to Nia, and then facing Nia.
  Object.assign(celeste, { mood: 'confirmed', facing: 0 })
  frame()
  expect(levels.danger ?? 0).toBe(0)
  expect(readHud(state).watcher).toBeUndefined()
  celeste.facing = Math.PI
  frame()
  frame()
  expect(levels.danger).toBe(1)
  expect(readHud(state).watcher).toBeDefined()
  expect(names().filter(name => name === 'spotted')).toHaveLength(1)
})

test('the shrinking safe area sounds like gas outside it and hisses at its centre', () => {
  const { simulation, frame } = follow()
  const { state } = simulation
  const { nia, celeste, aaron, marisol } = state.interns
  Object.assign(nia, { room: 'G1', position: { x: 7, z: 8 } })
  for (const rival of [celeste, aaron, marisol]) rival.outcome = 'dead'
  state.open = ['G1']
  state.pocket = { room: 'G1', centre: { x: 7, z: 9 }, radius: 3, startRadius: 9, shrinksAt: 0, endsAt: 60 }
  state.notices.push({ id: 99, at: 0, kind: 'sound', text: 'Clean air.', position: { ...state.pocket.centre } })
  frame()
  expect(levels.gas).toBeLessThan(1)
  expect(names()).toEqual(['vent'])
  state.pocket.radius = 0.5
  for (let tick = 0; tick < 110; tick++) frame()
  expect(levels.gas).toBe(1)
  expect(names()).toContain('cough')
})

test('sound is asked for again until the browser allows it', () => {
  const { sound, frame } = follow()
  isRunning = isReady = false
  sound.start(1)
  expect(requests).toBe(1)
  for (let tick = 0; tick < 130; tick++) frame()
  expect(requests).toBeGreaterThanOrEqual(3)
  isRunning = true
  const before = requests
  for (let tick = 0; tick < 130; tick++) frame()
  expect(requests).toBe(before)
})

test('letting go of a heal cuts its sound', () => {
  const { simulation } = follow()
  simulation.events.emit('heal', { intern: 'nia', stage: 'started' })
  simulation.events.emit('heal', { intern: 'nia', stage: 'stopped' })
  expect(names()).toEqual(['healUse'])
  expect(stopped).toEqual(['healUse by nia'])
})

test('a gunshot carries as far as the caption says, and a reload stops when it is broken off', () => {
  const { simulation } = follow()
  const { state, events } = simulation
  Object.assign(state.interns.nia, { room: 'G1', position: { x: 2, z: 7 } })
  Object.assign(state.interns.aaron, { room: 'G1', position: { x: 13, z: 7 } })
  const at = { x: 13, z: 7 }
  events.emit('empty', { intern: 'aaron' })
  expect(played).toEqual([])
  events.emit('shot', { intern: 'aaron', from: at, to: at })
  events.emit('reload', { intern: 'nia', stage: 'started' })
  expect(names()).toEqual(['gunshot', 'gunReload'])
  expect(CUES.gunshot.heardWithin).toBe(combatRules.pistol.heardWithin)
  events.emit('reload', { intern: 'nia', stage: 'finished' })
  expect(stopped).toEqual([])
  events.emit('reload', { intern: 'nia', stage: 'stopped' })
  expect(stopped).toEqual(['gunReload by nia'])
})

test('a hit sounds like the weapon that made it', () => {
  const { simulation } = follow()
  for (const inHand of [undefined, 'stapler', 'umbrella'] as const) {
    Object.assign(simulation.state.interns.aaron, { inHand, carrying: inHand ? [inHand] : [] })
    simulation.events.emit('hit', { intern: 'nia', by: 'aaron', damage: 10 })
  }
  expect(names()).toEqual(['hitLight', 'hitStapler', 'hitUmbrella'])
})

test('scenes play their stingers once', () => {
  const { simulation, frame } = follow()
  for (const scene of ['memory', 'memory', 'playing', 'playing'] as const) frame(scene)
  expect(names()).toEqual(['memoryIn', 'memoryOut'])
  simulation.state.phase = 'lost'
  frame('result')
  frame('result')
  expect(names().filter(name => name === 'defeat')).toHaveLength(1)
})

test('the opening chime waits until the sounds have loaded', () => {
  const sound = new Sound(engine)
  sound.connect(createSimulation(7, 'normal'))
  isReady = false
  sound.update('opening', 0, 0.016)
  expect(played).toEqual([])
  isReady = true
  sound.update('opening', 0, 0.016)
  expect(names()).toEqual(['paChime'])
})

test('an old round goes quiet after a restart', () => {
  const { simulation, sound } = follow()
  sound.connect(createSimulation(8, 'normal'))
  simulation.events.emit('evade', { intern: 'nia' })
  expect(played).toEqual([])
})

test('the music builds as danger rises, and each scene has its own', () => {
  const calm: Moment = { scene: 'playing', room: 'G1', isHunted: false, isUneasy: false, gas: 0 }
  expect(loopLevels(calm)).toMatchObject({ calm: 1, lobby: 1, tense: 0, danger: 0 })
  expect(loopLevels({ ...calm, isUneasy: true })).toMatchObject({ tense: 1, danger: 0 })
  expect(loopLevels({ ...calm, isHunted: true })).toMatchObject({ tense: 1, danger: 1 })
  expect(loopLevels({ ...calm, scene: 'memory', isHunted: true })).toMatchObject({ memory: 1, meeting: 1, danger: 0, lobby: 0 })
  expect(loopLevels({ ...calm, scene: 'ending' })).toMatchObject({ hr: 1, calm: 0 })
})

import { readdirSync } from 'node:fs'
import { beforeEach, expect, test } from 'bun:test'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput, tickSeconds, type Simulation } from '../simulation/types.ts'
import type { AudioEngine, PlayOptions } from './engine.ts'
import { CUES, LOOPS, type CueName, type LoopName } from './manifest.ts'
import { loopLevels, type Moment, type Scene } from './mix.ts'
import { Sound } from './sound.ts'

let played: { name: CueName; options?: PlayOptions }[] = []
let stopped: string[] = []
let levels: Partial<Record<LoopName, number>> = {}
let isReady = true
const engine: AudioEngine = {
  unlock: () => Promise.resolve(),
  isReady: () => isReady,
  play: (name, options) => void played.push({ name, options }),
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
  levels = {}
  isReady = true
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
  const listed = [...Object.values(CUES).flatMap(({ files }) => files), ...Object.values(LOOPS).map(({ file }) => file)]
  const saved = readdirSync('public/audio').map(file => file.replace(/\.mp3$/, ''))
  expect(saved.toSorted()).toEqual(listed.toSorted())
})

test("Nia's steps are centred, and a rival behind a wall is placed and dulled", () => {
  const { simulation } = follow()
  const { state, events } = simulation
  state.interns.nia.position = { x: 7, z: 9 }
  state.interns.celeste.room = 'G2'
  events.emit('step', { intern: 'nia', gait: 'walk', position: { x: 7, z: 9 } })
  events.emit('step', { intern: 'celeste', gait: 'walk', position: { x: 20, z: 10 } })
  events.emit('step', { intern: 'aaron', gait: 'walk', position: { x: 7, z: 11 } })
  expect(played[0]).toEqual({ name: 'stepHard', options: { gain: 0.8, by: 'nia' } })
  expect(played[1]).toMatchObject({ name: 'stepCarpet', options: { at: { x: 20, z: 10 } } })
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
  while (!simulation.state.warning) run(simulation, frame, 1)
  expect(names().filter(name => name.startsWith('pa'))).toEqual(['paWarning'])
  expect(levels.tense).toBe(1)
  played = []
  run(simulation, frame, simulation.state.warning!.sealsAt - simulation.state.now + 0.5)
  expect(names().filter(name => name === 'tick')).toHaveLength(7)
  expect(names().filter(name => name === 'tickFinal')).toHaveLength(3)
  expect(names()).toContain('doorSeal')
  expect(levels.gas).toBeGreaterThan(0)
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
  const last = state.notices.at(-1)?.id ?? 0
  for (const [index, position] of [...state.exits.map(exit => exit.position), { x: 7, z: 7 }].entries())
    state.notices.push({ id: last + index + 1, at: 0, kind: 'sound', text: 'A clue.', position })
  frame()
  frame()
  expect(names()).toEqual(['exitDraught', 'exitRattle'])
})

test('letting go of a heal cuts its sound', () => {
  const { simulation } = follow()
  simulation.events.emit('heal', { intern: 'nia', stage: 'started' })
  simulation.events.emit('heal', { intern: 'nia', stage: 'stopped' })
  expect(names()).toEqual(['healUse'])
  expect(stopped).toEqual(['healUse by nia'])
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
  expect(loopLevels({ ...calm, scene: 'memory', isHunted: true })).toMatchObject({ memory: 1, danger: 0, lobby: 0 })
  expect(loopLevels({ ...calm, scene: 'ending' })).toMatchObject({ hr: 1, calm: 0 })
})

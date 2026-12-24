import { expect, test } from 'bun:test'
import { createAudioEngine } from './engine.ts'
import { LOOPS } from './manifest.ts'

type Started = { buffer: string; when: number; offset: number; loop: boolean }

const param = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} })
const node = () => ({
  gain: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
  frequency: param(), positionX: param(), positionZ: param(), refDistance: 0,
  connect: (next: unknown) => next, disconnect() {},
})

/** Just enough of Web Audio to see what starts. It stays silent until `press` runs, as a browser does. */
function fakeAudio() {
  const started: Started[] = []
  const stopped: string[] = []
  const context = {
    state: 'suspended', currentTime: 0, destination: node(),
    createGain: node, createDynamicsCompressor: node, createPanner: node, createBiquadFilter: node,
    createBufferSource: () => {
      const source = {
        ...node(), playbackRate: param(), buffer: { name: '' }, loop: false, addEventListener() {},
        start: (when = 0, offset = 0) => started.push({ buffer: source.buffer.name, when, offset, loop: source.loop }),
        stop: () => stopped.push(source.buffer.name),
      }
      return source
    },
    decodeAudioData: (bytes: ArrayBuffer) => Promise.resolve({ name: new TextDecoder().decode(bytes), duration: 1 }),
    resumes: 0,
    // Without a press the promise never settles.
    resume: () => (context.resumes++, context.state === 'running' ? Promise.resolve() : new Promise<void>(() => {})),
    close: () => Promise.resolve(),
  }
  return { started, stopped, context, press: () => (context.state = 'running') }
}

const nameIn = (url: string) => url.replace('audio/', '').replace('.mp3', '')
const settle = (milliseconds = 5) => new Promise(resolve => setTimeout(resolve, milliseconds))

function open(fetchFile = (url: string) => Promise.resolve(new TextEncoder().encode(nameIn(url)).buffer as ArrayBuffer)) {
  const audio = fakeAudio()
  const engine = createAudioEngine({
    baseUrl: 'audio/', createContext: () => audio.context as unknown as AudioContext, fetchFile, random: () => 0, patience: 10,
  })
  return { ...audio, engine }
}

test('sounds load before the first press, and play as soon as it comes', async () => {
  const { engine, context, started, press } = open()
  engine.unlock()
  await settle()
  expect(engine.isReady()).toBe(false)
  engine.unlock()
  expect(context.resumes).toBe(2)
  press()
  expect(engine.isReady()).toBe(true)
  engine.play('paChime')
  expect(started.at(-1)).toMatchObject({ buffer: 'pa-chime', loop: false })
})

test('one stalled file holds nothing else back', async () => {
  const { engine, started, press } = open(url =>
    /step-hard-1|music-calm/.test(url)
      ? new Promise(() => {})
      : Promise.resolve(new TextEncoder().encode(nameIn(url)).buffer as ArrayBuffer))
  engine.unlock()
  press()
  await settle(40)
  expect(engine.isReady()).toBe(true)
  const loops = started.filter(({ loop }) => loop).map(({ buffer }) => buffer)
  expect(loops).toHaveLength(Object.keys(LOOPS).length - 1)
  expect(loops).toContain('gas')
})

test('a music layer that arrives late joins on the beat', async () => {
  let deliver: (() => void) | undefined
  const { engine, context, started, press } = open(url => {
    const bytes = new TextEncoder().encode(nameIn(url)).buffer as ArrayBuffer
    return url.includes('music-danger') ? new Promise(resolve => (deliver = () => resolve(bytes))) : Promise.resolve(bytes)
  })
  engine.unlock()
  press()
  await settle()
  context.currentTime = 40
  deliver!()
  await settle()
  const [calm, danger] = ['music-calm', 'music-danger'].map(name => started.find(({ buffer }) => buffer === name)!)
  const { seconds } = LOOPS.danger
  expect((danger!.when - calm!.when) % seconds).toBeCloseTo(danger!.offset - calm!.offset)
})

test('a line waits for its recording, and a newer line replaces it', async () => {
  const waiting = new Map<string, () => void>()
  const { engine, context, started, stopped, press } = open(url => {
    const bytes = new TextEncoder().encode(nameIn(url)).buffer as ArrayBuffer
    return url.includes('voice-') ? new Promise(resolve => waiting.set(nameIn(url), () => resolve(bytes))) : Promise.resolve(bytes)
  })
  const spoken = () => started.map(({ buffer }) => buffer).filter(name => name.startsWith('voice-'))
  engine.unlock()
  press()
  await settle()
  engine.say(['voice-a'], 1)
  engine.say(['voice-b'], 1)
  for (const deliver of waiting.values()) deliver()
  await settle()
  expect(spoken()).toEqual(['voice-b'])
  expect(started.at(-1)!.when).toBe(1)
  engine.say(['voice-a'], 0)
  await settle()
  expect(stopped).toEqual(['voice-b'])
  // One that arrives long after its moment stays unsaid.
  engine.say(['voice-late'], 0)
  context.currentTime = 20
  waiting.get('voice-late')!()
  await settle()
  expect(spoken()).toEqual(['voice-b', 'voice-a'])
})

test('a line in parts plays them back to back, and only when all of them are there', async () => {
  const { engine, started, stopped, press } = open(url =>
    url.includes('voice-missing')
      ? Promise.reject(new Error('missing'))
      : Promise.resolve(new TextEncoder().encode(nameIn(url)).buffer as ArrayBuffer))
  engine.unlock()
  press()
  await settle()
  engine.say(['voice-a', 'voice-missing'], 0)
  await settle()
  engine.say(['voice-a', 'voice-b', 'voice-c'], 1)
  await settle()
  const spoken = started.filter(({ buffer }) => buffer.startsWith('voice-'))
  expect(spoken.map(({ buffer, when }) => [buffer, when])).toEqual([['voice-a', 1], ['voice-b', 2], ['voice-c', 3]])
  engine.stopEffects()
  expect(stopped).toEqual(['voice-a', 'voice-b', 'voice-c'])
})

test('stopping one heal leaves the other playing', async () => {
  const { engine, stopped, press } = open()
  engine.unlock()
  press()
  await settle()
  engine.play('healUse', { by: 'nia' })
  engine.play('healUse', { by: 'aaron' })
  engine.stop('healUse', 'aaron')
  expect(stopped).toHaveLength(1)
})

test('a hidden page stays silent when something asks for sound', () => {
  const { engine, context } = open()
  Object.assign(context, { suspend: () => Promise.resolve() })
  engine.unlock()
  engine.setSuspended(true)
  engine.unlock()
  expect(context.resumes).toBe(1)
})

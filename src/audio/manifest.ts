/** What each sound is, how loud it sits, and how far it carries. Swap a file in public/audio to replace one. */
export type Bus = 'effects' | 'ambience' | 'music' | 'voice'

export interface Cue {
  /** File stems. One is picked at random, never the same twice running. */
  readonly files: readonly string[]
  readonly gain: number
  readonly bus: Bus
  /** Metres from the player at which a positioned sound starts to fade. Larger carries further. */
  readonly reach: number
  /** Metres, by way of the doors, at which a rival's copy has faded to nothing. The rules use the same distances. */
  readonly heardWithin: number
  /** Random pitch spread, as a fraction either side of normal. */
  readonly vary: number
  /** Copies allowed at once before the oldest is cut. */
  readonly voices: number
}

const numbered = (stem: string, count: number): string[] => Array.from({ length: count }, (_, i) => `${stem}-${i + 1}`)

const cue = (files: string | readonly string[], gain: number, options: Partial<Cue> = {}): Cue => ({
  files: typeof files === 'string' ? [files] : files,
  gain,
  bus: 'effects',
  reach: 3,
  heardWithin: 6,
  vary: 0.04,
  voices: 4,
  ...options,
})

const fixed = { vary: 0, voices: 1 } as const
const announcement = { ...fixed, bus: 'voice' } as const

export const CUES = {
  stepHard: cue(numbered('step-hard', 5), 0.42, { reach: 2.5, vary: 0.07, voices: 12 }),
  stepCarpet: cue(numbered('step-carpet', 5), 0.3, { reach: 2, vary: 0.07, voices: 12 }),
  breath: cue(numbered('breath', 3), 0.22, { heardWithin: 4, reach: 2, voices: 3 }),
  swingLight: cue('swing-light', 0.3, { heardWithin: 5 }),
  swingHeavy: cue('swing-heavy', 0.42, { heardWithin: 5 }),
  hitLight: cue(numbered('hit-light', 3), 0.7, { heardWithin: 9 }),
  hitHeavy: cue(numbered('hit-heavy', 2), 0.8, { heardWithin: 9, reach: 4 }),
  hitStapler: cue('hit-stapler', 0.75, { heardWithin: 9 }),
  hitUmbrella: cue('hit-umbrella', 0.75, { heardWithin: 9 }),
  gunshot: cue(numbered('gunshot', 2), 1, { heardWithin: 40, reach: 12, voices: 3 }),
  gunEmpty: cue('gun-empty', 0.45, { heardWithin: 5, reach: 2 }),
  gunReload: cue('gun-reload', 0.45, { heardWithin: 5, reach: 2, vary: 0 }),
  evade: cue('evade', 0.32, { heardWithin: 5 }),
  bodyFall: cue('body-fall', 0.65, { heardWithin: 7 }),
  finishQuiet: cue('finish-quiet', 0.35, { heardWithin: 2.5, reach: 2 }),
  finishLoud: cue('finish-loud', 0.8, { heardWithin: 16, reach: 6 }),
  doorSeal: cue('door-seal', 0.85, { reach: 8 }),
  doorSlide: cue('door-slide', 0.45, { heardWithin: 7, reach: 3, voices: 3 }),
  copier: cue('copier', 0.6, { heardWithin: 18, reach: 5, voices: 2 }),
  radio: cue('radio', 0.5, { heardWithin: 14, reach: 5, vary: 0, voices: 2 }),
  pickup: cue('pickup', 0.4, { heardWithin: 4 }),
  healUse: cue('heal-use', 0.4, { heardWithin: 4, reach: 2 }),
  healDone: cue('heal-done', 0.35, { heardWithin: 4, reach: 2 }),
  cough: cue('cough', 0.4, { heardWithin: 8, voices: 3 }),
  exitRattle: cue('exit-rattle', 0.4, { heardWithin: 6, reach: 2 }),
  exitDraught: cue('exit-draught', 0.4, { heardWithin: 5, reach: 2 }),
  vent: cue('vent', 0.4, { reach: 4, heardWithin: 30, voices: 1 }),
  exitOpen: cue('exit-open', 0.65, { heardWithin: 8, reach: 4 }),
  paChime: cue('pa-chime', 0.42, announcement),
  paWarning: cue('pa-warning', 0.5, announcement),
  paSlot: cue('pa-slot', 0.45, announcement),
  paRelease: cue('pa-release', 0.45, announcement),
  tick: cue('tick', 0.22, fixed),
  tickFinal: cue('tick-final', 0.4, fixed),
  spotted: cue('spotted', 0.5, fixed),
  memoryIn: cue('memory-in', 0.55, fixed),
  memoryOut: cue('memory-out', 0.55, fixed),
  defeat: cue('defeat', 0.7, fixed),
} as const satisfies Record<string, Cue>

export type CueName = keyof typeof CUES

export interface Loop {
  readonly file: string
  readonly gain: number
  /** Length of the repeating part. The file runs half a second longer. */
  readonly seconds: number
  readonly bus: Bus
}

const room = (file: string): Loop => ({ file, gain: 0.16, seconds: 14, bus: 'ambience' })
const track = (file: string, gain: number, seconds: number): Loop => ({ file, gain, seconds, bus: 'music' })

export const LOOPS = {
  lobby: room('room-lobby'),
  meeting: room('room-meeting'),
  admin: room('room-admin'),
  mail: room('room-mail'),
  gas: { file: 'gas', gain: 0.3, seconds: 6, bus: 'effects' },
  calm: track('music-calm', 0.2, 32),
  tense: track('music-tense', 0.26, 32),
  danger: track('music-danger', 0.34, 32),
  memory: track('music-memory', 0.36, 24),
  hr: track('music-hr', 0.26, 16),
} as const satisfies Record<string, Loop>

export type LoopName = keyof typeof LOOPS

import {
  drive,
  fadeEdges,
  filter,
  hit,
  mix,
  modes,
  noise,
  render,
  reverb,
  rng,
  shape,
  silence,
  swell,
  type Rng,
  type Signal,
} from './dsp.ts'

const TAU = 2 * Math.PI
type Partial = readonly [number, number, number]

/** Dry signal plus its room, lengthened so the tail can ring out. */
function inRoom(dry: Signal, wet: number, size = 0.45, tail = 0.5, damp = 0.45): Signal {
  const out = silence(dry.length / 44_100 + tail)
  mix(out, dry)
  return mix(out, reverb(out, size, damp), 0, wet)
}

const burst = (random: Rng, seconds: number, attack: number, decay: number): Signal =>
  shape(noise(seconds, random), hit(attack, decay))

const thump = (seconds: number, from: number, to: number, decay: number): Signal => {
  let phase = 0
  const envelope = hit(0.002, decay)
  return render(seconds, t => {
    phase += (TAU * (to + (from - to) * Math.exp(-t * 28))) / 44_100
    return Math.sin(phase) * envelope(t)
  })
}

/** Heel strike, then the softer sole a moment later. */
function footstep(seed: number, surface: 'hard' | 'carpet'): Signal {
  const random = rng(seed)
  const vary = (base: number, by: number) => base * (1 + (random() - 0.5) * by)
  const hard = surface === 'hard'
  const out = silence(0.3)
  mix(out, thump(0.2, vary(150, 0.3), vary(68, 0.3), 0.12), 0, hard ? 0.55 : 0.6)
  const heel = burst(random, 0.12, 0.001, hard ? 0.045 : 0.07)
  mix(out, filter(heel, 'bandpass', vary(hard ? 1900 : 420, 0.35), 0.8), 0, hard ? 0.95 : 0.8)
  if (hard)
    mix(
      out,
      modes(0.08, [
        [vary(980, 0.2), 0.14, 0.05],
        [vary(2350, 0.2), 0.07, 0.03],
      ]),
    )
  const sole = filter(burst(random, 0.16, 0.012, 0.1), 'bandpass', vary(hard ? 2900 : 700, 0.3), 0.6)
  mix(out, sole, vary(0.075, 0.25), hard ? 0.3 : 0.4)
  return hard ? inRoom(out, 0.35, 0.5, 0.45) : out
}

function breath(seed: number): Signal {
  const random = rng(seed)
  const air = noise(1.1, random)
  const inhale = filter(shape(air, swell(0.18, 0.12, 0.42)), 'bandpass', t => 1500 + t * 1500, 1.1)
  const exhale = filter(
    shape(air, t => swell(0.06, 0.4, 0.58)(t - 0.46)),
    'bandpass',
    t => 1500 - t * 750,
    1,
  )
  const out = mix(silence(1.1), inhale, 0, 0.55)
  mix(out, exhale)
  const voice = render(1.1, t => {
    const hz = 150 + random() * 6 - t * 28
    return (((t * hz) % 1) - 0.5) * swell(0.05, 0.3, 0.42)(t - 0.47)
  })
  return mix(out, filter(voice, 'lowpass', 520), 0, 0.16)
}

function whoosh(seed: number, seconds: number, low: number, high: number): Signal {
  const envelope = (t: number) => Math.sin(Math.PI * Math.min(1, t / seconds)) ** 2.4
  return filter(shape(noise(seconds, rng(seed)), envelope), 'bandpass', t => low + (high - low) * envelope(t), 1.3)
}

function impact(seed: number, heavy: boolean): Signal {
  const random = rng(seed)
  const out = silence(0.45)
  mix(out, thump(0.4, heavy ? 190 : 230, heavy ? 48 : 85, heavy ? 0.3 : 0.16))
  mix(out, filter(burst(random, 0.2, 0.001, heavy ? 0.12 : 0.07), 'lowpass', heavy ? 1500 : 2400), 0, 0.9)
  mix(out, filter(burst(random, 0.05, 0.0005, 0.02), 'highpass', 1800), 0, 0.35)
  return inRoom(drive(out, heavy ? 2.4 : 1.5), 0.25, 0.4, 0.35)
}

function latch(random: Rng, pitch = 1): Signal {
  const metal: Partial[] = [
    [1240, 0.5, 0.05],
    [2130, 0.35, 0.04],
    [3480, 0.25, 0.03],
    [610, 0.4, 0.06],
  ]
  const out = modes(
    0.12,
    metal.map(([hz, gain, decay]) => [hz * pitch, gain, decay] as const),
  )
  return mix(out, filter(burst(random, 0.05, 0.0005, 0.02), 'highpass', 1500), 0, 0.7)
}

/** A crack and a deep push, then the whole office ringing. */
function gunshot(seed: number): Signal {
  const random = rng(seed)
  const out = silence(0.6)
  mix(out, filter(burst(random, 0.08, 0.0002, 0.018), 'highpass', 900), 0, 1.2)
  mix(out, filter(burst(random, 0.4, 0.0005, 0.13), 'lowpass', t => 700 + 5200 * Math.exp(-t * 22)), 0, 1.5)
  mix(out, thump(0.4, 210, 44, 0.24), 0, 1.3)
  return inRoom(drive(out, 3), 0.6, 0.8, 1.3, 0.3)
}

/** Motorised shutter, then a mass of metal landing in concrete. */
function seal(): Signal {
  const random = rng(51)
  const out = silence(1.8)
  let phase = 0
  const motor = render(0.75, t => {
    phase += (62 + 40 * Math.min(1, t * 2)) / 44_100
    return ((phase % 1) - 0.5 + 0.4 * ((phase * 3.02) % 1) - 0.2) * swell(0.08, 0.05, 0.75)(t)
  })
  mix(out, filter(motor, 'lowpass', 900), 0, 0.5)
  mix(out, thump(0.9, 120, 34, 0.7), 0.74, 1.3)
  mix(out, filter(burst(random, 0.4, 0.001, 0.2), 'lowpass', 1100), 0.74, 1)
  mix(
    out,
    modes(1, [
      [196, 0.35, 0.8],
      [311, 0.25, 0.6],
      [523, 0.16, 0.45],
      [871, 0.1, 0.3],
    ]),
    0.74,
  )
  mix(out, latch(random, 0.6), 0.98, 0.7)
  return inRoom(drive(out, 1.5), 0.7, 0.85, 1.4, 0.35)
}

/** Warm-up whirr, three passes of the scan carriage and paper feed, then a rattle down. */
function copier(): Signal {
  const random = rng(61)
  const seconds = 4.2
  const out = silence(seconds)
  const whole = swell(0.35, 0.6, seconds)
  const hum = render(seconds, t => {
    const whirr = Math.sin(TAU * (118 * t + 0.25 * Math.sin(TAU * 1.1 * t)))
    return (whirr * 0.5 + Math.sin(TAU * 236 * t) * 0.25 + Math.sin(TAU * 710 * t) * 0.07) * whole(t)
  })
  mix(out, hum, 0, 0.45)
  mix(out, filter(shape(noise(seconds, random), whole), 'bandpass', 1500, 0.6), 0, 0.16)
  for (let pass = 0; pass < 3; pass += 1) {
    const at = 0.6 + pass * 1.05
    const sweep = render(0.55, t => Math.sin(TAU * (420 * t + 330 * t * t)) * swell(0.08, 0.1, 0.55)(t))
    mix(out, sweep, at, 0.13)
    mix(out, filter(shape(noise(0.3, random), swell(0.05, 0.12, 0.3)), 'highpass', 2300), at + 0.55, 0.42)
    mix(out, latch(random, 0.7), at + 0.52, 0.32)
    mix(out, thump(0.12, 170, 95, 0.09), at + 0.84, 0.5)
  }
  return inRoom(out, 0.25, 0.4, 0.4)
}

/** A cheap little radio: hiss, a tuning whistle and a tinny hold tune. It lasts as long as the rules let it play. */
function radio(): Signal {
  const random = rng(83)
  const seconds = 7.6
  const out = silence(seconds)
  mix(out, filter(shape(noise(seconds, random), swell(0.05, 0.3, seconds)), 'bandpass', 2600, 0.5), 0, 0.12)
  mix(out, render(0.7, t => Math.sin(TAU * (1500 * t - 620 * t * t)) * swell(0.05, 0.2, 0.7)(t)), 0, 0.2)
  const tune = [659.26, 587.33, 493.88, 587.33, 659.26, 783.99, 659.26, 493.88, 440, 493.88, 587.33, 493.88]
  for (const [index, hz] of tune.entries())
    mix(out, modes(0.7, [[hz, 1, 0.55], [hz * 2, 0.5, 0.3], [hz * 3, 0.3, 0.2]]), 0.8 + index * 0.55, 0.34)
  // The small speaker loses the bass and rattles a little.
  return inRoom(drive(filter(filter(out, 'highpass', 480), 'lowpass', 3400), 2.2), 0.16, 0.35, 0.3)
}

const TONES = { d4: 293.66, a4: 440, d5: 587.33, fs5: 739.99, a5: 880, f5: 698.46, e5: 659.26, d6: 1174.66 }

/** Vibraphone-like PA note. */
const chimeNote = (hz: number, seconds = 1.5): Signal =>
  modes(
    seconds,
    [
      [hz, 0.7, 1.4],
      [hz * 2, 0.16, 0.8],
      [hz * 3.98, 0.1, 0.35],
      [hz * 0.5, 0.12, 1.1],
    ],
    0.004,
  )

function chime(notes: readonly (readonly [number, number])[], seconds: number): Signal {
  const out = silence(seconds)
  for (const [hz, at] of notes) mix(out, chimeNote(hz), at, 0.6)
  // The narrow band and light grit place it in a ceiling speaker.
  const speaker = drive(filter(filter(out, 'highpass', 380), 'lowpass', 4200), 1.4)
  return inRoom(speaker, 0.65, 0.8, 1, 0.3)
}

function chord(notes: readonly number[], seconds: number, bright: number, seed: number): Signal {
  const random = rng(seed)
  const voices = notes.flatMap(hz => [hz * 0.997, hz * 1.003]).map(hz => [hz, random()] as const)
  const raw = render(seconds, t => voices.reduce((sum, [hz, phase]) => sum + ((t * hz + phase) % 1) - 0.5, 0))
  return filter(raw, 'lowpass', bright)
}

function rustle(seed: number, seconds: number, hz: number): Signal {
  const random = rng(seed)
  let [level, target] = [0, 0]
  const flutter = render(seconds, (_, i) => {
    if (i % 700 === 0) target = random() ** 2
    level += (target - level) * 0.006
    return (random() * 2 - 1) * level
  })
  return filter(shape(flutter, swell(0.03, 0.12, seconds)), 'bandpass', hz, 0.6)
}

const blip = (hz: number, to: number, seconds: number): Signal => {
  let phase = 0
  const envelope = hit(0.003, seconds)
  return render(seconds, t => {
    phase += (hz + ((to - hz) * t) / seconds) / 44_100
    return Math.sin(TAU * phase) * envelope(t)
  })
}

function layered(seconds: number, layers: readonly (readonly [Signal, number, number])[]): Signal {
  const out = silence(seconds)
  for (const [signal, at, gain] of layers) mix(out, signal, at, gain)
  return out
}

const variants = (name: string, count: number, make: (index: number) => Signal) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${name}-${i + 1}`, () => make(i)]))

/** File stem -> renderer. Names match the files the game loads. */
export const effects: Record<string, () => Signal> = {
  ...variants('step-hard', 5, i => footstep(100 + i, 'hard')),
  ...variants('step-carpet', 5, i => footstep(200 + i, 'carpet')),
  ...variants('breath', 3, i => breath(300 + i)),
  ...variants('hit-light', 3, i => impact(400 + i, false)),
  ...variants('hit-heavy', 2, i => impact(420 + i, true)),
  'swing-light': () => whoosh(1, 0.24, 500, 2100),
  'swing-heavy': () => whoosh(2, 0.46, 220, 1250),
  evade: () =>
    layered(0.5, [
      [whoosh(3, 0.32, 300, 1100), 0, 0.8],
      [footstep(210, 'carpet'), 0.19, 0.7],
    ]),
  'body-fall': () => {
    const cloth = rustle(5, 0.5, 900)
    return inRoom(
      layered(0.9, [
        [cloth, 0, 0.5],
        [thump(0.4, 130, 46, 0.25), 0.18, 1],
        [impact(430, false), 0.2, 0.35],
        [thump(0.3, 110, 52, 0.18), 0.42, 0.55],
      ]),
      0.3,
    )
  },
  'finish-quiet': () =>
    layered(1.3, [
      [rustle(6, 1.2, 700), 0, 1],
      [thump(0.3, 90, 50, 0.2), 0.95, 0.35],
    ]),
  'finish-loud': () =>
    layered(0.9, [
      [whoosh(7, 0.2, 400, 1600), 0, 0.4],
      [impact(440, true), 0.16, 1],
      [impact(441, true), 0.42, 0.8],
    ]),
  ...variants('gunshot', 2, i => gunshot(460 + i)),
  'gun-empty': () =>
    layered(0.2, [
      [latch(rng(470), 1.5), 0, 0.8],
      [latch(rng(471), 1.1), 0.05, 0.4],
    ]),
  // The magazine drops out, a new one is pushed home, and the slide runs forward as the reload ends at 1.8 s.
  'gun-reload': () =>
    layered(1.95, [
      [latch(rng(472), 1.2), 0.12, 0.6],
      [whoosh(473, 0.16, 900, 2600), 0.16, 0.25],
      [rustle(474, 0.5, 1900), 0.45, 0.5],
      [latch(rng(475), 0.8), 1.05, 0.9],
      [thump(0.1, 190, 110, 0.06), 1.05, 0.5],
      [whoosh(476, 0.14, 1200, 3200), 1.5, 0.35],
      [latch(rng(477), 0.95), 1.66, 1],
    ]),
  'hit-stapler': () =>
    layered(0.5, [
      [impact(480, false), 0, 0.9],
      [latch(rng(481), 0.8), 0, 0.7],
      [latch(rng(482), 1.3), 0.06, 0.35],
    ]),
  'hit-umbrella': () =>
    layered(0.5, [
      [whoosh(483, 0.1, 900, 2600), 0, 0.4],
      [impact(484, false), 0.02, 0.8],
      [modes(0.2, [[420, 0.6, 0.09], [910, 0.35, 0.05]]), 0.02, 0.8],
      [rustle(485, 0.3, 1300), 0.06, 0.4],
    ]),
  'door-seal': seal,
  // Rollers along a track, then the soft knock of the two leaves.
  'door-slide': () =>
    layered(0.75, [
      [shape(filter(noise(0.5, rng(41)), 'bandpass', t => 500 + t * 900, 1.4), swell(0.16, 0.3, 0.5)), 0, 0.9],
      [shape(filter(noise(0.45, rng(42)), 'highpass', () => 2600, 0.7), swell(0.1, 0.3, 0.45)), 0.02, 0.12],
      [thump(0.22, 130, 70, 0.14), 0.4, 0.6],
    ]),
  copier,
  radio,
  pickup: () =>
    layered(0.35, [
      [rustle(8, 0.25, 1700), 0, 0.8],
      [blip(520, 660, 0.12), 0.06, 0.25],
      [blip(780, 790, 0.16), 0.13, 0.25],
    ]),
  'heal-use': () =>
    layered(2.5, [
      [rustle(10, 0.6, 2600), 0, 0.8],
      [rustle(11, 1.2, 1500), 0.75, 0.7],
      [rustle(12, 0.2, 3800), 2.2, 1],
    ]),
  'heal-done': () =>
    layered(1.1, [
      [breath(310), 0, 0.5],
      [blip(392, 396, 0.5), 0.05, 0.25],
      [blip(587, 590, 0.7), 0.17, 0.25],
    ]),
  'pa-chime': () =>
    chime(
      [
        [TONES.d5, 0],
        [TONES.fs5, 0.28],
        [TONES.a5, 0.56],
      ],
      2.1,
    ),
  // The same friendly chime, coming back down onto the wrong note.
  'pa-warning': () =>
    chime(
      [
        [TONES.a5, 0],
        [TONES.fs5, 0.28],
        [TONES.f5, 0.56],
        [TONES.e5, 0.56],
      ],
      2.2,
    ),
  'pa-slot': () =>
    chime(
      [
        [TONES.a4, 0],
        [TONES.d5, 0.2],
      ],
      1.8,
    ),
  'pa-release': () =>
    chime(
      [
        [TONES.d5, 0],
        [TONES.fs5, 0.22],
        [TONES.a5, 0.44],
        [TONES.d6, 0.72],
      ],
      2.6,
    ),
  tick: () =>
    modes(0.09, [
      [1480, 0.6, 0.05],
      [2960, 0.2, 0.03],
    ]),
  'tick-final': () =>
    layered(0.3, [
      [
        modes(0.28, [
          [988, 0.6, 0.2],
          [1976, 0.3, 0.12],
        ]),
        0,
        1,
      ],
      [thump(0.2, 140, 70, 0.12), 0, 0.7],
    ]),
  cough: () => {
    const random = rng(16)
    const one = (gain: number) =>
      filter(
        shape(noise(0.24, random), t => hit(0.012, 0.17)(t) * gain),
        'bandpass',
        760,
        0.9,
      )
    return layered(0.8, [
      [one(1), 0, 1],
      [one(0.8), 0.27, 1],
      [thump(0.12, 210, 130, 0.08), 0, 0.3],
      [thump(0.12, 200, 120, 0.08), 0.27, 0.25],
    ])
  },
  'exit-rattle': () => {
    const random = rng(17)
    return inRoom(
      layered(
        1,
        [0, 0.09, 0.16, 0.52, 0.59].map((at, i) => [latch(random, 0.75 + i * 0.03), at, 0.5 + random() * 0.5] as const),
      ),
      0.4,
    )
  },
  'exit-draught': () => {
    const air = shape(noise(2.2, rng(25)), swell(0.7, 1, 2.2))
    const whistle = filter(air, 'bandpass', t => 900 + 160 * Math.sin(t * 4), 14)
    return layered(2.2, [
      [filter(air, 'lowpass', 500), 0, 0.5],
      [whistle, 0, 2],
    ])
  },
  vent: () => {
    const air = shape(noise(2.6, rng(26)), swell(0.3, 1.2, 2.6))
    return layered(2.6, [
      [filter(air, 'highpass', 3200), 0, 0.5],
      [filter(air, 'bandpass', 1300, 0.7), 0, 0.7],
    ])
  },
  'exit-open': () =>
    inRoom(
      layered(1.6, [
        [latch(rng(18), 0.6), 0, 0.8],
        [filter(shape(noise(1.5, rng(19)), swell(0.4, 0.9, 1.5)), 'bandpass', t => 300 + t * 500, 0.8), 0.1, 0.8],
      ]),
      0.6,
      0.8,
      1,
    ),
  spotted: () => {
    const string = shape(chord([587.33, 622.25, 880], 1.3, 3400, 20), t => hit(0.01, 1.1)(t))
    return inRoom(
      layered(1.3, [
        [string, 0, 0.3],
        [thump(0.7, 95, 40, 0.6), 0, 0.8],
      ]),
      0.5,
      0.8,
      0.9,
    )
  },
  'memory-in': () =>
    inRoom(
      layered(2.4, [
        [shape(chord([146.83, 220, 293.66, 369.99], 2.4, 1500, 21), swell(2, 0.12, 2.4)), 0, 0.14],
        [
          shape(
            filter(noise(2.4, rng(22)), 'bandpass', t => 300 + t * 1700, 1),
            swell(2.1, 0.1, 2.4),
          ),
          0,
          0.6,
        ],
      ]),
      0.8,
      0.9,
      1.4,
    ),
  'memory-out': () =>
    inRoom(
      layered(1.8, [
        [thump(0.8, 80, 36, 0.7), 0, 0.8],
        [
          shape(
            filter(noise(1.8, rng(23)), 'bandpass', t => 1900 * Math.exp(-t * 2) + 200, 1),
            swell(0.04, 1.6, 1.8),
          ),
          0,
          0.7,
        ],
      ]),
      0.6,
      0.8,
      1,
    ),
  defeat: () =>
    inRoom(
      layered(3, [
        [thump(1.5, 75, 30, 1.3), 0, 1],
        [shape(chord([73.42, 77.78, 110], 3, 620, 24), swell(0.05, 2.6, 3)), 0, 0.25],
      ]),
      0.6,
      0.9,
      1.5,
    ),
}

export const renderEffect = (name: string): Signal => fadeEdges(effects[name]!())

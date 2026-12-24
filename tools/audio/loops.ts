import {
  filter,
  hit,
  mix,
  modes,
  noise,
  onLoop,
  render,
  reverb,
  rng,
  shape,
  silence,
  swell,
  type Signal,
} from './dsp.ts'

const TAU = 2 * Math.PI
type Stereo = [Signal, Signal]

const stereo = (make: (side: 0 | 1) => Signal): Stereo => [make(0), make(1)]

/** Snaps a frequency to whole cycles per loop so its end meets its start. */
const fit = (hz: number, seconds: number): number => Math.max(1, Math.round(hz * seconds)) / seconds

const loopNoise = (
  seconds: number,
  seed: number,
  kind: 'lowpass' | 'highpass' | 'bandpass',
  hz: number,
  q = Math.SQRT1_2,
): Signal => onLoop(noise(seconds, rng(seed)), signal => filter(signal, kind, hz, q))

const tones = (seconds: number, partials: readonly (readonly [number, number])[]): Signal => {
  const fitted = partials.map(([hz, gain]) => [fit(hz, seconds), gain] as const)
  return render(seconds, t => fitted.reduce((sum, [hz, gain]) => sum + Math.sin(TAU * hz * t) * gain, 0))
}

const drift = (seconds: number, cycles: number, phase: number, depth: number) => (t: number) =>
  1 - depth / 2 + (depth / 2) * Math.sin(TAU * ((cycles * t) / seconds + phase))

const wetLoop = (dry: Signal, wet: number, size: number, side: number, damp = 0.4): Signal => {
  const tail = onLoop(dry, signal => reverb(signal, size, damp, side * 23))
  return dry.map((value, i) => value + tail[i]! * wet)
}

function layer(seconds: number, layers: readonly (readonly [Signal, number])[]): Signal {
  const out = silence(seconds)
  for (const [signal, gain] of layers) mix(out, signal, 0, gain)
  return out
}

const ROOM = 14
const air = (side: number, seed: number, hz: number, gain: number) =>
  [shape(loopNoise(ROOM, seed + side, 'lowpass', hz), drift(ROOM, 2, side * 0.25, 0.3)), gain] as const
const fluorescent = (gain: number) =>
  [
    tones(ROOM, [
      [120, 1],
      [240, 0.5],
      [360, 0.3],
      [600, 0.16],
      [1080, 0.07],
      [2160, 0.03],
    ]),
    gain,
  ] as const

/** Occasional one-shots placed around a room loop. */
function scatter(out: Signal, sound: Signal, times: readonly number[], gain: number): Signal {
  for (const at of times) mix(out, sound, at, gain, true)
  return out
}

const MUSIC = 32
const NOTE = {
  d1: 36.71,
  a1: 55,
  d2: 73.42,
  a2: 110,
  d3: 146.83,
  e3: 164.81,
  f3: 174.61,
  a3: 220,
  bb3: 233.08,
  d4: 293.66,
  e4: 329.63,
  fs4: 369.99,
  a4: 440,
  b4: 493.88,
  d5: 587.33,
  eb4: 311.13,
}

/** Slow detuned synth note that swells and dies away. */
function pad(hz: number, seconds: number, seed: number, bright: number): Signal {
  const random = rng(seed)
  const voices = [0.996, 1, 1.0045].map(ratio => [hz * ratio, random()] as const)
  const raw = render(seconds, t => voices.reduce((sum, [f, phase]) => sum + ((t * f + phase) % 1) - 0.5, 0) / 3)
  return shape(
    filter(raw, 'lowpass', t => bright * (0.45 + 0.55 * swell(seconds * 0.5, seconds * 0.5, seconds)(t))),
    swell(seconds * 0.4, seconds * 0.5, seconds),
  )
}

type Score = readonly (readonly [hz: number, at: number, seconds: number, gain: number])[]

function play(length: number, score: Score, bright: number, side: number, seed: number): Signal {
  const out = silence(length)
  score.forEach(([hz, at, seconds, gain], i) => {
    const pan = 1 + (side ? -1 : 1) * 0.35 * Math.sin(i * 2.4)
    mix(out, pad(hz, seconds, seed + i, bright), at, gain * pan, true)
  })
  return out
}

const bell = (hz: number, decay = 2.4): Signal =>
  modes(
    decay,
    [
      [hz, 0.6, decay],
      [hz * 2.01, 0.15, decay * 0.5],
      [hz * 3.9, 0.07, decay * 0.2],
    ],
    0.006,
  )

const drone = (side: number): Signal =>
  render(MUSIC, t => {
    const slow = drift(MUSIC, 3, side * 0.2, 0.5)(t)
    return (
      Math.sin(TAU * fit(NOTE.d1, MUSIC) * t) * 0.5 +
      Math.sin(TAU * fit(NOTE.d2, MUSIC) * t + side) * 0.5 * slow +
      Math.sin(TAU * fit(NOTE.a2 + side * 0.13, MUSIC) * t) * 0.16 * drift(MUSIC, 5, 0.4, 0.9)(t)
    )
  })

/**
 * Loops. The three run layers share a length and key, so the game can start them together and
 * fade between them without losing the beat.
 */
export const loops: Record<string, { seconds: number; make: () => Stereo }> = {
  'room-lobby': {
    seconds: ROOM,
    make: () =>
      stereo(side => {
        const base = layer(ROOM, [
          air(side, 10, 260, 1),
          [
            tones(ROOM, [
              [49, 1],
              [98.2, 0.4],
            ]),
            0.02,
          ],
          fluorescent(0.004),
        ])
        scatter(base, filter(thumpFar(12), 'lowpass', 420), [3.1, 9.7], 0.1)
        return wetLoop(base, 0.5, 0.95, side)
      }),
  },
  'room-meeting': {
    seconds: ROOM,
    make: () =>
      stereo(side =>
        layer(ROOM, [
          air(side, 20, 190, 0.8),
          fluorescent(0.013),
          [loopNoise(ROOM, 24 + side, 'bandpass', 1400, 0.5), 0.018],
        ]),
      ),
  },
  'room-admin': {
    seconds: ROOM,
    make: () =>
      stereo(side => {
        const base = layer(ROOM, [air(side, 30, 210, 0.6), fluorescent(0.018)])
        const clock = modes(0.06, [
          [2600, 0.5, 0.03],
          [3900, 0.3, 0.02],
        ])
        scatter(
          base,
          clock,
          Array.from({ length: ROOM }, (_, i) => i),
          side ? 0.05 : 0.03,
        )
        return wetLoop(base, 0.2, 0.5, side)
      }),
  },
  'room-mail': {
    seconds: ROOM,
    make: () =>
      stereo(side => {
        const motor = shape(
          tones(ROOM, [
            [58, 1],
            [116.4, 0.6],
            [174, 0.25],
            [292, 0.1],
          ]),
          drift(ROOM, 14, side * 0.1, 0.35),
        )
        const base = layer(ROOM, [
          air(side, 40, 330, 0.7),
          [motor, 0.04],
          [loopNoise(ROOM, 44 + side, 'bandpass', 760, 0.6), 0.05],
        ])
        scatter(
          base,
          modes(0.5, [
            [420, 0.4, 0.3],
            [1130, 0.2, 0.2],
          ]),
          [5.3, 11.9],
          0.02,
        )
        return wetLoop(base, 0.3, 0.7, side)
      }),
  },
  gas: {
    seconds: 6,
    make: () =>
      stereo(side =>
        layer(6, [
          [shape(loopNoise(6, 50 + side, 'highpass', 2600), drift(6, 3, side * 0.3, 0.35)), 0.5],
          [loopNoise(6, 52 + side, 'bandpass', 700, 0.8), 0.55],
          [loopNoise(6, 54 + side, 'lowpass', 130), 1.2],
        ]),
      ),
  },
  'music-calm': {
    seconds: MUSIC,
    make: () =>
      stereo(side => {
        const score: Score = [
          [NOTE.d3, 0, 13, 0.3],
          [NOTE.a3, 5, 12, 0.18],
          [NOTE.f3, 14, 12, 0.26],
          [NOTE.e3, 22, 13, 0.24],
        ]
        const out = layer(MUSIC, [
          [drone(side), 0.16],
          [play(MUSIC, score, 620, side, 60), 1],
        ])
        // Wind through a vent, the natural sound the score leans on.
        mix(out, shape(loopNoise(MUSIC, 64 + side, 'bandpass', 520, 2.2), drift(MUSIC, 3, side * 0.35, 1)), 0, 0.2)
        scatter(out, bell(NOTE.d4), [9 + side * 0.02], 0.06)
        scatter(out, bell(NOTE.a4), [25.5 - side * 0.02], 0.045)
        return wetLoop(out, 0.7, 0.95, side)
      }),
  },
  'music-tense': {
    seconds: MUSIC,
    make: () =>
      stereo(side => {
        const score: Score = [
          [NOTE.d4, 0, 9, 0.16],
          [NOTE.eb4, 7.5, 9, 0.17],
          [NOTE.d4, 16, 9, 0.16],
          [NOTE.bb3, 23.5, 10, 0.2],
        ]
        const out = layer(MUSIC, [[play(MUSIC, score, 1500, side, 70), 1]])
        const pulse = render(0.5, t => Math.sin(TAU * NOTE.d2 * t) * hit(0.01, 0.4)(t))
        for (let beat = 0; beat < MUSIC; beat += 2) mix(out, pulse, beat, 0.42, true)
        const wood = modes(0.2, [
          [740, 0.5, 0.1],
          [1190, 0.25, 0.06],
        ])
        scatter(out, wood, side ? [3, 11, 19.5, 27] : [3.5, 11.5, 19, 27.5], 0.09)
        return wetLoop(out, 0.55, 0.85, side)
      }),
  },
  'music-danger': {
    seconds: MUSIC,
    make: () =>
      stereo(side => {
        const score: Score = [
          [NOTE.d3, 0, 8, 0.24],
          [NOTE.eb4, 4, 8, 0.15],
          [NOTE.a3, 12, 8, 0.18],
          [NOTE.bb3, 16, 8, 0.2],
          [NOTE.eb4, 22, 9, 0.17],
        ]
        const out = layer(MUSIC, [[play(MUSIC, score, 2300, side, 80), 1]])
        const heart = render(0.4, t => Math.sin(TAU * (46 + 60 * Math.exp(-t * 30)) * t) * hit(0.004, 0.3)(t))
        const synth = shape(
          filter(
            render(0.22, t => ((t * NOTE.d2) % 1) - 0.5),
            'lowpass',
            760,
          ),
          hit(0.004, 0.2),
        )
        for (let beat = 0; beat < MUSIC; beat += 1) {
          mix(out, heart, beat, 0.7, true)
          mix(out, heart, beat + 0.25, 0.4, true)
          for (let step = 0; step < 4; step += 1) mix(out, synth, beat + step / 4, step % 2 === side ? 0.3 : 0.18, true)
        }
        return wetLoop(out, 0.35, 0.8, side)
      }),
  },
  'music-memory': {
    seconds: 24,
    make: () =>
      stereo(side => {
        const score: Score = [
          [NOTE.d3, 0, 11, 0.3],
          [NOTE.fs4, 2, 9, 0.12],
          [NOTE.a3, 6, 12, 0.22],
          [NOTE.e4, 12, 10, 0.14],
          [NOTE.a2, 12, 13, 0.3],
          [NOTE.d4, 17, 9, 0.14],
        ]
        const out = play(24, score, 1000, side, 90)
        const melody = [
          [NOTE.a4, 1],
          [NOTE.fs4, 4],
          [NOTE.e4, 7],
          [NOTE.a4, 13],
          [NOTE.b4, 16],
          [NOTE.fs4, 19],
        ] as const
        for (const [hz, at] of melody) mix(out, bell(hz, 3), at + side * 0.015, 0.1, true)
        return wetLoop(out, 0.9, 0.97, side, 0.55)
      }),
  },
  // Hold music. Pleasant on purpose, because nothing here should be.
  'music-hr': {
    seconds: 16,
    make: () =>
      stereo(side => {
        const chords = [
          [NOTE.d3, NOTE.fs4, NOTE.a3],
          [NOTE.e3, NOTE.b4 / 2, NOTE.d4],
          [NOTE.a2, NOTE.e4, NOTE.a3],
          [NOTE.d3, NOTE.fs4, NOTE.a3],
        ]
        const out = silence(16)
        chords.forEach((notes, bar) => {
          for (const beat of [0, 1.5, 2.5]) for (const hz of notes) mix(out, bell(hz, 1.4), bar * 4 + beat, 0.09, true)
        })
        const tune = [
          [NOTE.a4, 0.5],
          [NOTE.fs4, 1],
          [NOTE.d4, 2],
          [NOTE.e4, 4.5],
          [NOTE.fs4, 5],
          [NOTE.b4, 6],
          [NOTE.a4, 8.5],
          [NOTE.e4, 10],
          [NOTE.fs4, 12.5],
          [NOTE.d5, 14],
        ] as const
        for (const [hz, at] of tune) mix(out, bell(hz, 1.6), at, side ? 0.13 : 0.16, true)
        return wetLoop(
          onLoop(out, signal => filter(filter(signal, 'highpass', 200), 'lowpass', 3400)),
          0.4,
          0.6,
          side,
        )
      }),
  },
}

function thumpFar(seed: number): Signal {
  return shape(noise(0.8, rng(seed)), hit(0.01, 0.6))
}

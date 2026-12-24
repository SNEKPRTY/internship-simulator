/** Small, seeded, dependency-free synthesis kit. Every function is pure for a given seed. */
export const SAMPLE_RATE = 44_100
export type Signal = Float32Array
export type Rng = () => number

export function rng(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

export const samples = (seconds: number): number => Math.round(seconds * SAMPLE_RATE)
export const silence = (seconds: number): Signal => new Float32Array(samples(seconds))

export function render(seconds: number, sample: (time: number, index: number) => number): Signal {
  const out = silence(seconds)
  for (let i = 0; i < out.length; i += 1) out[i] = sample(i / SAMPLE_RATE, i)
  return out
}

export const noise = (seconds: number, random: Rng): Signal => render(seconds, () => random() * 2 - 1)

export type FilterKind = 'lowpass' | 'highpass' | 'bandpass'

/** RBJ biquad. `cutoff` may be a function of time for sweeps. */
export function filter(
  input: Signal,
  kind: FilterKind,
  cutoff: number | ((time: number) => number),
  q = Math.SQRT1_2,
): Signal {
  const out = new Float32Array(input.length)
  let [x1, x2, y1, y2, b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < input.length; i += 1) {
    if (i === 0 || (typeof cutoff === 'function' && i % 32 === 0)) {
      const hz = typeof cutoff === 'function' ? cutoff(i / SAMPLE_RATE) : cutoff
      const w = (2 * Math.PI * Math.min(Math.max(hz, 10), SAMPLE_RATE * 0.45)) / SAMPLE_RATE
      const alpha = Math.sin(w) / (2 * q)
      const cos = Math.cos(w)
      const a0 = 1 + alpha
      if (kind === 'bandpass') [b0, b1, b2] = [alpha / a0, 0, -alpha / a0]
      else {
        const edge = kind === 'lowpass' ? 1 - cos : 1 + cos
        ;[b0, b1, b2] = [edge / 2 / a0, (kind === 'lowpass' ? edge : -edge) / a0, edge / 2 / a0]
      }
      ;[a1, a2] = [(-2 * cos) / a0, (1 - alpha) / a0]
    }
    const x = input[i]!
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    ;[x2, x1, y2, y1] = [x1, x, y1, y]
    out[i] = y
  }
  return out
}

/** Filters a loop twice around and keeps the settled second lap, so its ends meet. */
export function onLoop(input: Signal, process: (signal: Signal) => Signal): Signal {
  const twice = new Float32Array(input.length * 2)
  twice.set(input)
  twice.set(input, input.length)
  return process(twice).slice(input.length, input.length * 2)
}

/** Percussive envelope: linear attack, exponential decay (seconds to fall by 60 dB). */
export const hit =
  (attack: number, decay: number) =>
  (time: number): number =>
    time < 0 ? 0 : Math.min(1, time / Math.max(attack, 1e-4)) * 10 ** (-3 * Math.max(0, (time - attack) / decay))

/** Smooth bump: rises over `rise`, holds, falls over `fall`, ending at `end`. */
export const swell =
  (rise: number, fall: number, end: number) =>
  (time: number): number => {
    const up = Math.min(1, Math.max(0, time / rise))
    const down = Math.min(1, Math.max(0, (end - time) / fall))
    return Math.sin((up * Math.PI) / 2) ** 2 * Math.sin((down * Math.PI) / 2) ** 2
  }

export const shape = (input: Signal, envelope: (time: number) => number): Signal =>
  input.map((value, i) => value * envelope(i / SAMPLE_RATE))

/** Adds `source` into `target` at a time, wrapping around the end when `wrap` is set. */
export function mix(target: Signal, source: Signal, at = 0, gain = 1, wrap = false): Signal {
  const start = samples(at)
  for (let i = 0; i < source.length; i += 1) {
    let index = start + i
    if (wrap) index %= target.length
    else if (index >= target.length) break
    target[index]! += source[i]! * gain
  }
  return target
}

/** Struck-object resonance: a sum of decaying partials given as [hz, gain, decay seconds]. */
export function modes(
  seconds: number,
  partials: readonly (readonly [number, number, number])[],
  attack = 0.001,
): Signal {
  const out = silence(seconds)
  for (const [hz, gain, decay] of partials) {
    const envelope = hit(attack, decay)
    for (let i = 0; i < out.length; i += 1) {
      const time = i / SAMPLE_RATE
      out[i]! += Math.sin(2 * Math.PI * hz * time) * envelope(time) * gain
    }
  }
  return out
}

const COMBS = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116]
const ALLPASSES = [225, 556, 441, 341]

/** Freeverb-style room. `size` 0..1 sets the tail, `damp` 0..1 dulls it. Returns wet only. */
export function reverb(dry: Signal, size: number, damp: number, spread = 0): Signal {
  // Bass would ring in the combs and drown everything else.
  const input = filter(dry, 'highpass', 160)
  const out = new Float32Array(input.length)
  const feedback = 0.7 + size * 0.28
  for (const length of COMBS) {
    const line = new Float32Array(length + spread)
    let [cursor, low] = [0, 0]
    for (let i = 0; i < input.length; i += 1) {
      const delayed = line[cursor]!
      low = delayed * (1 - damp) + low * damp
      line[cursor] = input[i]! * 0.06 + low * feedback
      cursor = (cursor + 1) % line.length
      out[i]! += delayed
    }
  }
  for (const length of ALLPASSES) {
    const line = new Float32Array(length + spread)
    let cursor = 0
    for (let i = 0; i < out.length; i += 1) {
      const delayed = line[cursor]!
      const value = out[i]!
      line[cursor] = value + delayed * 0.5
      out[i] = delayed - value
      cursor = (cursor + 1) % line.length
    }
  }
  return out
}

export const drive = (input: Signal, amount: number): Signal =>
  input.map(value => Math.tanh(value * amount) / Math.tanh(amount))

export function normalize(channels: readonly Signal[], peak: number): Signal[] {
  let loudest = 0
  for (const channel of channels) for (const value of channel) loudest = Math.max(loudest, Math.abs(value))
  const gain = loudest > 0 ? peak / loudest : 0
  return channels.map(channel => channel.map(value => value * gain))
}

/** Short fades stop one-shots clicking at their cut points. */
export function fadeEdges(input: Signal, fadeIn = 0.001, fadeOut = 0.02): Signal {
  const [head, tail] = [samples(fadeIn), samples(fadeOut)]
  return input.map((value, i) => value * Math.min(1, i / head) * Math.min(1, (input.length - 1 - i) / tail))
}

export function wav(channels: readonly Signal[]): Uint8Array {
  const frames = channels[0]?.length ?? 0
  const bytes = new Uint8Array(44 + frames * channels.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) =>
    [...value].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels.length, true)
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * channels.length * 2, true)
  view.setUint16(32, channels.length * 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, frames * channels.length * 2, true)
  let at = 44
  for (let i = 0; i < frames; i += 1)
    for (const channel of channels) {
      view.setInt16(at, Math.round(Math.max(-1, Math.min(1, channel[i]!)) * 32_767), true)
      at += 2
    }
  return bytes
}

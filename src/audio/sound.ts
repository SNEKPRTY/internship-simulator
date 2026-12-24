import type { Gait } from '../interns/movement.ts'
import type { Notice } from '../simulation/types.ts'
import type { Hud } from '../interface/hud.ts'

type Burst = { from: number; to?: number; length: number; gain: number; type?: OscillatorType; pan?: number; after?: number }
const stepSeconds: Record<Gait, number> = { still: Infinity, quiet: 0.62, walk: 0.48, sprint: 0.3 }

/** Every sound is synthesized. Each one repeats something the screen already shows. */
export class Sound {
  #context?: AudioContext
  #master?: GainNode
  #noise?: AudioBuffer
  #gas?: GainNode
  #drone?: GainNode
  #volume = 0.7
  #stepIn = 0
  #beatIn = 0
  #pulseIn = 0
  #health = 100

  /** Browsers only allow this after a press. */
  start(volume: number) {
    this.#volume = volume
    if (this.#context) {
      void this.#context.resume()
      return this.setVolume(volume)
    }
    if (typeof AudioContext === 'undefined') return
    const context = new AudioContext()
    const master = context.createGain()
    master.gain.value = volume
    master.connect(context.createDynamicsCompressor()).connect(context.destination)
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
    this.#context = context
    this.#master = master
    this.#noise = noise

    this.#hold('sawtooth', 120, 0.012, 900)
    this.#hold('square', 240.6, 0.003, 2400)
    this.#drone = this.#hold('sine', 41, 0.11, 200)
    this.#hold('sine', 43.4, 0.08, 200)
    const gas = this.#noiseSource(true)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 3200
    band.Q.value = 0.5
    this.#gas = context.createGain()
    this.#gas.gain.value = 0
    gas.connect(band).connect(this.#gas).connect(master)
    gas.start()
  }

  setVolume(volume: number) {
    this.#volume = volume
    if (this.#context) this.#master?.gain.setTargetAtTime(volume, this.#context.currentTime, 0.05)
  }

  setPaused(paused: boolean) {
    if (this.#context)
      this.#master?.gain.setTargetAtTime(paused ? this.#volume * 0.15 : this.#volume, this.#context.currentTime, 0.15)
  }

  update(hud: Hud, gait: Gait, seconds: number) {
    if (!this.#context) return
    const { currentTime } = this.#context
    const urgency = hud.closing ? Math.max(0, 1 - hud.closing.seconds / 30) : 0
    this.#gas?.gain.setTargetAtTime(
      hud.inGas ? 0.22 : hud.rooms.some(room => room.state === 'sealed') ? 0.02 : 0, currentTime, 0.4)
    this.#drone?.gain.setTargetAtTime(0.11 + urgency * 0.12, currentTime, 1)

    this.#stepIn -= seconds
    if (gait === 'still') this.#stepIn = Math.min(this.#stepIn, 0.12)
    else if (this.#stepIn <= 0) {
      this.#stepIn = stepSeconds[gait]
      const gain = gait === 'sprint' ? 0.3 : gait === 'walk' ? 0.15 : 0.05
      this.#thud(gain, 260 + Math.random() * 120, 0.07)
    }

    this.#beatIn -= seconds
    if (hud.severe && hud.health > 0 && this.#beatIn <= 0) {
      this.#beatIn = 0.95
      this.#tone({ from: 62, to: 38, length: 0.14, gain: 0.5 })
      this.#tone({ from: 55, to: 34, length: 0.14, gain: 0.34, after: 0.24 })
    }

    this.#pulseIn -= seconds
    if (hud.closing && this.#pulseIn <= 0) {
      this.#pulseIn = hud.closing.seconds <= 10 ? 0.5 : 1.5
      this.#tone({ from: 660, length: 0.09, gain: hud.closing.inside ? 0.13 : 0.05, type: 'triangle' })
    }

    if (hud.health < this.#health - 3) this.#hit(0.6, 0)
    this.#health = hud.health
  }

  notice(notice: Notice, pan = 0) {
    if (!this.#context) return
    if (notice.kind === 'pa') return this.chime()
    if (notice.kind !== 'sound') return
    if (/copier|print|copy/i.test(notice.text)) return this.#copier(pan)
    if (/hit|strike|struck|blow|fight|scuffle/i.test(notice.text)) return this.#hit(0.35, pan)
    if (/latch|rattle|click|door/i.test(notice.text))
      for (const after of [0, 0.09, 0.2]) this.#thud(0.18, 2400, 0.03, pan, after)
    else for (const after of [0, 0.42]) this.#thud(0.14, 340, 0.07, pan, after)
  }

  chime() {
    this.#tone({ from: 659, length: 0.7, gain: 0.13 })
    this.#tone({ from: 523, length: 1.1, gain: 0.13, after: 0.32 })
  }

  #hold(type: OscillatorType, frequency: number, level: number, cutoff: number) {
    const context = this.#context!
    const source = context.createOscillator()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.type = type
    source.frequency.value = frequency
    filter.frequency.value = cutoff
    gain.gain.value = level
    source.connect(filter).connect(gain).connect(this.#master!)
    source.start()
    return gain
  }

  #noiseSource(loop: boolean) {
    const source = this.#context!.createBufferSource()
    source.buffer = this.#noise!
    source.loop = loop
    return source
  }

  #fading(gain: number, length: number, pan: number, after: number) {
    const context = this.#context!
    const at = context.currentTime + after
    const level = context.createGain()
    const side = context.createStereoPanner()
    side.pan.value = Math.max(-1, Math.min(1, pan))
    level.gain.setValueAtTime(0, at)
    level.gain.linearRampToValueAtTime(gain, at + 0.008)
    level.gain.exponentialRampToValueAtTime(0.0001, at + length)
    level.connect(side).connect(this.#master!)
    return { at, level }
  }

  #tone({ from, to = from, length, gain, type = 'sine', pan = 0, after = 0 }: Burst) {
    const { at, level } = this.#fading(gain, length, pan, after)
    const source = this.#context!.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(from, at)
    source.frequency.exponentialRampToValueAtTime(to, at + length)
    source.connect(level)
    source.start(at)
    source.stop(at + length + 0.02)
  }

  #thud(gain: number, cutoff: number, length: number, pan = 0, after = 0) {
    const { at, level } = this.#fading(gain, length, pan, after)
    const source = this.#noiseSource(false)
    const filter = this.#context!.createBiquadFilter()
    filter.frequency.value = cutoff
    source.connect(filter).connect(level)
    source.start(at, Math.random())
    source.stop(at + length + 0.02)
  }

  #hit(gain: number, pan: number) {
    this.#thud(gain, 900, 0.12, pan)
    this.#tone({ from: 120, to: 45, length: 0.18, gain, pan })
  }

  #copier(pan: number) {
    for (let pass = 0; pass < 4; pass++) {
      this.#tone({ from: 180, to: 320, length: 0.45, gain: 0.07, type: 'sawtooth', pan, after: pass * 0.6 })
      this.#thud(0.16, 1500, 0.08, pan, pass * 0.6 + 0.46)
    }
  }
}

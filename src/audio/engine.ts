import { CUES, LOOPS, type Bus, type Cue, type CueName, type LoopName } from './manifest.ts'

import type { Point } from '../simulation/types.ts'

export interface PlayOptions {
  /** World position. Leave out for sounds in the player's own head. */
  readonly at?: Point
  readonly gain?: number
  /** Who made it, so that one intern's copy can be stopped. */
  readonly by?: string
  /** 0 is a clear path; 1 is behind a wall or closed door. */
  readonly muffle?: number
}

export interface AudioEngine {
  /** Call from a click, tap or key press; browsers stay silent until then. */
  unlock(): Promise<void>
  /** Whether effects can play yet. */
  isReady(): boolean
  play(name: CueName, options?: PlayOptions): void
  /** Cuts off one sound that somebody was making, such as an interrupted heal. */
  stop(name: CueName, by: string): void
  /** Fades a loop towards a level from 0 to 1. */
  setLoop(name: LoopName, level: number, fadeSeconds?: number): void
  /** Yaw is in radians, measured like an intern's facing. */
  setListener(position: Point, yaw: number): void
  setVolume(level: number): void
  /** Freezes all sound while the page is hidden. */
  setSuspended(suspended: boolean): void
  /** Stops one-shots, for a restart or a cut to another scene. */
  stopEffects(): void
  dispose(): void
}

export interface EngineOptions {
  /** Folder holding the sound files, ending in a slash. */
  readonly baseUrl: string
  readonly createContext?: () => AudioContext
  readonly fetchFile?: (url: string) => Promise<ArrayBuffer>
  readonly random?: () => number
}

const BUSES: readonly Bus[] = ['effects', 'ambience', 'music', 'voice']
/** Skips the encoder's leading padding; the file repeats, so any point inside it joins up. */
const LOOP_START = 0.2
const DUCKED = 0.45

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} returned ${response.status}`)
  return response.arrayBuffer()
}

interface Voice {
  readonly by: string | undefined
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
}

/** Plays the manifest through Web Audio. Missing sound never stops the game: failures are logged once. */
export function createAudioEngine(options: EngineOptions): AudioEngine {
  const random = options.random ?? Math.random
  const fetchFile = options.fetchFile ?? fetchBytes
  let volume = 1
  let ready = false
  const buffers = new Map<string, AudioBuffer>()
  const levels = new Map<LoopName, number>()
  const running = new Map<LoopName, GainNode>()
  const voices = new Map<CueName, Voice[]>()
  const lastFile = new Map<CueName, string>()
  let graph: { context: AudioContext; master: GainNode; buses: Record<Bus, GainNode>; duck: GainNode } | undefined
  let loading: Promise<void> | undefined
  let disposed = false

  function build() {
    const context = options.createContext?.() ?? new AudioContext({ latencyHint: 'interactive' })
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.2
    limiter.connect(context.destination)
    const master = context.createGain()
    master.gain.value = volume
    master.connect(limiter)
    // Announcements dip the music and room tone so a warning is never buried.
    const duck = context.createGain()
    duck.connect(master)
    const buses = Object.fromEntries(
      BUSES.map(bus => {
        const node = context.createGain()
        node.connect(bus === 'music' || bus === 'ambience' ? duck : master)
        return [bus, node]
      }),
    ) as Record<Bus, GainNode>
    return { context, master, buses, duck }
  }

  async function load(context: AudioContext, files: readonly string[]): Promise<void> {
    const failed: string[] = []
    await Promise.all(
      files.map(async file => {
        try {
          buffers.set(file, await context.decodeAudioData(await fetchFile(`${options.baseUrl}${file}.mp3`)))
        } catch {
          failed.push(file)
        }
      }),
    )
    if (failed.length > 0 && !disposed) console.warn(`Sounds that could not load: ${failed.join(', ')}`)
  }

  /** Every loop starts at the same moment, so the music layers stay on one beat. */
  function startLoops(): void {
    if (!graph || disposed) return
    const { context, buses } = graph
    const when = context.currentTime + 0.05
    for (const name of Object.keys(LOOPS) as LoopName[]) {
      const loop = LOOPS[name]
      const buffer = buffers.get(loop.file)
      if (!buffer) continue
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.loopStart = LOOP_START
      source.loopEnd = LOOP_START + loop.seconds
      const gain = context.createGain()
      gain.gain.value = 0
      source.connect(gain).connect(buses[loop.bus])
      source.start(when, LOOP_START)
      running.set(name, gain)
      fade(name, 1.5)
    }
  }

  function fade(name: LoopName, seconds: number): void {
    const node = running.get(name)
    if (!node || !graph) return
    const now = graph.context.currentTime
    node.gain.cancelScheduledValues(now)
    node.gain.setTargetAtTime((levels.get(name) ?? 0) * LOOPS[name].gain, now, Math.max(seconds, 0.01) / 3)
  }

  function pickFile(name: CueName, cue: Cue): string {
    const fresh = cue.files.filter(file => file !== lastFile.get(name))
    const pool = fresh.length > 0 ? fresh : cue.files
    const file = pool[Math.floor(random() * pool.length)]!
    lastFile.set(name, file)
    return file
  }

  function duckFor(seconds: number): void {
    if (!graph) return
    const now = graph.context.currentTime
    graph.duck.gain.cancelScheduledValues(now)
    graph.duck.gain.setTargetAtTime(DUCKED, now, 0.05)
    graph.duck.gain.setTargetAtTime(1, now + seconds, 0.5)
  }

  function silence(voice: Voice): void {
    if (!graph) return
    const now = graph.context.currentTime
    voice.gain.gain.setTargetAtTime(0, now, 0.01)
    voice.source.stop(now + 0.06)
  }

  return {
    async unlock() {
      if (disposed) return
      graph ??= build()
      const { context } = graph
      if (context.state !== 'running') await context.resume()
      loading ??= (async () => {
        // Effects are small and matter most, so the long loops wait their turn.
        await load(
          context,
          Object.values(CUES).flatMap(cue => cue.files),
        )
        ready = true
        await load(
          context,
          Object.values(LOOPS).map(loop => loop.file),
        )
        startLoops()
      })()
      await loading
    },

    isReady: () => ready,

    play(name, { at, by, gain = 1, muffle = 0 } = {}) {
      if (!graph || disposed) return
      const { context, buses } = graph
      const cue: Cue = CUES[name]
      const buffer = buffers.get(pickFile(name, cue))
      if (!buffer) return
      const active = voices.get(name) ?? []
      voices.set(name, active)
      if (active.length >= cue.voices) silence(active.shift()!)

      const source = context.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = 1 + (random() * 2 - 1) * cue.vary
      const level = context.createGain()
      level.gain.value = cue.gain * gain * (1 - muffle * 0.4)
      const nodes: AudioNode[] = [level]
      if (muffle > 0) {
        const wall = context.createBiquadFilter()
        wall.type = 'lowpass'
        wall.frequency.value = 9000 * (500 / 9000) ** Math.min(1, muffle)
        nodes.push(wall)
      }
      if (at) {
        const panner = context.createPanner()
        panner.panningModel = 'HRTF'
        panner.distanceModel = 'inverse'
        panner.refDistance = cue.reach
        panner.rolloffFactor = 1.6
        panner.positionX.value = at.x
        panner.positionZ.value = at.z
        nodes.push(panner)
      }
      let tail: AudioNode = source
      for (const node of nodes) tail = tail.connect(node)
      tail.connect(buses[cue.bus])

      const voice: Voice = { by, source, gain: level }
      active.push(voice)
      source.addEventListener('ended', () => {
        const index = active.indexOf(voice)
        if (index >= 0) active.splice(index, 1)
        for (const node of [source, ...nodes]) node.disconnect()
      })
      source.start()
      if (cue.bus === 'voice') duckFor(buffer.duration)
    },

    setLoop(name, level, fadeSeconds = 2) {
      if (levels.get(name) === level) return
      levels.set(name, level)
      fade(name, fadeSeconds)
    },

    stop(name, by) {
      for (const voice of voices.get(name) ?? []) if (voice.by === by) silence(voice)
    },

    setListener(position, yaw) {
      if (!graph) return
      const forward = { x: Math.sin(yaw), z: Math.cos(yaw) }
      const { listener } = graph.context
      // Firefox has only the older setter methods.
      if ('positionX' in listener && listener.positionX) {
        listener.positionX.value = position.x
        listener.positionZ.value = position.z
        listener.forwardX.value = forward.x
        listener.forwardZ.value = forward.z
      } else {
        listener.setPosition(position.x, 0, position.z)
        listener.setOrientation(forward.x, 0, forward.z, 0, 1, 0)
      }
    },

    setVolume(level) {
      volume = level
      if (graph) graph.master.gain.setTargetAtTime(level, graph.context.currentTime, 0.03)
    },

    setSuspended(suspended) {
      if (graph) void (suspended ? graph.context.suspend() : graph.context.resume())
    },

    stopEffects() {
      for (const active of voices.values()) for (const voice of active.splice(0)) silence(voice)
    },

    dispose() {
      disposed = true
      void graph?.context.close()
      graph = undefined
    },
  }
}

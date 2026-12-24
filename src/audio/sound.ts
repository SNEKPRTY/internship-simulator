import { isSeverelyInjured, type Gait } from '../interns/movement.ts'
import { handOf } from '../items/inventory.ts'
import { isInGas } from '../lockout/pocket.ts'
import type { RoomId } from '../office/office.ts'
import { isNiaWatched, noticesSearch, stepsHeardWithin } from '../simulation/awareness.ts'
import { doorCentre, doors, roomOf } from '../simulation/geometry.ts'
import { hasOpenWay, soundDistance } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { GameEvents, GameState, InternId, Point, Simulation } from '../simulation/types.ts'
import { canAct } from '../simulation/world.ts'
import { announcements, opening, recordings } from './announcements.ts'
import { createAudioEngine, type AudioEngine } from './engine.ts'
import { CUES, type CueName, type LoopName } from './manifest.ts'
import { fadeSeconds, loopLevels, type Scene } from './mix.ts'

const stepGain: Record<Gait, number> = { still: 0, quiet: 0.3, walk: 0.8, sprint: 1.35 }
const carpeted: ReadonlySet<RoomId> = new Set(['G2'])
const behindWall = 0.65
const countdownSeconds = 10
/** The voice comes in once the chime has rung. */
const afterChime = 1.2
const fileOf = (recording: string) => `voice-${recording}`
/** A gamepad gives the page no press event, so the frame loop also asks for sound this often. */
const secondsBetweenRequests = 1

/** Turns what happens in a round into sound. It only reads the state, and the screen repeats every cue. */
export class Sound {
  #engine: AudioEngine
  #simulation?: Simulation
  #scene?: Scene
  #seenNotice = 0
  /** Set when an event already played its own PA sound, so its notice does not add another. */
  #hasAnnounced = false
  #lastTick?: number
  #breathIn = 0
  #coughIn = 0
  #spottedIn = 0
  #isWatched = false
  #requestIn = 0
  #hasStarted = false
  #levels: Partial<Record<LoopName, number>> = {}
  #stopFollowing?: () => void
  #stopListening = new AbortController()

  constructor(engine: AudioEngine = createAudioEngine({ baseUrl: 'audio/', spoken: Object.keys(recordings).map(fileOf) })) {
    this.#engine = engine
  }

  start(volume: number) {
    this.#hasStarted = true
    this.#engine.setVolume(volume)
    this.#engine.unlock()
  }

  /** Browsers only allow sound after a press, and a phone call can stop it again. So any press asks for it. */
  listenForPress(volume: number) {
    this.#engine.setVolume(volume)
    const options = { signal: this.#stopListening.signal, capture: true }
    for (const press of ['pointerdown', 'pointerup', 'keydown'] as const)
      window.addEventListener(press, () => this.#engine.isRunning() || this.#engine.unlock(), options)
  }

  setVolume(volume: number) {
    this.#engine.setVolume(volume)
  }

  setHidden(isHidden: boolean) {
    this.#engine.setSuspended(isHidden)
  }

  dispose() {
    this.#stopFollowing?.()
    this.#stopListening.abort()
    this.#engine.dispose()
  }

  /** Follow a new round. Every start and restart makes one. */
  connect(simulation: Simulation) {
    this.#stopFollowing?.()
    this.#engine.stopEffects()
    this.#simulation = simulation
    this.#scene = undefined
    this.#seenNotice = 0
    this.#hasAnnounced = false
    this.#lastTick = undefined
    this.#breathIn = this.#coughIn = this.#spottedIn = 0
    this.#isWatched = false
    this.#stopFollowing = this.#listen(simulation)
  }

  /** Call once a frame on every screen. Yaw is where the camera looks. */
  update(scene: Scene, yaw: number, seconds: number) {
    if (this.#hasStarted && !this.#engine.isRunning() && (this.#requestIn -= seconds) <= 0) {
      this.#requestIn = secondsBetweenRequests
      this.#engine.unlock()
    }
    if (!this.#simulation || !this.#engine.isReady()) return
    const { state } = this.#simulation
    if (scene !== this.#scene) this.#changeScene(scene, state)
    this.#engine.setListener(state.interns.nia.position, yaw)
    const isWatched = isNiaWatched(state)
    this.#setLoops(scene, state, isWatched)
    if (scene !== 'playing') return
    this.#readNotices(state)
    this.#countDown(state)
    this.#breathe(state, seconds)
    this.#spottedIn -= seconds
    if (isWatched && !this.#isWatched && this.#spottedIn <= 0) {
      this.#spottedIn = 8
      this.#engine.play('spotted')
    }
    this.#isWatched = isWatched
  }

  #listen({ state, events }: Simulation) {
    const at = (intern: InternId) => state.interns[intern].position
    const from = (cue: CueName, intern: InternId, gain = 1) => this.#playAt(cue, at(intern), gain, intern)
    const listeners: { [Name in keyof GameEvents]?: (event: GameEvents[Name]) => void } = {
      step: ({ intern, gait, position }) => {
        const walker = state.interns[intern]
        const cue = carpeted.has(walker.room) ? 'stepCarpet' : 'stepHard'
        this.#playAt(cue, position, stepGain[gait], intern, stepsHeardWithin({ ...walker, gait }))
      },
      swing: ({ intern, heavy }) => from(heavy ? 'swingHeavy' : 'swingLight', intern),
      hit: ({ intern, by, damage }) => {
        const weapon = handOf(state.interns[by])
        if (weapon === 'stapler') from('hitStapler', intern)
        else if (weapon === 'umbrella') from('hitUmbrella', intern)
        else from(damage >= 20 ? 'hitHeavy' : 'hitLight', intern)
      },
      shot: ({ intern }) => from('gunshot', intern),
      empty: ({ intern }) => from('gunEmpty', intern),
      reload: ({ intern, stage }) => {
        if (stage === 'started') from('gunReload', intern)
        if (stage === 'stopped') this.#engine.stop('gunReload', intern)
      },
      evade: ({ intern }) => from('evade', intern),
      finisher: ({ intern, kind, done }) => {
        // The quiet way sounds while it happens. The loud way sounds when it lands.
        if (kind === 'incapacitate' && !done) from('finishQuiet', intern)
        if (kind === 'kill' && done) from('finishLoud', intern)
      },
      knockout: ({ intern }) => from('bodyFall', intern),
      wake: ({ intern }) => from('breath', intern),
      heal: ({ intern, stage }) => {
        if (stage === 'started') from('healUse', intern)
        else this.#engine.stop('healUse', intern)
        if (stage === 'finished') from('healDone', intern)
      },
      pickup: ({ intern }) => from('pickup', intern),
      // One recording covers the whole time a radio plays, so its later sounds only matter to rivals.
      diversion: ({ position, from: source }) => {
        const radio = source === 'radio' && state.radios?.find(each => distance(each.position, position) < 0.01)
        if (source === 'exit') this.#playAt('exitRattle', position)
        else if (source !== 'radio') this.#playAt('copier', position)
        else if (radio && radio.sounds <= 1) this.#playAt('radio', position)
      },
      door: ({ intern, position, within }) => this.#playAt('doorSlide', position, within > 3 ? 1 : 0.45, intern, within),
      vault: ({ intern, position, hasLanded, within }) =>
        this.#playAt(hasLanded ? 'stepHard' : 'evade', position, hasLanded ? 2 : 0.8, intern, within || undefined),
      drop: ({ intern }) => from('pickup', intern, 0.7),
      search: ({ intern, stage }) => stage === 'started' && from('pickup', intern, 0.6),
      warning: () => this.#announce('paWarning'),
      seal: ({ rooms: sealed }) => {
        for (const door of doors)
          if (door.between.some(room => sealed.includes(room))) this.#place('doorSeal', doorCentre(door), 0.8)
      },
      outcome: ({ intern, outcome }) => {
        if (outcome === 'escaped') {
          from('exitOpen', intern)
          this.#announce('paSlot')
        } else if (outcome === 'released') {
          if (intern === 'nia') this.#announce('paRelease')
        } else if (intern !== 'nia' && state.interns[intern].knockedOutUntil === undefined) from('bodyFall', intern, 0.8)
      },
    }
    const stops = Object.entries(listeners).map(([name, listener]) => {
      const key = name as keyof GameEvents
      const handler = listener as (event: GameEvents[typeof key]) => void
      events.on(key, handler)
      return () => events.off(key, handler)
    })
    return () => stops.forEach(stop => stop())
  }

  /** Nia's own sounds stay centred. Everyone else's fade out where the rules say she stops hearing them. */
  #playAt(cue: CueName, position: Point, gain = 1, intern?: InternId, heardWithin: number = CUES[cue].heardWithin) {
    if (intern === 'nia') return this.#engine.play(cue, { gain, by: intern })
    const { state } = this.#simulation!
    const share = soundDistance(state.interns.nia, { position, room: roomOf(position) }, state) / heardWithin
    if (share < 1) this.#place(cue, position, gain * (1 - share ** 2), intern)
  }

  /** Put a sound in the room, dulled when a wall is in the way. */
  #place(cue: CueName, position: Point, gain: number, intern?: InternId) {
    this.#engine.play(cue, { gain, by: intern, at: { ...position }, muffle: this.#isBlocked(position) ? behindWall : 0 })
  }

  #isBlocked(position: Point) {
    const { state } = this.#simulation!
    return !hasOpenWay(state.interns.nia.position, position, state)
  }

  #announce(cue: CueName) {
    this.#hasAnnounced = true
    this.#engine.play(cue)
  }

  #changeScene(scene: Scene, state: GameState) {
    const before = this.#scene
    this.#scene = scene
    if (scene === 'opening') {
      this.#engine.play('paChime')
      this.#engine.say(fileOf(opening), afterChime)
    }
    if (scene === 'memory') this.#engine.play('memoryIn')
    if (before === 'memory') this.#engine.play('memoryOut')
    if (scene === 'result' && state.phase === 'lost') {
      this.#engine.stopEffects()
      this.#engine.play('defeat')
    }
  }

  #setLoops(scene: Scene, state: GameState, isWatched: boolean) {
    const { nia } = state.interns
    const levels = loopLevels({
      scene,
      room: nia.room,
      isHunted: isWatched,
      isUneasy: state.warning !== undefined || noticesSearch(state),
      gas: isInGas(state, nia) ? 1 : state.open.length < state.roundRooms.length ? 0.12 : 0,
    })
    for (const name of Object.keys(levels) as LoopName[]) {
      const before = this.#levels[name] ?? 0
      if (levels[name] !== before) this.#engine.setLoop(name, levels[name], fadeSeconds(name, levels[name] > before))
    }
    this.#levels = levels
  }

  #readNotices(state: GameState) {
    for (const { id, kind, position, text } of state.notices) {
      if (id <= this.#seenNotice) continue
      this.#seenNotice = id
      if (kind === 'pa') {
        if (!this.#hasAnnounced) this.#engine.play('paChime')
        const recording = announcements[text]
        if (recording) this.#engine.say(fileOf(recording), afterChime)
      }
      if (kind !== 'sound' || !position) continue
      // Other sounds the player can notice have events of their own.
      if (state.pocket && distance(position, state.pocket.centre) < 0.01) {
        this.#playAt('vent', position)
        continue
      }
      const exit = state.exits?.find(each => distance(position, each.position) < 1)
      if (exit) this.#playAt(exit.room === 'G4' ? 'exitRattle' : 'exitDraught', exit.position)
    }
    this.#hasAnnounced = false
  }

  #countDown({ warning, now }: GameState) {
    const left = warning && Math.ceil(warning.sealsAt - now)
    if (left === this.#lastTick) return
    this.#lastTick = left
    if (left !== undefined && left > 0 && left <= countdownSeconds) this.#engine.play(left <= 3 ? 'tickFinal' : 'tick')
  }

  #breathe(state: GameState, seconds: number) {
    const { interns } = state
    this.#breathIn -= seconds
    if (this.#breathIn <= 0 && canAct(interns.nia) && isSeverelyInjured({ ...interns.nia, restedFor: 0 })) {
      this.#breathIn = interns.nia.gait === 'sprint' ? 1.3 : 2.4
      this.#engine.play('breath', { gain: interns.nia.gait === 'still' ? 0.7 : 1 })
    }
    this.#coughIn -= seconds
    if (this.#coughIn > 0) return
    this.#coughIn = 1.7
    for (const intern of Object.values(interns))
      if (canAct(intern) && isInGas(state, intern)) this.#playAt('cough', intern.position, 1, intern.id)
  }
}

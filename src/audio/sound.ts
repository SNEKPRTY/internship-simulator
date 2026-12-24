import { isSeverelyInjured, type Gait } from '../interns/movement.ts'
import type { RoomId } from '../office/office.ts'
import { doorCentre, doors } from '../simulation/geometry.ts'
import { hasOpenWay } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { GameEvents, GameState, Intern, InternId, Mood, Point, Simulation } from '../simulation/types.ts'
import { canAct } from '../simulation/world.ts'
import { createAudioEngine, type AudioEngine } from './engine.ts'
import type { CueName, LoopName } from './manifest.ts'
import { fadeSeconds, loopLevels, type Scene } from './mix.ts'

const stepGain: Record<Gait, number> = { still: 0, quiet: 0.3, walk: 0.8, sprint: 1.35 }
const carpeted: ReadonlySet<RoomId> = new Set(['G2'])
const behindWall = 0.65
const nearbyMetres = 12
const countdownSeconds = 10
const lookingMoods: ReadonlySet<Mood> = new Set(['investigating', 'searching'])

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
  #levels: Partial<Record<LoopName, number>> = {}
  #stopFollowing?: () => void

  constructor(engine: AudioEngine = createAudioEngine({ baseUrl: 'audio/' })) {
    this.#engine = engine
  }

  /** Browsers only allow sound after a press. */
  start(volume: number) {
    this.#engine.setVolume(volume)
    this.#engine.unlock().catch((problem: unknown) => console.warn('Sound did not start.', problem))
  }

  setVolume(volume: number) {
    this.#engine.setVolume(volume)
  }

  setHidden(isHidden: boolean) {
    this.#engine.setSuspended(isHidden)
  }

  dispose() {
    this.#stopFollowing?.()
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
    this.#stopFollowing = this.#listen(simulation)
  }

  /** Call once a frame on every screen. Yaw is where the camera looks. */
  update(scene: Scene, yaw: number, seconds: number) {
    if (!this.#simulation || !this.#engine.isReady()) return
    const { state } = this.#simulation
    if (scene !== this.#scene) this.#changeScene(scene, state)
    this.#engine.setListener(state.interns.nia.position, yaw)
    this.#setLoops(scene, state)
    if (scene !== 'playing') return
    this.#readNotices(state)
    this.#countDown(state)
    this.#breathe(state, seconds)
    this.#spottedIn -= seconds
  }

  #listen({ state, events }: Simulation) {
    const at = (intern: InternId) => state.interns[intern].position
    const from = (cue: CueName, intern: InternId, gain = 1) => this.#playAt(cue, at(intern), gain, intern)
    const listeners: { [Name in keyof GameEvents]?: (event: GameEvents[Name]) => void } = {
      step: ({ intern, gait, position }) =>
        this.#playAt(
          carpeted.has(state.interns[intern].room) ? 'stepCarpet' : 'stepHard',
          position,
          stepGain[gait],
          intern,
        ),
      swing: ({ intern, heavy }) => from(heavy ? 'swingHeavy' : 'swingLight', intern),
      hit: ({ intern, damage }) => from(damage >= 20 ? 'hitHeavy' : 'hitLight', intern),
      evade: ({ intern }) => from('evade', intern),
      finisher: ({ intern, kind, done }) => {
        // The quiet way sounds while it happens. The loud way sounds when it lands.
        if (kind === 'incapacitate' && !done) from('finishQuiet', intern)
        if (kind === 'kill' && done) from('finishLoud', intern)
      },
      knockout: ({ intern }) => from('bodyFall', intern),
      wake: ({ intern }) => from('breath', intern),
      mood: ({ intern, to }) => {
        if (to === 'confirmed' && this.#spottedIn <= 0 && this.#isBlocked(at(intern)) === false) {
          this.#spottedIn = 8
          this.#engine.play('spotted')
        }
      },
      heal: ({ intern, stage }) => {
        if (stage === 'started') from('healUse', intern)
        else this.#engine.stop('healUse', intern)
        if (stage === 'finished') from('healDone', intern)
      },
      pickup: ({ intern }) => from('pickup', intern),
      // One recording covers the whole time a radio plays, so its later sounds only matter to rivals.
      diversion: ({ position, from: source }) => {
        const radio = source === 'radio' && state.radios?.find(each => distance(each.position, position) < 0.01)
        if (source !== 'radio') this.#playAt('copier', position)
        else if (radio && radio.sounds <= 1) this.#playAt('radio', position)
      },
      door: ({ intern, position, within }) => this.#playAt('doorSlide', position, within > 3 ? 1 : 0.45, intern),
      vault: ({ intern, position, hasLanded }) =>
        this.#playAt(hasLanded ? 'stepHard' : 'evade', position, hasLanded ? 2 : 0.8, intern),
      drop: ({ intern }) => from('pickup', intern, 0.7),
      search: ({ intern, stage }) => stage === 'started' && from('pickup', intern, 0.6),
      warning: () => this.#announce('paWarning'),
      seal: ({ rooms }) => {
        for (const door of doors)
          if (door.between.some(room => rooms.includes(room))) this.#playAt('doorSeal', doorCentre(door), 0.8)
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

  /** Nia's own sounds stay centred. Everyone else's come from where they are, dulled by walls. */
  #playAt(cue: CueName, position: Point, gain = 1, intern?: InternId) {
    if (intern === 'nia') return this.#engine.play(cue, { gain, by: intern })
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
    if (scene === 'opening') this.#engine.play('paChime')
    if (scene === 'memory') this.#engine.play('memoryIn')
    if (before === 'memory') this.#engine.play('memoryOut')
    if (scene === 'result' && state.phase === 'lost') {
      this.#engine.stopEffects()
      this.#engine.play('defeat')
    }
  }

  #setLoops(scene: Scene, state: GameState) {
    const { nia } = state.interns
    const rivals = Object.values(state.interns).filter(intern => intern !== nia && canAct(intern))
    const isLookingNearby = (rival: Intern) =>
      lookingMoods.has(rival.mood) && distance(rival.position, nia.position) < nearbyMetres
    const levels = loopLevels({
      scene,
      room: nia.room,
      isHunted: rivals.some(rival => rival.mood === 'confirmed'),
      isUneasy: state.warning !== undefined || rivals.some(isLookingNearby),
      gas: !state.open.includes(nia.room) ? 1 : state.open.length < 4 ? 0.12 : 0,
    })
    for (const name of Object.keys(levels) as LoopName[]) {
      const before = this.#levels[name] ?? 0
      if (levels[name] !== before) this.#engine.setLoop(name, levels[name], fadeSeconds(name, levels[name] > before))
    }
    this.#levels = levels
  }

  #readNotices(state: GameState) {
    for (const { id, kind, position } of state.notices) {
      if (id <= this.#seenNotice) continue
      this.#seenNotice = id
      if (kind === 'pa' && !this.#hasAnnounced) this.#engine.play('paChime')
      // Other sounds the player can notice have events of their own.
      const exit = kind === 'sound' && position && state.exits?.find(each => distance(position, each.position) < 1)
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

  #breathe({ interns, open }: GameState, seconds: number) {
    this.#breathIn -= seconds
    if (this.#breathIn <= 0 && canAct(interns.nia) && isSeverelyInjured({ ...interns.nia, restedFor: 0 })) {
      this.#breathIn = interns.nia.gait === 'sprint' ? 1.3 : 2.4
      this.#engine.play('breath', { gain: interns.nia.gait === 'still' ? 0.7 : 1 })
    }
    this.#coughIn -= seconds
    if (this.#coughIn > 0) return
    this.#coughIn = 1.7
    for (const intern of Object.values(interns))
      if (canAct(intern) && !open.includes(intern.room)) this.#playAt('cough', intern.position, 1, intern.id)
  }
}

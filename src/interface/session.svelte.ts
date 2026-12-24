import type { Point, OfferChoice, Simulation, StartKind } from '../simulation/types.ts'
import { idleInput, startKinds, tickSeconds, type GameState, type Intern, type InternId, type Input } from '../simulation/types.ts'
import { createSimulation } from '../simulation/simulation.ts'
import type { Look } from '../view/camera.ts'
import { openView, type Stage, type View } from '../view/view.ts'
import { Controls, type Device, type MenuCommand } from './controls.ts'
import { bearing, isInFight, readHud, sideOf, type Hud } from './hud.ts'
import { steerMenu } from './menus.ts'
import { settingsStore } from './settings.ts'
import { exposeTestHook } from './test-hook.ts'
import { Sound } from '../audio/sound.ts'
import type { Loss } from './words.ts'
import { direction, facingOf } from '../simulation/points.ts'
import { hasOffer } from '../story/offer.ts'
import { guardBack } from './back-guard.ts'
import { addCaption, soundSceneOf, splitSpeaker, type Caption } from './moments.ts'
import { lastFightOf } from './last-fight.ts'
import { partingWith, type Parting } from '../story/parting.ts'

const newSeed = () => Math.floor(Math.random() * 2 ** 31)

export type Phase = 'title' | 'opening' | 'playing' | 'paused' | 'memory' | 'ending' | 'result'
export type Panel = 'settings' | 'help'
export type Cue = { id: number; from: Point; until: number }
export type Result =
  | { won: true; way: 'released' | 'escaped'; beside?: InternId; parting?: Parting; minutes: string }
  | { won: false; loss: Loss; minutes: string }

const mostTicksPerFrame = 6
const lessonSeconds = 10

export class Session {
  phase = $state<Phase>('title')
  panel = $state<Panel>()
  device = $state<Device>('keyboard')
  settings = $state({ ...settingsStore.get() })
  view = $state<'opening' | 'ready' | 'failed'>('opening')
  hud = $state.raw<Hud>()
  yaw = $state(0)
  captions = $state.raw<Caption[]>([])
  cue = $state.raw<Cue>()
  isMapLarge = $state(false)
  result = $state.raw<Result>()
  /** The cutscene that is playing, by its name in the story's queue. Its screen draws the picture. */
  scene = $state<string>()
  /** What the player has done, so that each hint leaves once it is learned. */
  learned = $state({ moved: false, quiet: false, radio: false, aimed: false })
  playedFor = $state(0)
  /** Whether the fighting keys are on the screen. They show once, as the first fight begins. */
  teachesFighting = $state(false)
  readonly controls: Controls
  readonly sound = new Sound()
  /** Changes with every new round, so that a restarted screen starts clean. */
  round = $state(0)

  #canvas: HTMLCanvasElement
  #view?: View
  #simulation?: Simulation
  #startKind: StartKind = 'normal'
  #fixedSeed?: number
  /** How long the fighting keys still show, and what the player has already used of them. */
  #fightLesson = { seconds: lessonSeconds, hasStruck: false, hasEvaded: false }
  #owed = 0
  #before = 0
  #seenNotice = -1
  #sceneFinished = false
  /** The starts somebody has played since the page opened. The round behind the title does not count. */
  #played = new Set<StartKind>()
  /** Everyone who traded a blow with Nia this round. */
  #foughtNia = new Set<InternId>()
  /** The blows she took this round. */
  #blows: Parameters<typeof lastFightOf>[0][number][] = []
  #clock = 0
  #guardBack = () => {}
  /** Set once the browser suite steps the time itself. */
  #isStepped = false

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas
    this.controls = new Controls(() => this.settings, {
      onMenu: command => this.#menu(command),
      onPause: () => this.pause(),
      onMap: () => (this.isMapLarge = !this.isMapLarge),
      onDevice: device => (this.device = device),
    })
  }

  /** Follow the page until the returned function is called. */
  open(address: URLSearchParams): () => void {
    const seed = Number.parseInt(address.get('seed') ?? '', 10)
    if (Number.isSafeInteger(seed)) this.#fixedSeed = seed
    this.#prepare('normal')
    const stopListening = this.controls.listen(this.#canvas)
    this.sound.listenForPress(this.settings.volume)
    const stop = new AbortController()
    const options = { signal: stop.signal }
    window.addEventListener('resize', () => this.#view?.resize(), options)
    document.addEventListener('visibilitychange', () => {
      this.sound.setHidden(document.hidden)
      if (document.hidden) this.pause()
    }, options)
    this.#guardBack = guardBack(history, window, () => this.#goBack(), stop.signal)
    if (address.get('test') === '1') this.#exposeForTests()
    void this.#openView(startKinds.find(kind => kind === address.get('start')))
    const frame = (now: number) => {
      request = requestAnimationFrame(frame)
      this.#frame(now)
    }
    let request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      stop.abort()
      stopListening()
      this.sound.dispose()
      this.#view?.dispose()
    }
  }

  /** Width over height of the picture, which a private look may make smaller than the window. */
  get pictureShape() {
    return this.#canvas.clientWidth / this.#canvas.clientHeight
  }

  start(kind: StartKind) {
    if (this.view !== 'ready') return
    this.#prepare(kind)
    this.#played.add(kind)
    this.panel = undefined
    this.sound.start(this.settings.volume)
    this.#guardBack()
    this.phase = 'opening'
  }

  /** The opening plays once per visit to the title. A retry goes straight back in. */
  restart() {
    this.#prepare(this.#startKind)
    this.panel = undefined
    this.sound.start(this.settings.volume)
    this.play()
  }

  play() {
    this.phase = 'playing'
    this.#guardBack()
    this.controls.setMode('play')
    this.controls.lock(this.#canvas)
    this.#canvas.focus({ preventScroll: true })
  }

  pause() {
    this.controls.releaseAll()
    if (this.phase !== 'playing') return
    this.phase = 'paused'
    this.controls.setMode('menu')
  }

  resume() {
    this.panel = undefined
    if (this.phase === 'paused') this.play()
  }

  leave() {
    this.panel = undefined
    this.#prepare('normal')
    this.phase = 'title'
  }

  /** Go on with the round, or straight on to the next scene when one follows. */
  finishScene() {
    if (this.phase !== 'memory') return
    this.#sceneFinished = true
    this.scene = undefined
    this.phase = 'playing'
    // Whoever waits for an answer is in the picture when the round goes on.
    const { offer, interns } = this.state
    if (offer.state === 'open' && offer.terms)
      this.controls.yaw = facingOf(direction(interns.nia.position, interns[offer.terms.offeredBy].position))
    this.#tick(idleInput)
    if (this.phase === 'playing') this.play()
  }

  /** A cutscene in the live rooms. The state it films may differ from the round, which stands still. */
  film(state: GameState, seconds: number, look: Omit<Look, 'yaw' | 'pitch' | 'lessMotion'>) {
    this.#view?.draw(state, seconds, { ...look, yaw: this.controls.yaw, pitch: 0, lessMotion: this.settings.lessMotion })
  }

  /** A cutscene on a set of its own. */
  filmStage(stage: Stage, seconds: number) {
    this.#view?.drawStage(stage, seconds)
  }

  /** The round as it stands, for a scene to film. */
  get state(): GameState {
    return this.#simulation!.state
  }

  finishEnding() {
    this.phase = 'result'
  }

  choose(choice: OfferChoice) {
    this.controls.press(choice, 'panel')
  }

  changed() {
    settingsStore.set($state.snapshot(this.settings))
    this.sound.setVolume(this.settings.volume)
  }

  async #openView(start?: StartKind) {
    try {
      this.#view = await openView(this.#canvas)
      this.#view.resize()
      this.view = 'ready'
      if (start) this.start(start)
    } catch (problem) {
      console.warn('The 3D view did not open.', problem)
      this.view = 'failed'
    }
  }

  #prepare(kind: StartKind) {
    let seed = this.#fixedSeed ?? newSeed()
    // The first round somebody plays of each kind always has the offer. After that, some rounds go by without it.
    while (this.#fixedSeed === undefined && !this.#played.has(kind) && !hasOffer(seed)) seed = newSeed()
    this.#startKind = kind
    this.#simulation = createSimulation(seed, kind)
    this.sound.connect(this.#simulation)
    this.#foughtNia.clear()
    this.#blows = []
    const { state } = this.#simulation
    // A shot is a way to hit back too, and it leaves no attack behind to look at.
    this.#simulation.events.on('shot', ({ intern }) => { if (intern === 'nia') this.#fightLesson.hasStruck = true })
    this.#simulation.events.on('hit', ({ intern, by }) => {
      if (intern === 'nia') this.#blows.push({ by, at: state.now, stamina: state.interns.nia.stamina })
      if (intern === 'nia' || by === 'nia') this.#foughtNia.add(intern === 'nia' ? by : intern)
    })
    this.#owed = 0
    this.#seenNotice = -1
    this.#sceneFinished = false
    this.captions = []
    this.cue = undefined
    this.isMapLarge = false
    this.result = undefined
    this.scene = undefined
    this.playedFor = 0
    this.learned = { moved: false, quiet: false, radio: false, aimed: false }
    this.round += 1
    this.controls.releaseAll()
    this.controls.yaw = this.#simulation.state.interns.nia.facing
    this.controls.pitch = 0
    this.#refresh()
  }

  /** Whether the player is in the middle of something that the page must not leave. */
  #goBack(): boolean {
    const isInScene = this.phase === 'opening' || this.phase === 'memory' || this.phase === 'ending'
    this.pause()
    return isInScene
  }

  #menu(command: MenuCommand) {
    // Start on a gamepad begins the shift that is picked, and the ground floor when neither is.
    if (command === 'start' && this.phase === 'title' && !this.panel && !document.activeElement?.matches('[data-shift]')) return this.start('normal')
    if ((command === 'back' || command === 'start') && this.panel) {
      this.panel = undefined
      return
    }
    if ((command === 'back' || command === 'start') && this.phase === 'paused') return this.resume()
    if (command === 'back' && this.phase === 'opening') return this.play()
    if (command === 'back' && this.phase === 'memory') return this.finishScene()
    if (command === 'back' && this.phase === 'ending') return this.finishEnding()
    steerMenu(command === 'start' ? 'confirm' : command)
  }

  #frame(now: number) {
    const seconds = Math.min(0.25, Math.max(0, (now - this.#before) / 1000))
    this.#before = now
    if (document.hidden || !this.#simulation) return
    this.controls.update(seconds, now)
    if (this.phase === 'playing' && !this.#isStepped) this.#advance(seconds)
    else if (this.phase === 'title' && !this.settings.lessMotion) this.controls.yaw += seconds * 0.04
    this.yaw = this.controls.yaw
    this.sound.update(soundSceneOf(this.phase, this.scene), this.yaw, seconds)
    if (this.phase === 'opening' || this.phase === 'memory' || this.phase === 'ending') return
    const { yaw, pitch } = this.controls
    this.#view?.draw(this.#simulation.state, this.phase === 'paused' ? 0 : seconds, {
      yaw, pitch, lessMotion: this.settings.lessMotion,
    })
  }

  #advance(seconds: number) {
    this.#owed = Math.min(this.#owed + seconds, mostTicksPerFrame * tickSeconds)
    while (this.#owed >= tickSeconds && this.phase === 'playing') {
      this.#owed -= tickSeconds
      this.#tick(this.controls.take())
    }
    this.playedFor += seconds
    this.#clock += seconds
    if (this.phase === 'playing') this.#refresh()
  }

  #tick(input: Input) {
    const simulation = this.#simulation!
    // One press starts the way out for players who tap. The rules stop it when Nia moves.
    const isForcing = this.settings.gaitButtons === 'tap' && simulation.state.interns.nia.exitProgress !== undefined
    simulation.step({ ...input, action: input.action || isForcing, sceneFinished: this.#sceneFinished })
    this.#sceneFinished = false
    const { state } = simulation
    if (this.teachesFighting) this.#continueLesson(state.interns.nia)
    if (Math.hypot(input.move.x, input.move.z) > 0.3) this.learned.moved = true
    if (input.quiet) this.learned.quiet = true
    if (input.place) this.learned.radio = true
    if (state.interns.nia.isAiming) this.learned.aimed = true
    this.#readNotices(state)
    if (state.phase !== 'playing') this.#finish(state)
    else if (state.scenes.playing) {
      this.scene = state.scenes.playing
      // The scene says its own lines.
      this.captions = this.captions.filter(({ kind }) => kind !== 'speech')
      this.#stopFor('memory')
    }
  }

  /** The lesson ends once the player has struck and evaded, or has had time to read it. */
  #continueLesson({ attack, evadingUntil }: Intern) {
    const lesson = this.#fightLesson
    lesson.seconds -= tickSeconds
    // A press that did nothing, because she was too tired, teaches nothing.
    lesson.hasStruck ||= attack !== undefined
    lesson.hasEvaded ||= evadingUntil !== undefined
    if (lesson.hasStruck && lesson.hasEvaded) lesson.seconds = 0
  }

  #stopFor(phase: Phase) {
    this.phase = phase
    this.controls.setMode('menu')
    this.#refresh()
  }

  #finish(state: GameState) {
    const minutes = `${Math.floor(state.now / 60)} min ${Math.floor(state.now % 60)} s`
    if (state.phase === 'won') {
      const others = Object.values(state.interns).filter(intern => intern.id !== 'nia')
      const way = state.interns.nia.outcome === 'escaped' ? 'escaped' : 'released'
      const beside = way === 'released' ? others.find(intern => intern.outcome === 'released')?.id : undefined
      const parting = beside && partingWith(state, beside, this.#foughtNia.has(beside))
      this.result = { won: true, way, beside, parting, minutes }
      this.#stopFor('ending')
      return
    }
    const placesWentTo = Object.values(state.interns).filter(({ outcome }) => outcome === 'released' || outcome === 'escaped').map(({ id }) => id)
    this.result = { won: false, loss: { cause: state.lostTo ?? 'fight', endedBy: state.interns.nia.endedBy, placesWentTo, wasInLastRoom: state.open.includes(state.interns.nia.room), fight: lastFightOf(this.#blows) }, minutes }
    this.#stopFor('result')
  }

  #refresh() {
    const hadOffer = this.hud?.offer !== undefined
    this.hud = readHud(this.#simulation!.state)
    const { offer, demand, knockedOutFor } = this.hud
    this.teachesFighting = this.#fightLesson.seconds > 0 && isInFight(this.hud) && !offer && !demand && knockedOutFor === undefined
    // The large plan would cover the answers.
    if (this.hud.offer && !hadOffer) this.isMapLarge = false
    this.controls.isChoosing = this.hud.offer !== undefined
    this.captions = this.captions.filter(caption => caption.until > this.#clock)
    if (this.cue && this.cue.until <= this.#clock) this.cue = undefined
  }

  #readNotices(state: GameState) {
    for (const notice of state.notices) {
      if (notice.id <= this.#seenNotice) continue
      this.#seenNotice = notice.id
      if (!notice.text) continue
      const { speaker: named, line } = splitSpeaker(notice.text)
      let text = line
      const until = this.#clock + Math.min(9, 2.4 + text.length * 0.06)
      if (notice.position) this.cue = { id: notice.id, from: { ...notice.position }, until: this.#clock + 2.6 }
      if (notice.position && notice.kind === 'sound') {
        const degrees = bearing(state.interns.nia.position, notice.position, this.controls.yaw)
        text = `${text.replace(/\.$/, '')}, ${sideOf(degrees)}`
      }
      const speaker = named ?? (notice.kind === 'pa' ? 'PA' : undefined)
      this.captions = addCaption(this.captions, { id: notice.id, kind: notice.kind, speaker, text, until }, this.settings.captions)
    }
  }

  #exposeForTests() {
    exposeTestHook({
      phase: () => this.phase,
      state: () => this.#simulation!.state,
      run: ticks => {
        this.#isStepped = true
        for (let tick = 0; tick < ticks && this.phase === 'playing'; tick++) {
          this.#tick(this.controls.take())
          this.playedFor += tickSeconds
          this.#clock += tickSeconds
        }
        if (this.phase === 'playing') this.#refresh()
      },
      start: kind => {
        if (this.view !== 'ready') throw new Error('The 3D view is not ready yet. Wait for the start button.')
        this.#isStepped = true
        this.start(kind)
        this.play()
      },
    })
  }
}

import { expect, test as base, type Page } from '@playwright/test'
import { isInFight, readHud } from '../../src/interface/hud.ts'
import type { TestHook } from '../../src/interface/test-hook.ts'
import { roomIds, roomNames, type RoomId } from '../../src/office/office.ts'
import { direction, distance } from '../../src/simulation/points.ts'
import { createSimulation } from '../../src/simulation/simulation.ts'
import { idleInput, type Point, type StartKind } from '../../src/simulation/types.ts'
import { keysTowards, nextPoint, roomMiddles } from './walking.ts'

export type Snapshot = ReturnType<TestHook['snapshot']>

/** What the player reads and presses. When the interface changes a word, change it here. */
export const words = {
  start: 'Start your shift',
  startLong: 'Start a long shift',
  getUp: 'Get up',
  tryAgain: 'Try again',
  skipScene: 'Skip scene',
  next: 'Next',
  goTo: 'Go to ',
  shutIn: 'The doors are shut and the gas is in. There is no way out.',
  defeat: 'Your internship has ended',
  gasDefeat: 'You were in a closed room when the gas filled it.',
  signed: 'Return offer signed',
  endingButtons: ['Open the envelope', 'Sign the offer', 'Take your copy and leave'],
  regions: { status: 'Status', warning: 'Lockout warning', captions: 'Captions', offer: 'Celeste wants your word' },
  memory: {
    blame: 'Priya lost it', blameReply: 'I did not see Priya lose it.', truth: 'Cause unknown',
    message: 'Can I give away my shift next Saturday', send: 'Send it',
  },
} as const

const hookName = '__internshipTest'
/** One steering decision for each of these, about as often as a person corrects their course. */
const stepMilliseconds = 100

/** Rivals move before the first warning, so where Nia waits only closes with some seeds. Find the first. */
export function seedWhereNiaMustLeave(kind: StartKind): number {
  for (let seed = 1; seed <= 100; seed++) {
    const { state, step } = createSimulation(seed, kind)
    while (!state.warning && state.phase === 'playing') step(idleInput)
    if (state.warning?.closing.includes(state.interns.nia.room)) return seed
  }
  throw new Error(`Nia's room never closes first from ${kind}.`)
}

/** Now and then, a Nia who never moves outlasts everybody. Find the first round that she loses that way. */
export function seedWhereStayingLoses(kind: StartKind): number {
  for (let seed = 1; seed <= 20; seed++) {
    const { state, step } = createSimulation(seed, kind)
    while (state.phase === 'playing') step({ ...idleInput, sceneFinished: true })
    if (state.phase === 'lost') return seed
  }
  throw new Error(`Nia never loses by staying from ${kind}.`)
}

/** Evade every fifth of a second until she is too tired to. Returns whether somebody is still fighting her then. */
function isFoughtUntilTired({ state, step }: ReturnType<typeof createSimulation>): boolean {
  for (let taps = 0; taps < 30; taps++) {
    for (let tick = 0; tick < 12; tick++) step({ ...idleInput, evade: tick === 0 })
    if (state.notices.some(({ text }) => text.startsWith('You are too tired to evade.'))) return isInFight(readHud(state))
  }
  return false
}

/** Find a round in which somebody fights a Nia who stands still, before any scene plays. It can go on until evading has tired her. */
export function roundWithAFight({ untilTired = false } = {}): { seed: number; at: number } {
  for (let seed = 1; seed <= 100; seed++) {
    const round = createSimulation(seed, 'normal')
    const { state, step } = round
    while (state.phase === 'playing' && !state.scenes.playing && state.now < 120) {
      step(idleInput)
      const hud = readHud(state)
      if (!isInFight(hud) || hud.demand || hud.offer || hud.knockedOutFor) continue
      const at = state.now
      if (!untilTired || isFoughtUntilTired(round)) return { seed, at }
      break
    }
  }
  throw new Error('Nobody fights a Nia who stands still.')
}

/** Find a round in which Nia stands still, can offer somebody a deal, and is told yes. */
export function roundWithADeal(): { seed: number; at: number } {
  for (let seed = 1; seed <= 100; seed++) {
    const { state, step } = createSimulation(seed, 'normal')
    for (let shownFor = 0; state.phase === 'playing' && !state.scenes.playing && shownFor < 30;) {
      step(idleInput)
      shownFor = state.prompt?.label === 'Deal' ? shownFor + 1 : 0
    }
    if (state.prompt?.label !== 'Deal' || state.phase !== 'playing' || state.scenes.playing) continue
    const at = state.now
    for (let tick = 0; tick < 6; tick++) step({ ...idleInput, action: true })
    if (state.notices.some(({ text }) => text.startsWith('You and ') && text.includes('have a truce'))) return { seed, at }
  }
  throw new Error('Nobody agrees to a deal with a Nia who stands still.')
}

/** Plays through the real keys and buttons. The hook only reads the state, steps time and picks a start. */
export class Game {
  readonly page: Page
  #held = new Set<string>()

  constructor(page: Page) {
    this.page = page
  }

  /** Open the title with the clock already in the test's hands, so a slow browser cannot change the round. */
  async open(seed = 7) {
    await this.page.goto(`/?test=1&seed=${seed}`)
    await expect(this.page.getByRole('button', { name: words.start })).toBeEnabled()
    await this.advance(0)
  }

  async start(seed = 7): Promise<Snapshot> {
    await this.open(seed)
    await this.page.getByRole('button', { name: words.start }).click()
    await this.page.getByRole('button', { name: words.getUp }).click()
    // Getting up is a film of its own.
    await this.skipScene()
    return this.snapshot()
  }

  async startFrom(kind: StartKind, seed = 7): Promise<Snapshot> {
    await this.open(seed)
    return this.load(kind)
  }

  async load(kind: StartKind): Promise<Snapshot> {
    await this.page.evaluate(([hook, name]) => {
      (window as unknown as Record<string, TestHook>)[hook]!.loadFixture(name)
    }, [hookName, kind] as const)
    return this.snapshot()
  }

  snapshot(): Promise<Snapshot> {
    return this.page.evaluate(hook => (window as unknown as Record<string, TestHook>)[hook]!.snapshot(), hookName)
  }

  advance(milliseconds: number): Promise<Snapshot> {
    return this.page.evaluate(([name, amount]) => {
      const hook = (window as unknown as Record<string, TestHook>)[name]!
      hook.advance(amount)
      return hook.snapshot()
    }, [hookName, milliseconds] as const)
  }

  /** Jump to a moment on the round clock, in seconds. */
  async advanceTo(moment: number): Promise<Snapshot> {
    const { now } = await this.snapshot()
    return this.advance(Math.max(0, moment - now) * 1000)
  }

  /** Let round time pass until something is true. The limit is in round seconds. Longer steps make a long wait quicker. */
  async advanceUntil(isDone: (state: Snapshot) => boolean, limit: number, step = stepMilliseconds): Promise<Snapshot> {
    let state = await this.snapshot()
    const end = state.now + limit
    while (!isDone(state)) {
      if (state.now >= end || state.screen !== 'playing')
        throw new Error(`It did not happen in ${limit} s. The round is at ${state.now.toFixed(1)} s on the ${state.screen} screen.`)
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      state = await this.advance(step)
    }
    return state
  }

  /** Walk around the furniture to a place. Returns early if the round ends. */
  async walkTo(goal: Point, isDone: (state: Snapshot) => boolean = () => false): Promise<Snapshot> {
    let state = await this.snapshot()
    const end = state.now + 60
    while (state.screen === 'playing' && !isDone(state) && distance(state.interns.nia.position, goal) > 0.4) {
      if (state.now >= end) throw new Error(`Nia did not get there in 60 s. She stopped at ${JSON.stringify(state.interns.nia.position)}.`)
      const next = nextPoint(state.interns.nia.position, goal, state.open)
      if (!next) throw new Error('There is no open way there.')
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      await this.hold(keysTowards(direction(state.interns.nia.position, next)))
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      state = await this.advance(stepMilliseconds)
    }
    await this.hold([])
    return state
  }

  walkInto(room: RoomId): Promise<Snapshot> {
    return this.walkTo(roomMiddles[room]!, state => state.interns.nia.room === room)
  }

  /** Press and release keys until exactly these are down. */
  async hold(wanted: readonly string[]) {
    const { keyboard } = this.page
    const extra = [...this.#held].filter(key => !wanted.includes(key))
    const missing = wanted.filter(key => !this.#held.has(key))
    this.#held = new Set(wanted)
    await Promise.all([...extra.map(key => keyboard.up(key)), ...missing.map(key => keyboard.down(key))])
  }

  /** Press the named buttons one after another. */
  async pressAll(names: readonly string[]) {
    for (const name of names)
      // oxlint-disable-next-line no-await-in-loop -- Each button appears after the one before it.
      await this.page.getByRole('button', { name }).click()
  }

  /** Go through a film with Next until each named thing can be pressed, and press it. */
  async playFilm(names: readonly string[]) {
    const next = this.page.getByRole('button', { name: words.next, exact: true })
    for (const name of names) {
      const thing = this.page.getByRole('button', { name })
      // oxlint-disable no-await-in-loop -- Each thing appears after the one before it.
      for (let beats = 0; beats < 12; beats++) {
        await expect(thing.or(next).first()).toBeVisible()
        if (await thing.isVisible()) break
        await next.click()
      }
      await thing.click()
      // oxlint-enable no-await-in-loop
    }
  }

  async skipScene() {
    await this.page.getByRole('button', { name: words.skipScene }).click()
  }

  /** Skip every film that plays now, one after another. */
  async skipScenes() {
    // oxlint-disable-next-line no-await-in-loop -- The next film only opens after the one before it.
    while ((await this.snapshot()).screen === 'memory') await this.skipScene()
  }

  get warning() {
    return this.page.getByRole('region', { name: words.regions.warning })
  }

  /** The room the screen tells the player to go to. */
  async roomOnScreen(): Promise<RoomId> {
    const text = await this.warning.getByText(words.goTo).innerText()
    const room = roomIds.find(id => text.includes(roomNames[id]))
    if (!room) throw new Error(`The warning names no known room: ${text}`)
    return room
  }
}

/** Every test also fails on an error in the page or its console. */
export const test = base.extend<{ game: Game; pageErrors: string[] }>({
  pageErrors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => message.type() === 'error' && errors.push(message.text()))
    await use(errors)
    expect(errors).toEqual([])
  }, { auto: true }],
  game: async ({ page }, use) => use(new Game(page)),
})

export { expect }

import { expect, test as base, type Locator, type Page } from '@playwright/test'
import type { TestHook } from '../../src/interface/test-hook.ts'
import { roomIds, roomNames, type RoomId } from '../../src/office/office.ts'
import { findPath } from '../../src/simulation/navigation.ts'
import { direction, distance } from '../../src/simulation/points.ts'
import { createSimulation } from '../../src/simulation/simulation.ts'
import { idleInput, type Point, type StartKind } from '../../src/simulation/types.ts'
import { keysTowards, roomMiddles, yawAfterScene } from './walking.ts'

export type Snapshot = ReturnType<TestHook['snapshot']>

/** What the player reads and presses. When the interface changes a word, change it here. */
export const words = {
  start: 'Start your shift',
  getUp: 'Get up',
  tryAgain: 'Try again',
  next: 'Next',
  skipScene: 'Skip scene',
  goTo: 'Go to ',
  gas: 'The doors are shut and the gas is in. There is no way out.',
  defeat: 'Your internship has ended',
  gasDefeat: 'You were in a closed room when the gas filled it.',
  signed: 'Return offer signed',
  endingButtons: ['Open the envelope', 'Sign the offer', 'Take your copy and leave'],
  regions: { status: 'Status', warning: 'Lockout warning', offer: 'Celeste wants your word' },
  offerLine: "Say you saw it happen, and it's yours.",
  memory: {
    task: 'Read every line of the handoff log.', blame: 'Priya lost it', blameReply: 'I did not see Priya lose it.',
    truth: 'Cause unknown', message: 'Can I give away my shift next Saturday', send: 'Send it',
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

/** Plays through the real keys and buttons. The hook only reads the state, steps time and picks a start. */
export class Game {
  readonly page: Page
  #held = new Set<string>()
  /** Where the camera looks. */
  #yaw = 0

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
    await this.page.getByRole('button', { name: words.skipScene }).click()
    const state = await this.snapshot()
    this.#yaw = state.interns.nia.facing
    return state
  }

  async startFrom(kind: StartKind, seed = 7): Promise<Snapshot> {
    await this.open(seed)
    return this.load(kind)
  }

  async load(kind: StartKind): Promise<Snapshot> {
    await this.page.evaluate(([hook, name]) => {
      (window as unknown as Record<string, TestHook>)[hook]!.loadFixture(name)
    }, [hookName, kind] as const)
    const state = await this.snapshot()
    this.#yaw = state.interns.nia.facing
    return state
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

  /** Let round time pass until something is true, and skip the scenes on the way. The limit is in round seconds. Longer steps make a long wait quicker. */
  async advanceUntil(isDone: (state: Snapshot) => boolean, limit: number, step = stepMilliseconds): Promise<Snapshot> {
    let state = await this.snapshot()
    const end = state.now + limit
    while (!isDone(state)) {
      if (state.now >= end || !['playing', 'memory'].includes(state.screen))
        throw new Error(`It did not happen in ${limit} s. The round is at ${state.now.toFixed(1)} s on the ${state.screen} screen.`)
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      state = state.screen === 'memory' ? await this.skipScene() : await this.advance(step)
    }
    return state
  }

  /** Walk around the furniture to a place. Returns early if the round ends. */
  async walkTo(goal: Point, isDone: (state: Snapshot) => boolean = () => false): Promise<Snapshot> {
    let state = await this.snapshot()
    const end = state.now + 60
    while (state.screen === 'playing' && !isDone(state) && distance(state.interns.nia.position, goal) > 0.4) {
      if (state.now >= end) throw new Error(`Nia did not get there in 60 s. She stopped at ${JSON.stringify(state.interns.nia.position)}.`)
      const next = findPath(state.interns.nia.position, goal, state.open)?.[0]
      if (!next) throw new Error('There is no open way there.')
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      await this.hold(keysTowards(direction(state.interns.nia.position, next), this.#yaw))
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

  /** Skip the scene that plays. Another may follow at once. */
  async skipScene(): Promise<Snapshot> {
    // The game lets go of every key when a scene opens.
    await this.hold([])
    this.#yaw = yawAfterScene(await this.snapshot(), this.#yaw)
    await this.page.getByRole('button', { name: words.skipScene }).click()
    return this.snapshot()
  }

  async skipScenes(): Promise<Snapshot> {
    let state = await this.snapshot()
    // oxlint-disable-next-line no-await-in-loop -- Each scene follows the one before it.
    while (state.screen === 'memory') state = await this.skipScene()
    return state
  }

  /** Scenes run in real time. Press Next, as an impatient player does, until something is on screen. */
  async watchUntil(isShown: Locator) {
    const next = this.page.getByRole('button', { name: words.next, exact: true })
    await expect(async () => {
      if (!await isShown.isVisible()) await next.click({ timeout: 500 }).catch(() => {})
      await expect(isShown).toBeVisible({ timeout: 100 })
    }).toPass({ timeout: 40_000, intervals: [50] })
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

import { expect, test as base, type Page } from '@playwright/test'
import type { TestHook } from '../../src/interface/test-hook.ts'
import { roomIds, roomNames, type RoomId } from '../../src/office/office.ts'
import { findPath } from '../../src/simulation/navigation.ts'
import { direction, distance } from '../../src/simulation/points.ts'
import type { Point, StartKind } from '../../src/simulation/types.ts'

export type Snapshot = ReturnType<TestHook['snapshot']>

const hookName = '__internshipTest'
/** One steering decision for each of these, about as often as a person corrects their course. */
const stepMilliseconds = 100
const roomMiddles: Partial<Record<RoomId, Point>> = {
  G1: { x: 7, z: 6 }, G2: { x: 20, z: 6 }, G3: { x: 7, z: 18 }, G4: { x: 20, z: 18 },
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
    await expect(this.page.getByRole('button', { name: 'Start your shift' })).toBeEnabled()
    await this.advance(0)
  }

  async start(seed = 7): Promise<Snapshot> {
    await this.open(seed)
    await this.page.getByRole('button', { name: 'Start your shift' }).click()
    await this.page.getByRole('button', { name: 'Get up' }).click()
    return this.snapshot()
  }

  async startFrom(kind: StartKind, seed = 7): Promise<Snapshot> {
    await this.open(seed)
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

  /** Let round time pass until something is true. The limit is in round seconds. */
  async advanceUntil(isDone: (state: Snapshot) => boolean, limit: number): Promise<Snapshot> {
    let state = await this.snapshot()
    const end = state.now + limit
    while (!isDone(state)) {
      if (state.now >= end || state.screen !== 'playing')
        throw new Error(`It did not happen in ${limit} s. The round is at ${state.now.toFixed(1)} s on the ${state.screen} screen.`)
      // oxlint-disable-next-line no-await-in-loop -- Each step depends on the one before it.
      state = await this.advance(stepMilliseconds)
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

  get warning() {
    return this.page.getByRole('status', { name: 'Lockout warning' })
  }

  /** The room the screen tells the player to go to. */
  async roomOnScreen(): Promise<RoomId> {
    const text = await this.warning.getByText(/^Go to /).innerText()
    const room = roomIds.find(id => text === `Go to ${roomNames[id]}`)
    if (!room) throw new Error(`The warning names no known room: ${text}`)
    return room
  }
}

/** The camera starts looking along +Z, where right is -X. These tests never turn it. */
function keysTowards({ x, z }: Point): string[] {
  const keys: string[] = []
  if (z > 0.38) keys.push('KeyW')
  if (z < -0.38) keys.push('KeyS')
  if (x < -0.38) keys.push('KeyD')
  if (x > 0.38) keys.push('KeyA')
  return keys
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

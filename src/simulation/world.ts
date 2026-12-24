import type { Emitter } from 'mitt'
import type { Random } from './random.ts'
import type { GameEvents, GameState, Input, Intern, Notice } from './types.ts'

/** What every system works on. A system changes the state in place and never reads the clock or Math.random. */
export type World = { state: GameState; random: Random; events: Emitter<GameEvents> }
export type System = (world: World, input: Input, seconds: number) => void

export function notify(world: World, notice: Omit<Notice, 'id' | 'at'>): void {
  const { notices, now } = world.state
  notices.push({ ...notice, id: (notices.at(-1)?.id ?? 0) + 1, at: now })
  // The screens read new notices every tick, so only recent ones need to stay.
  if (notices.length > 40) notices.shift()
}

export const isKnockedOut = (intern: Intern) => intern.knockedOutUntil !== undefined
export const canAct = (intern: Intern) => !intern.outcome && !isKnockedOut(intern)
export const internsOf = (world: World) => Object.values(world.state.interns)
export const activeInterns = (world: World) => internsOf(world).filter(intern => !intern.outcome)

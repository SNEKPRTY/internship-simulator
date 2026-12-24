import type { GameState, Input, Prompt } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'

/** The action button now and one tick ago, with what it offered then. */
type Button = { isHeld: boolean; wasHeld: boolean; offered?: string; wasOffered?: string }
const buttons = new WeakMap<GameState, Button>()

/** Call once at the start of a tick, before anything offers an action. */
export function startActions({ state }: World, { action }: Input): void {
  const before = buttons.get(state)
  buttons.set(state, { isHeld: action, wasHeld: before?.isHeld ?? true, wasOffered: before?.offered })
}

/**
 * Show what the button would do, unless something more urgent already did. Returns true for a new press of what the
 * screen was already showing, so holding on after one thing never sets off the next.
 */
export function offerAction({ state }: World, prompt: Prompt, thing = ''): boolean {
  const button = buttons.get(state)
  if (state.prompt || !button) return false
  const offer = `${prompt.action} ${thing || prompt.text}`
  button.offered = offer
  state.prompt = prompt
  return button.isHeld && !button.wasHeld && button.wasOffered === offer
}

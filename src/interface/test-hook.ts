import type { Phase } from './session.svelte.ts'
import { startKinds, tickSeconds, type GameState, type StartKind } from '../simulation/types.ts'

type Hands = {
  phase(): Phase
  state(): GameState
  /** Stop following real time, then run this many fixed ticks with the keys that are held. */
  run(ticks: number): void
  /** Also stops real time, so the start waits for the first advance. */
  start(kind: StartKind): void
}

/** For the browser suite, and only with ?test=1. It reads, steps time and picks a start. It never sets a result. */
export function exposeTestHook(hands: Hands) {
  const hook = {
    starts: startKinds,
    snapshot: () => structuredClone({ screen: hands.phase(), ...hands.state() }),
    advance: (milliseconds: number) => hands.run(Math.round(milliseconds / 1000 / tickSeconds)),
    loadFixture(name: StartKind) {
      if (!startKinds.includes(name)) throw new Error(`Unknown fixture ${name}.`)
      hands.start(name)
    },
  }
  Object.assign(window, { __internshipTest: hook })
  return hook
}
export type TestHook = ReturnType<typeof exposeTestHook>

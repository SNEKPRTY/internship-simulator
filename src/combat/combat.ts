import type { System } from '../simulation/world.ts'

/** Stand-in: nobody fights yet. The combat piece owns strikes, evades, knockouts and lasting incapacitation. */
export const stepCombat: System = () => undefined

export type Gait = 'still' | 'quiet' | 'walk' | 'sprint'
export type Body = { health: number; stamina: number; restedFor: number }

export const movementRules = {
  severeBelow: 35,
  metresPerSecond: { still: 0, quiet: 1.7, walk: 3, sprint: 5.4 },
  heardWithinMetres: { still: 0, quiet: 2, walk: 6, sprint: 14 },
  severeSpeed: 0.7,
  severeNoise: 1.6,
  sprintCostPerSecond: 22,
  /** Needed to start a sprint, so an empty pool does not flicker between gaits. */
  sprintStartsAt: 10,
  recoveryPerSecond: 16,
  recoveryDelay: 1.2,
} as const

export const isSeverelyInjured = (body: Body) => body.health < movementRules.severeBelow

/** One step of movement. An empty sprint drops back to a walk. */
export function move(body: Body, wanted: Gait, seconds: number) {
  const needed = body.restedFor > 0 ? movementRules.sprintStartsAt : 0
  const gait: Gait = wanted === 'sprint' && body.stamina <= needed ? 'walk' : wanted
  const sprinting = gait === 'sprint'
  const restedFor = sprinting ? 0 : body.restedFor + seconds
  const change = sprinting
    ? -movementRules.sprintCostPerSecond
    : restedFor > movementRules.recoveryDelay ? movementRules.recoveryPerSecond : 0
  const severe = isSeverelyInjured(body)
  return {
    body: { ...body, restedFor, stamina: Math.min(100, Math.max(0, body.stamina + change * seconds)) },
    gait,
    metres: movementRules.metresPerSecond[gait] * (severe ? movementRules.severeSpeed : 1) * seconds,
    heardWithin: movementRules.heardWithinMetres[gait] * (severe ? movementRules.severeNoise : 1),
  }
}

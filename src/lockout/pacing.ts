export type Contraction = {
  /** When the warning comes on the round clock. */
  at: number
  /** How many rooms stay open. */
  keep: number
  /** Seconds from the warning to the seal. */
  lead: number
}
export type Pacing = {
  contractions: readonly [Contraction, ...Contraction[]]
  /** How long the last safe pocket stands still and how long it takes to close. */
  pocket: { waitSeconds: number; shrinkSeconds: number }
}

/** One floor plays a short round. Its last room empties at under 0.3 metres a second, so even a severely injured intern keeps ahead quietly. */
export const oneFloor: Pacing = {
  contractions: [{ at: 60, keep: 3, lead: 30 }, { at: 150, keep: 2, lead: 30 }, { at: 240, keep: 1, lead: 30 }],
  pocket: { waitSeconds: 20, shrinkSeconds: 60 },
}
/** Three floors play the full round from the design, 35 to 50 minutes when nobody ends it early. */
export const threeFloors: Pacing = {
  contractions: [
    { at: 7 * 60, keep: 10, lead: 40 },
    { at: 14 * 60, keep: 8, lead: 60 },
    { at: 21 * 60, keep: 6, lead: 60 },
    { at: 28 * 60, keep: 3, lead: 75 },
    { at: 34 * 60, keep: 1, lead: 60 },
  ],
  pocket: { waitSeconds: 45, shrinkSeconds: 180 },
}

/** Playtests set the final times. */
export function pacingFor(rooms: number): Pacing {
  if (rooms === 4) return oneFloor
  if (rooms === 12) return threeFloors
  throw new Error(`No lockout pacing for ${rooms} rooms.`)
}

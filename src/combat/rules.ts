/** Every number in a fight. These are first guesses for playtests. Seconds, metres and points of health or stamina. */
export const combatRules = {
  /** `landsAfter` is the wind-up. The attacker cannot do anything else until `seconds` have passed. */
  light: { damage: 14, stamina: 0, reach: 1.6, landsAfter: 0.4, seconds: 0.75, staggers: 0.25 },
  heavy: { damage: 34, stamina: 30, reach: 1.9, landsAfter: 0.55, seconds: 1.15, staggers: 0.5 },
  /** After `quick` light attacks with no pause of `endsAfter` seconds, each one takes `pace` times as long to recover from. */
  chain: { quick: 2, endsAfter: 0.5, pace: 1.8 },
  /** After any stagger, light hits hurt but do not stagger again for this long. So tapping cannot hold anybody still. */
  steadyFor: 1,
  /** `recovery` follows the jump. Aaron's is shorter once he is out of the reach of somebody who was close. */
  evade: { stamina: 22, metres: 2.4, seconds: 0.4, recovery: 0.25, aaronsRecovery: 0.05 },
  /** Health is `wakesWith` from the moment of the knockout. */
  knockout: { seconds: 20, wakesWith: 25 },
  /** `heardWithin` applies when a finisher starts and again when it is done. */
  finishers: {
    reach: 1.5,
    incapacitate: { seconds: 5, heardWithin: 2.5 },
    kill: { seconds: 2, heardWithin: 16 },
  },
  surrender: {
    /** How close the other person has to be and stay. */
    within: 4,
    /** How long somebody keeps their hands up without an answer. */
    waits: 6,
    /** Whoever they yield to cannot refuse by accident, with a strike that was already on its way. */
    stopsBlowsFor: 0.6,
    /** Nia can surrender this long after a blow, and not again for a while. */
    offeredFor: 10,
    restsFor: 8,
    /** For this long after a blow, yielding comes before forcing an exit, which the next blow would undo anyway. */
    beforeExitsFor: 3,
    /** A tap while she reels or swings still counts for this long. */
    pressLasts: 0.8,
    /** A press this soon after the words appear was meant for whatever they replaced. */
    readFor: 0.25,
  },
  /** How far away a blow that lands is heard. */
  hitHeardWithin: 9,
} as const

export type FinisherKind = 'incapacitate' | 'kill'

/** Every number in a fight. These are first guesses for playtests. Seconds, metres and points of health or stamina. */
export const combatRules = {
  /** `landsAfter` is the wind-up. The attacker cannot do anything else until `seconds` have passed. */
  /** Yara is free again this long after a light attack lands. Her misses recover like anybody's. */
  light: { yarasRecovery: 0.12, damage: 14, stamina: 0, reach: 1.6, landsAfter: 0.4, seconds: 0.75, staggers: 0.25 },
  heavy: { damage: 34, stamina: 30, reach: 1.9, landsAfter: 0.55, seconds: 1.15, staggers: 0.5 },
  /** After `quick` light attacks with no pause of `endsAfter` seconds, each one takes `pace` times as long to recover from. */
  chain: { quick: 2, endsAfter: 0.5, pace: 1.8 },
  /** Two people this close touch. A strike reaches them on any side, and beside the attacker when it lands. */
  touching: 0.9,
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
  /** What a weapon in the hand changes about the two attacks. The stapler is quick and the umbrella is long. */
  weapons: {
    stapler: {
      light: { damage: 16, reach: 1.45, landsAfter: 0.28, seconds: 0.55 },
      heavy: { damage: 34, reach: 1.7, landsAfter: 0.42, seconds: 0.85 },
    },
    umbrella: {
      light: { damage: 16, reach: 2.3, landsAfter: 0.52, seconds: 1 },
      heavy: { damage: 38, reach: 2.6, landsAfter: 0.72, seconds: 1.5 },
    },
  },
  pistol: {
    damage: 65, range: 16, capacity: 3, staggers: 0.6,
    secondsBetweenShots: 0.55, reloadSeconds: 1.8, heardWithin: 40,
    /** How far beside the line a body is still hit. */
    halfWidth: 0.42,
    /** The player shoots along the camera, which looks over the shoulder. The camera uses the same number. */
    shoulder: 0.45,
  },
  surrender: {
    /** How close the other person has to be and stay. */
    within: 4,
    /** How long somebody keeps their hands up without an answer. */
    waits: 6,
    /** Whoever they yield to cannot refuse by accident, with a strike that was already on its way. */
    stopsBlowsFor: 0.6,
    /** Nobody else hurts them for this long, and nobody at all for as long after they are let go, unless they strike. */
    grace: 2,
    /** Whoever hears a no has this long before anybody's blow lands. */
    graceAfterNo: 1.2,
    /** Nia can surrender this long after a blow, and not again for a while. */
    offeredFor: 10,
    restsFor: 8,
    /** For this long after a blow, yielding comes before forcing an exit, which the next blow would undo anyway. */
    beforeExitsFor: 3,
    /** A tap while she reels or swings still counts for this long. */
    pressLasts: 0.8,
    /** A press this soon after the button did something else was meant for that. */
    readFor: 0.25,
  },
  /** How far away a blow that lands is heard. */
  hitHeardWithin: 9,
} as const

export type FinisherKind = 'incapacitate' | 'kill'

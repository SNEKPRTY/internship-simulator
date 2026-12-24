import type { InternId } from '../simulation/types.ts'

export type RivalId = Exclude<InternId, 'nia'>
export type Line = 'noticed' | 'heard' | 'fight'

export type Temperament = {
  /**
   * What they do about somebody they meet.
   * An opportunist waits for an edge, an avoider keeps away, and a neighbour leaves people alone.
   */
  attitude: 'opportunist' | 'avoider' | 'neighbour'
  /** Stretches how far they hear. */
  ear: number
  /** Seconds of clear sight at middle distance before they are sure. */
  noticesIn: number
  /** Seconds they listen before they act on a cue. */
  pause: number
  investigates: boolean
  searchSeconds: number
  /** The shortest and longest stop between walks. */
  lingers: readonly [number, number]
  /** Spare seconds they keep when they leave a closing room. */
  leavesWith: number
  wantsHealBelow: number
  usesHealBelow: number
  retreatsBelow: number
  secondsBetweenStrikes: number
  /** How long they run after somebody without getting in reach. */
  chaseSeconds: number
  heavyShare: number
  evadeShare: number
  /** Whether they end the round for somebody knocked out once two rooms are left. The others wait for the very end. */
  finishesEarly: boolean
  /** How likely a hidden exit tempts them when they first find one. Otherwise they stay and play for the release. */
  temptedShare: number
  /** Somebody tempted leaves once two rooms are left, or as soon as they are hurt this badly. */
  leavesBelow: number
  lines: Record<Line, readonly string[]>
}

export const temperaments: Record<RivalId, Temperament> = {
  // Ruthless. She looks for leverage, takes supplies first and strikes when the odds suit her.
  celeste: {
    attitude: 'opportunist', ear: 1, noticesIn: 0.7, pause: 0.6, investigates: true, searchSeconds: 12,
    lingers: [2, 4], leavesWith: 6, wantsHealBelow: 101, usesHealBelow: 45, retreatsBelow: 25,
    secondsBetweenStrikes: 1.7, chaseSeconds: 7, heavyShare: 0.4, evadeShare: 0.35, finishesEarly: true, temptedShare: 0.25, leavesBelow: 45,
    lines: {
      noticed: ['Celeste: I see you. Let’s not waste time.', 'Celeste: There you are.'],
      heard: ['Celeste: Who’s there?', 'Celeste: I heard that.', 'Celeste: Come out. We can talk terms.'],
      fight: ['Celeste: Nothing personal.', 'Celeste: There are only two offers.'],
    },
  },
  // Defensive. He listens, keeps his distance and only hits back.
  aaron: {
    attitude: 'avoider', ear: 1.25, noticesIn: 0.55, pause: 1.4, investigates: false, searchSeconds: 0,
    lingers: [5, 9], leavesWith: 16, wantsHealBelow: 80, usesHealBelow: 60, retreatsBelow: 40,
    secondsBetweenStrikes: 2, chaseSeconds: 3, heavyShare: 0.1, evadeShare: 0.75, finishesEarly: false, temptedShare: 0.5, leavesBelow: 60,
    lines: {
      noticed: ['Aaron: I don’t want trouble.', 'Aaron: I’m going, okay?'],
      heard: ['Aaron: Hello? Stay back, okay?', 'Aaron: Is someone there?', 'Aaron: Please just walk away.'],
      fight: ['Aaron: Leave me alone!', 'Aaron: I said stay back!'],
    },
  },
  // Loyal. She checks on every noise, and whoever hurts her or somebody near her answers for it.
  marisol: {
    attitude: 'neighbour', ear: 1.1, noticesIn: 0.8, pause: 0.9, investigates: true, searchSeconds: 7,
    lingers: [3, 6], leavesWith: 11, wantsHealBelow: 70, usesHealBelow: 55, retreatsBelow: 20,
    secondsBetweenStrikes: 1.9, chaseSeconds: 6, heavyShare: 0.25, evadeShare: 0.45, finishesEarly: false, temptedShare: 0.15, leavesBelow: 30,
    lines: {
      noticed: ['Marisol: Oh, it’s you. You okay?', 'Marisol: Hey. Watch yourself out here.'],
      heard: ['Marisol: Is somebody hurt?', 'Marisol: Hello? It’s Marisol.', 'Marisol: Do you need help?'],
      fight: ['Marisol: You don’t get to do that.', 'Marisol: This ends now.'],
    },
  },
}

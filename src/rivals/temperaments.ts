import type { InternId, Item } from '../simulation/types.ts'

export type RivalId = Exclude<InternId, 'nia'>
export type Line = 'noticed' | 'heard' | 'fight' | 'avenges' | 'guards' | 'last' | 'spares' | 'yields' | 'mercy' | 'refuses'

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
  /** What they pick up to fight with, the best first. */
  weapons: readonly Item[]
  /** How likely they put their hands up when they are badly hurt and hit again. */
  yieldShare: number
  /** How likely they let go of somebody who has nothing to hand over. */
  mercyShare: number
  lines: Record<Line, readonly string[]>
}

export const temperaments: Record<RivalId, Temperament> = {
  // Ruthless. She looks for leverage, takes supplies first and strikes when the odds suit her.
  celeste: {
    attitude: 'opportunist', ear: 1, noticesIn: 0.7, pause: 0.6, investigates: true, searchSeconds: 8,
    lingers: [2, 4], leavesWith: 6, wantsHealBelow: 101, usesHealBelow: 45, retreatsBelow: 25,
    secondsBetweenStrikes: 1.7, chaseSeconds: 7, heavyShare: 0.4, evadeShare: 0.35, finishesEarly: true, weapons: ['pistol', 'umbrella', 'stapler'], yieldShare: 0.4, mercyShare: 0.35, temptedShare: 0.25, leavesBelow: 45,
    lines: {
      noticed: ['Celeste: I see you. Let’s not waste time.', 'Celeste: There you are.'],
      heard: ['Celeste: Who’s there?', 'Celeste: I heard that.', 'Celeste: Come out. We can talk terms.'],
      yields: ['Celeste: Fine. You win this one.', 'Celeste: Enough. Let’s settle this.'],
      mercy: ['Celeste: Accepted. Now you owe me.', 'Celeste: Good choice. Go.'],
      refuses: ['Celeste: That’s not enough.', 'Celeste: You have nothing I need.'],
      avenges: ['Celeste: I haven’t forgotten what you did.'],
      guards: ['Celeste: That way out is mine.'],
      last: ['Celeste: Last room, Nia. There aren’t places for all of us.'],
      spares: ['Celeste: Stay down. Next time I finish it.'],
      fight: ['Celeste: Nothing personal.', 'Celeste: There are only two offers.'],
    },
  },
  // Defensive. He listens, keeps his distance and only hits back.
  aaron: {
    attitude: 'avoider', ear: 1.25, noticesIn: 0.55, pause: 1.4, investigates: false, searchSeconds: 0,
    lingers: [5, 9], leavesWith: 16, wantsHealBelow: 80, usesHealBelow: 60, retreatsBelow: 40,
    secondsBetweenStrikes: 2, chaseSeconds: 3, heavyShare: 0.1, evadeShare: 0.75, finishesEarly: false, weapons: ['umbrella'], yieldShare: 0.8, mercyShare: 1, temptedShare: 0.5, leavesBelow: 60,
    lines: {
      noticed: ['Aaron: I don’t want trouble.', 'Aaron: I’m going, okay?'],
      heard: ['Aaron: Hello? Stay back, okay?', 'Aaron: Is someone there?', 'Aaron: Please just walk away.'],
      yields: ['Aaron: Okay! Okay. I give up.', 'Aaron: Please stop. I’m done.'],
      mercy: ['Aaron: Just go. Please.', 'Aaron: I never wanted this.'],
      refuses: ['Aaron: I can’t. I’m sorry.', 'Aaron: I don’t believe you.'],
      avenges: ['Aaron: You did this. Stay away from me!'],
      guards: ['Aaron: Please don’t leave us here.'],
      last: ['Aaron: I’m sorry. There’s nowhere left to run.'],
      spares: ['Aaron: I’m sorry. I didn’t want that.'],
      fight: ['Aaron: Leave me alone!', 'Aaron: I said stay back!'],
    },
  },
  // Loyal. She checks on every noise, and whoever hurts her or somebody near her answers for it.
  marisol: {
    attitude: 'neighbour', ear: 1.1, noticesIn: 0.8, pause: 0.9, investigates: true, searchSeconds: 7,
    lingers: [3, 6], leavesWith: 11, wantsHealBelow: 70, usesHealBelow: 55, retreatsBelow: 20,
    secondsBetweenStrikes: 1.9, chaseSeconds: 6, heavyShare: 0.25, evadeShare: 0.45, finishesEarly: false, weapons: ['stapler', 'umbrella'], yieldShare: 0.4, mercyShare: 0.9, temptedShare: 0.15, leavesBelow: 30,
    lines: {
      noticed: ['Marisol: Oh, it’s you. You okay?', 'Marisol: Hey. Watch yourself out here.'],
      heard: ['Marisol: Is somebody hurt?', 'Marisol: Hello? It’s Marisol.', 'Marisol: Do you need help?'],
      yields: ['Marisol: Stop. I yield.', 'Marisol: That’s enough. You win.'],
      mercy: ['Marisol: Go on. Get out of here.', 'Marisol: Hands down. We’re okay.'],
      refuses: ['Marisol: Not after what you did.', 'Marisol: You had your chance.'],
      avenges: ['Marisol: I know what you did, Nia.'],
      guards: ['Marisol: You’re not leaving without us.'],
      last: ['Marisol: I’m sorry, Nia. There aren’t places for all of us.'],
      spares: ['Marisol: We’re even. Stay down.'],
      fight: ['Marisol: You don’t get to do that.', 'Marisol: This ends now.'],
    },
  },
}

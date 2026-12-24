import type { InternId, Item } from '../simulation/types.ts'

export type RivalId = Exclude<InternId, 'nia'>
/** `noticed` is for the first times they meet Nia, `again` for later, and `late` for when half the rooms have gone. */
export type Line = 'noticed' | 'again' | 'late' | 'heard' | 'fight' | 'avenges' | 'guards' | 'last' | 'spares' | 'yields' | 'mercy' | 'refuses'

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
  /** The advantage an opportunist waits for before striking. */
  edgeWanted: number
  /** Moves quietly whenever there is no hurry. */
  sneaks: boolean
  offersTruces: boolean
  /** Asks a Nia they follow for what she holds, or for the room. */
  makesDemands: boolean
  /** Breaks a truce once the partner is this many points of health behind. */
  betraysAt: number
  /** Tells whoever is near in a closing room to leave. */
  warns: boolean
  /** Believes an accusation from somebody else. The others want to have seen it. */
  believesClaims: boolean
  /** Sees from a stair landing whether the stairs still lead anywhere, and goes at once. */
  readsStairs: boolean
  /** Tells people when something they remember is gone. */
  corrects: boolean
  /** Speaks up when somebody else is blamed for their knockout. */
  ownsUp: boolean
  /** How likely they put their hands up when they are badly hurt and hit again. */
  yieldShare: number
  /** How likely they let go of somebody who has nothing to hand over. */
  mercyShare: number
  lines: Record<Line, readonly string[]>
}

const plain = { makesDemands: false, edgeWanted: 0.25, sneaks: false, offersTruces: false, betraysAt: Infinity, warns: false, believesClaims: true, ownsUp: false, readsStairs: false, corrects: false } as const

export const temperaments: Record<RivalId, Temperament> = {
  // Ruthless. She looks for leverage, takes supplies first and strikes when the odds suit her.
  celeste: {
    ...plain, offersTruces: true, makesDemands: true, betraysAt: 25,
    attitude: 'opportunist', ear: 1, noticesIn: 0.7, pause: 0.6, investigates: true, searchSeconds: 8,
    lingers: [2, 4], leavesWith: 6, wantsHealBelow: 101, usesHealBelow: 45, retreatsBelow: 25,
    secondsBetweenStrikes: 1.7, chaseSeconds: 7, heavyShare: 0.4, evadeShare: 0.35, finishesEarly: true, weapons: ['pistol', 'umbrella', 'stapler'], yieldShare: 0.4, mercyShare: 0.35, temptedShare: 0.25, leavesBelow: 45,
    lines: {
      noticed: ['Celeste: I see you. Let’s not waste time.', 'Celeste: There you are.'],
      again: ['Celeste: You’re still here. Good for you.', 'Celeste: Keep your distance and we’ll keep our manners.', 'Celeste: I’m counting who’s left. You’re on the list.'],
      late: ['Celeste: Half the building is gone. Think about who you need.', 'Celeste: You lasted. I’ll remember that when it matters.', 'Celeste: Soon we’ll all be standing in one room.', 'Celeste: Two places, Nia. Do the sum.'],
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
    ...plain,
    attitude: 'avoider', ear: 1.25, noticesIn: 0.55, pause: 1.4, investigates: false, searchSeconds: 0,
    lingers: [5, 9], leavesWith: 16, wantsHealBelow: 80, usesHealBelow: 60, retreatsBelow: 40,
    secondsBetweenStrikes: 2, chaseSeconds: 3, heavyShare: 0.1, evadeShare: 0.75, finishesEarly: false, weapons: ['umbrella'], yieldShare: 0.8, mercyShare: 1, temptedShare: 0.5, leavesBelow: 60,
    lines: {
      noticed: ['Aaron: I don’t want trouble.', 'Aaron: I’m going, okay?'],
      again: ['Aaron: It’s only you. Okay. Okay.', 'Aaron: I haven’t touched anything, I swear.', 'Aaron: Can we both just keep walking?'],
      late: ['Aaron: I keep thinking somebody will say it’s a test.', 'Aaron: There’s nowhere quiet left.', 'Aaron: If it comes to it, please don’t make me.', 'Aaron: I can hear the shutters in my sleep, and I haven’t slept.'],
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
    ...plain, offersTruces: true, warns: true,
    attitude: 'neighbour', ear: 1.1, noticesIn: 0.8, pause: 0.9, investigates: true, searchSeconds: 7,
    lingers: [3, 6], leavesWith: 11, wantsHealBelow: 70, usesHealBelow: 55, retreatsBelow: 20,
    secondsBetweenStrikes: 1.9, chaseSeconds: 6, heavyShare: 0.25, evadeShare: 0.45, finishesEarly: false, weapons: ['stapler', 'umbrella'], yieldShare: 0.4, mercyShare: 0.9, temptedShare: 0.15, leavesBelow: 30,
    lines: {
      noticed: ['Marisol: Oh, it’s you. You okay?', 'Marisol: Hey. Watch yourself out here.'],
      again: ['Marisol: Still standing. Good.', 'Marisol: You eaten anything? No, me neither.', 'Marisol: Seen anybody who needs help?'],
      late: ['Marisol: I don’t like how quiet it’s getting.', 'Marisol: Not many of us left to look after.', 'Marisol: Whatever happens in the last room, I’m glad it was you I met.', 'Marisol: Stay where I can see you, all right?'],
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
  // Deferential. She moves quietly, waits a search out, warns people and only believes what somebody saw.
  june: {
    ...plain, sneaks: true, warns: true, believesClaims: false,
    attitude: 'avoider', ear: 1.15, noticesIn: 0.6, pause: 4, investigates: false, searchSeconds: 0,
    lingers: [6, 11], leavesWith: 20, wantsHealBelow: 75, usesHealBelow: 55, retreatsBelow: 45,
    secondsBetweenStrikes: 2.2, chaseSeconds: 3, heavyShare: 0.05, evadeShare: 0.6, finishesEarly: false, weapons: ['umbrella'], yieldShare: 0.75, mercyShare: 1, temptedShare: 0.4, leavesBelow: 50,
    lines: {
      noticed: ['June: Sorry. I’ll go another way.', 'June: I didn’t mean to be in your way.'],
      again: ['June: Hello again. I’m only passing through.', 'June: I’m writing down who I see, and when.', 'June: You go first. I don’t mind.'],
      late: ['June: My list is getting shorter.', 'June: I used to think waiting was the safe thing to do.', 'June: There won’t be another way to go soon.', 'June: I’ll remember that you were polite.'],
      heard: ['June: Is this room taken?', 'June: I can wait.', 'June: Did somebody say something?'],
      yields: ['June: I yield. Please.', 'June: That’s enough. I’m asking you.'],
      mercy: ['June: Go ahead. I’ll wait.', 'June: I won’t follow you.'],
      refuses: ['June: I waited for you to stop.', 'June: I wrote down what you did.'],
      avenges: ['June: You hurt people. I saw enough.'],
      guards: ['June: Please wait. We should all get a chance.'],
      last: ['June: I’m sorry. I have to stand here now.'],
      spares: ['June: I’m sorry. Please stay there until I’ve gone.'],
      fight: ['June: Please stop. I’m asking you.', 'June: I will write this down.'],
    },
  },
  // Ruthless. He stalks people quietly, plans his way out early and puts his name to what he does.
  nolan: {
    ...plain, sneaks: true, ownsUp: true, readsStairs: true, edgeWanted: 0.3,
    attitude: 'opportunist', ear: 1.1, noticesIn: 0.55, pause: 0.8, investigates: true, searchSeconds: 8,
    lingers: [3, 7], leavesWith: 18, wantsHealBelow: 70, usesHealBelow: 50, retreatsBelow: 35,
    secondsBetweenStrikes: 2, chaseSeconds: 4, heavyShare: 0.5, evadeShare: 0.45, finishesEarly: true, weapons: ['pistol', 'stapler'], yieldShare: 0.3, mercyShare: 0.5, temptedShare: 0.35, leavesBelow: 45,
    lines: {
      noticed: ['Nolan: I saw you first.', 'Nolan: You picked the wrong door.'],
      again: ['Nolan: You again. I had you leaving by now.', 'Nolan: I know which way you came in.', 'Nolan: Walk where I can see you.'],
      late: ['Nolan: Not many doors left to pick from.', 'Nolan: I’ve planned for every room but the last one.', 'Nolan: When it ends, I’ll say what I did. Will you?', 'Nolan: You’re better at this than your file says.'],
      heard: ['Nolan: Somebody’s there.', 'Nolan: Whose footsteps are those?', 'Nolan: Say your name.'],
      yields: ['Nolan: Your win. Put your name to it.', 'Nolan: Fine. I yield.'],
      mercy: ['Nolan: Walk. Remember who let you.', 'Nolan: Go. I decided that.'],
      refuses: ['Nolan: No. This one is mine to finish.', 'Nolan: You don’t get to choose this one.'],
      avenges: ['Nolan: You did this. I’m putting my name to it.'],
      guards: ['Nolan: Nobody leaves before me.'],
      last: ['Nolan: Last room. I choose who leaves it.'],
      spares: ['Nolan: I put you down. Remember that.'],
      fight: ['Nolan: This one’s my call.', 'Nolan: Remember who did this.'],
    },
  },
  // Ruthless. She wants clear terms, keeps every truce she offers, and presses hard in close fights.
  yara: {
    ...plain, offersTruces: true, edgeWanted: 0.2,
    attitude: 'opportunist', ear: 0.95, noticesIn: 0.75, pause: 0.5, investigates: true, searchSeconds: 6,
    lingers: [2, 5], leavesWith: 9, wantsHealBelow: 65, usesHealBelow: 40, retreatsBelow: 20,
    secondsBetweenStrikes: 1.5, chaseSeconds: 5, heavyShare: 0.15, evadeShare: 0.4, finishesEarly: false, weapons: ['stapler', 'umbrella'], yieldShare: 0.3, mercyShare: 0.7, temptedShare: 0.2, leavesBelow: 30,
    lines: {
      noticed: ['Yara: State your terms.', 'Yara: Talk fast.'],
      again: ['Yara: Same terms as before: you leave me alone, I leave you alone.', 'Yara: You’re still in this. Noted.', 'Yara: Keep moving and we have no quarrel.'],
      late: ['Yara: The price goes up with every room.', 'Yara: Two offers, and too many hands out.', 'Yara: Say what you want before the next shutter falls.', 'Yara: I keep my word. Who else here does?'],
      heard: ['Yara: Come out or keep walking.', 'Yara: I know you’re there.', 'Yara: Which is it, talk or fight?'],
      yields: ['Yara: Terms. I yield.', 'Yara: All right. You win.'],
      mercy: ['Yara: Terms accepted. Go.', 'Yara: Deal. Hands down.'],
      refuses: ['Yara: Those terms are no good.', 'Yara: No deal.'],
      avenges: ['Yara: You broke terms. Now you pay.'],
      guards: ['Yara: That exit wasn’t in the deal.'],
      last: ['Yara: No terms left, Nia. There aren’t places for all of us.'],
      spares: ['Yara: That settles it. Stay down.'],
      fight: ['Yara: No deal, then.', 'Yara: You had your chance.'],
    },
  },
  // Ruthless. He checks everything himself and buys safety with facts instead of blows.
  ellis: {
    ...plain, offersTruces: true, edgeWanted: 0.5, believesClaims: false, corrects: true,
    attitude: 'opportunist', ear: 1.05, noticesIn: 0.65, pause: 1, investigates: true, searchSeconds: 10,
    lingers: [2, 5], leavesWith: 13, wantsHealBelow: 85, usesHealBelow: 50, retreatsBelow: 35,
    secondsBetweenStrikes: 1.9, chaseSeconds: 4, heavyShare: 0.25, evadeShare: 0.4, finishesEarly: false, weapons: ['pistol', 'umbrella'], yieldShare: 0.5, mercyShare: 0.55, temptedShare: 0.3, leavesBelow: 45,
    lines: {
      noticed: ['Ellis: What do you know?', 'Ellis: Let’s compare notes.'],
      again: ['Ellis: I checked the last room. Did you?', 'Ellis: Tell me something I can’t check myself.', 'Ellis: Your story still holds up, so far.'],
      late: ['Ellis: Count the doors that still open. I did.', 'Ellis: The plan has rooms the building doesn’t.', 'Ellis: Everything I knew this morning is behind a shutter.', 'Ellis: Two places. I’ve checked it three ways.'],
      heard: ['Ellis: I’ll check that myself.', 'Ellis: What was that?', 'Ellis: That came from over there.'],
      yields: ['Ellis: I know when I’m beaten.', 'Ellis: I’ve seen enough. I yield.'],
      mercy: ['Ellis: That checks out. Go.', 'Ellis: Fine. I believe you.'],
      refuses: ['Ellis: That doesn’t add up.', 'Ellis: I don’t believe that.'],
      avenges: ['Ellis: I worked out it was you.'],
      guards: ['Ellis: I knew there was another way out. Move.'],
      last: ['Ellis: I’ve counted the places. There isn’t one for you.'],
      spares: ['Ellis: That proves my point. Stay down.'],
      fight: ['Ellis: I can win this on my own.', 'Ellis: I worked this out myself.'],
    },
  },
}

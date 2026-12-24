// The contract between the rules, the 3D view and the interface. Only the rules change a state.
import type { Emitter } from 'mitt'
import type { Gait } from '../interns/movement.ts'
import type { Warning } from '../lockout/lockout.ts'
import type { RoomId } from '../office/office.ts'
import type { Outcome } from '../round/round.ts'
import type { SceneQueue } from '../story/missing-file.ts'

export type Point = { x: number; z: number }
export type InternId = 'nia' | 'celeste' | 'aaron' | 'marisol' | 'june' | 'nolan' | 'yara' | 'ellis'
export type Item = 'heal' | 'radio' | 'stapler' | 'umbrella' | 'pistol' | 'ammo'
export type Mood = 'unaware' | 'attention' | 'investigating' | 'confirmed' | 'searching'

export type Intern = {
  id: InternId
  position: Point
  /** Radians around Y. Zero faces +Z, and a quarter turn faces +X. */
  facing: number
  room: RoomId
  health: number
  stamina: number
  gait: Gait
  mood: Mood
  carrying: Item[]
  /** The carried item that a drop, a swap or a fight uses. Read it with `handOf`, which copes with a lost item. */
  inHand?: Item
  /** Rounds in the pistol they carry, and rounds in their ammo. */
  loaded?: number
  reserve?: number
  isAiming?: boolean
  /** Present while reloading. The rounds move when it ends. */
  reloadingUntil?: number
  /** From 0 to 1 while searching a shelf. */
  searchProgress?: number
  /** The end time of the current state on the round clock. */
  knockedOutUntil?: number
  attackingUntil?: number
  evadingUntil?: number
  vault?: Vault
  /** Present from the wind-up to the end of the recovery. The blow lands, or misses, at `landsAt`. */
  attack?: { heavy: boolean; landsAt: number }
  /** Present while ending a knocked-out intern's round. */
  finishing?: { target: InternId; kind: 'incapacitate' | 'kill'; endsAt: number }
  /** Who hit them last, for a cue and its direction. It stays after they recover. */
  lastHit?: { by: InternId; at: number; heavy: boolean }
  /** Their last swing that hit nobody although somebody was near. */
  lastMiss?: { at: number; why: 'out of reach' | 'missed' | 'hands up' }
  /** When a jump last took them out of the way of a blow. */
  lastEvade?: { at: number }
  /** Who ended their round, when somebody did. */
  endedBy?: { by: InternId; kind: 'incapacitate' | 'kill' | 'shot' }
  /** Present while they stand with their hands up. They are still in the round. */
  surrender?: Surrender
  /** When an accepted surrender last ended a fight between this rival and Nia. Only a later blow starts it again. */
  madeUpWithNiaAt?: number
  /** From 0 to 1 while using a heal. */
  healProgress?: number
  /** From 0 to 1 while forcing a hidden exit open. */
  exitProgress?: number
  outcome?: Outcome
  /** Where the story would like a rival to go when nothing is more urgent. */
  errand?: Point
  /** What an answer to the offer left behind. */
  regards?: Partial<Record<InternId, 'trusts' | 'blames'>>
  /** Whom a rival is sure they can see right now and pays attention to. */
  watching?: InternId
}

/** A chosen offer to stop fighting: an item, or only to go away. */
export type Surrender = { to: InternId; offers: Item | 'leave'; since: number }

/** On the way over a low obstacle. */
export type Vault = { from: Point; to: Point; startedAt: number; endsAt: number }

export type Pickup = {
  id: string
  item: Item
  position: Point
  takenBy?: InternId
  /** Everyone who saw it being taken first hand. */
  seenTakenBy?: InternId[]
  /** How many rounds are in a pistol or in a box of ammo. */
  rounds?: number
}
/** A place to search. Nobody can tell what it `holds` from outside. */
export type Shelf = {
  id: string; name: string; room: RoomId; position: Point; holds?: Item; checkedBy: InternId[]
  /** Other places to search a long shelf from. */
  alsoFrom?: readonly Point[]
}
/** A radio on its way or playing. It makes its first sound at `playsAt`. */
export type Radio = { from: Point; position: Point; placedAt: number; playsAt: number; endsAt: number; sounds: number }
export type HiddenExit = { position: Point; room: RoomId; state: 'live' | 'spent' | 'sealed' }
/** The last safe area, a shrinking circle inside the only open room. Everywhere outside it is gas. */
export type Pocket = {
  room: RoomId; centre: Point; radius: number; startRadius: number
  /** When it starts to shrink and when nothing is left, on the round clock. */
  shrinksAt: number; endsAt: number
}
/** What the player could notice, with an optional place for a direction cue. */
export type Notice = { id: number; at: number; kind: 'pa' | 'sound' | 'speech' | 'story' | 'status'; text: string; position?: Point }

export type OfferChoice = 'back-accusation' | 'limited-account' | 'ask-witness' | 'walk-away'
export type Offer = {
  state: 'none' | 'open' | 'resolved'
  choices: OfferChoice[]
  choice?: OfferChoice
  missionActive: boolean
  /** How far Nia has helped the accused since the offer, and who stands with them now. */
  accused?: 'told' | 'partnered'
  partner?: InternId
  /** Present once somebody has made the offer. */
  terms?: {
    offeredBy: InternId
    accused: InternId
    heardBy: InternId[]
    sawAccusedLeave: boolean
    witness?: InternId
    witnessHasSpoken: boolean
    expiresAt: number
  }
}
/** What Nia can tell about how lately somebody else used a thing beside her. It never says who. */
export type ThingKind = 'door' | 'copier' | 'shelf'
export type Reading = { thing: string; kind: ThingKind; position: Point; secondsAgo?: number; text: string }
/** Something the action button would do now, in plain words. */
export type Prompt = {
  action: 'take' | 'swap' | 'search' | 'diversion' | 'exit' | 'door' | 'vault' | 'incapacitate' | 'surrender' | 'talk'
  text: string
  /** One word for a touch button. */
  label?: string
}

export type GameState = {
  seed: number
  now: number
  interns: Record<InternId, Intern>
  /** The rooms this round began with. Every other room in the building stays shut throughout. */
  roundRooms: readonly RoomId[]
  open: RoomId[]
  slots: number
  warning?: Warning
  /** The next room on the player's way to safety, when their room is closing. */
  nextRoom?: RoomId
  /** Nia's way out of a closing room, from her own room to one that stays open. */
  wayOut?: readonly RoomId[]
  /** Doors that are shut but not sealed, by their id in the plan. Anybody in reach can open them. */
  shutDoors?: string[]
  /** When each door that opened again will shut by itself. Somebody in reach holds it. */
  doorsShutAt?: Record<string, number>
  pickups: Pickup[]
  shelves?: Shelf[]
  radios?: Radio[]
  /** Where Nia's radio would stop if she sent it off now. */
  radioLanding?: Point
  /** Where Nia would come down if she vaulted now. */
  vaultLanding?: Point
  exits?: HiddenExit[]
  pocket?: Pocket
  /** The last run of each copier, on the round clock. Only the rules may use who ran it; a clue or a message never names them. */
  copierRuns?: Partial<Record<RoomId, { at: number; by: InternId }>>
  /** When somebody other than Nia last used each door, copier or shelf, on the round clock. */
  traces?: Record<string, number>
  reading?: Reading
  offer: Offer
  scenes: SceneQueue
  notices: Notice[]
  /** What a rival wants from Nia now: an item put down, or the room. They attack at `until`, also when the item `isGiven` but they have not seen it. */
  demand?: { by: InternId; item?: Item; isGiven: boolean; askedAt: number; until: number }
  prompt?: Prompt
  phase: 'playing' | 'won' | 'lost'
  lostTo?: 'gas' | 'fight' | 'no places left'
}

export type Input = {
  /** Movement in the world, with a length up to 1. */
  move: Point
  /** Which way the camera looks along the floor. */
  look?: Point
  quiet: boolean
  sprint: boolean
  attack: boolean
  heavy: boolean
  evade: boolean
  heal: boolean
  action: boolean
  /** Where the camera looks while the player holds aim. It only matters with a pistol in the hand. */
  aim?: Point
  reload?: boolean
  /** One tick each: change what is in the hand, put it down, or send a carried radio off. */
  next?: boolean
  drop?: boolean
  place?: boolean
  choice?: OfferChoice
  /** Set for one tick when a story scene ends or is skipped. */
  sceneFinished: boolean
}
/** Every start after the first two sets up a moment just before an event. The ordinary rules decide the rest. */
export const startKinds = [
  'normal', 'severely-injured', 'before-warning', 'before-warning-severe', 'before-offer', 'before-copier', 'before-slip', 'last-three-active',
  'whole-office',
] as const
export type StartKind = (typeof startKinds)[number]

/** Moments that sound and animation follow. Anything the player must read is a notice instead. */
export type GameEvents = {
  step: { intern: InternId; gait: Gait; position: Point }
  swing: { intern: InternId; heavy: boolean }
  hit: { intern: InternId; by: InternId; damage: number }
  /** An attack reached its end without touching anybody. */
  miss: { intern: InternId; heavy: boolean }
  /** A pistol fired. `to` is where the round stopped. */
  shot: { intern: InternId; from: Point; to: Point; hit?: InternId }
  /** Somebody pulled the trigger of an empty pistol. */
  empty: { intern: InternId }
  reload: { intern: InternId; stage: 'started' | 'stopped' | 'finished' }
  evade: { intern: InternId }
  finisher: { intern: InternId; by: InternId; kind: 'incapacitate' | 'kill'; done: boolean }
  /** A hit refuses it. `withdrawn` covers a change of mind, no answer in time and the other person leaving. */
  surrender: { intern: InternId; to: InternId; offers: Surrender['offers']; stage: 'offered' | 'accepted' | 'refused' | 'withdrawn' }
  mood: { intern: InternId; from: Mood; to: Mood }
  knockout: { intern: InternId; by: InternId }
  wake: { intern: InternId }
  heal: { intern: InternId; stage: 'started' | 'stopped' | 'finished' }
  pickup: { intern: InternId; pickup: string }
  drop: { intern: InternId; pickup: string }
  search: { intern: InternId; shelf: string; stage: 'started' | 'stopped' | 'finished'; found?: Item }
  /** A noise that draws people. The copier's own loudness counts when `within` is missing. */
  diversion: { position: Point; within?: number; from?: 'copier' | 'radio' | 'exit'; by?: InternId }
  /** A door that moved. Nobody moved it when it shut by itself. */
  door: { door: string; isShut: boolean; intern?: InternId; position: Point; within: number }
  /** Somebody left the floor to vault, or came down on the other side. */
  vault: { intern: InternId; position: Point; hasLanded: boolean; within: number }
  /** Somebody finished using a door, the copier or a shelf. */
  used: { intern: InternId; thing: string; kind: ThingKind }
  /** Nia finished checking a thing for signs of use. `secondsAgo` is missing when there were none. */
  inspect: { thing: string; kind: ThingKind; secondsAgo?: number }
  warning: { rooms: readonly RoomId[] }
  seal: { rooms: readonly RoomId[] }
  outcome: { intern: InternId; outcome: Outcome }
}

export type Simulation = {
  readonly state: GameState
  readonly events: Emitter<GameEvents>
  /** Advance one fixed tick of 1/60 second. */
  step(input: Input): void
}
export type CreateSimulation = (seed: number, start: StartKind) => Simulation

export const tickSeconds = 1 / 60
export const idleInput: Input = {
  move: { x: 0, z: 0 }, quiet: false, sprint: false, attack: false, heavy: false,
  evade: false, heal: false, action: false, sceneFinished: false,
}

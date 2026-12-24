import { headingOf } from '../combat/combat.ts'
import type { RoomId } from '../office/office.ts'
import type { Demand } from './demands.ts'
import type { Line } from './temperaments.ts'
import type { Intern, InternId, Point, Shelf } from '../simulation/types.ts'

/** What a rival knows about one other intern. It goes stale the moment they lose sight. */
export type Contact = {
  /** From 0 to 1. At 1 the rival is sure who it is and where. */
  awareness: number
  isConfirmed: boolean
  isVisible: boolean
  position: Point
  room: RoomId
  seenAt: number
  /** How they looked then. */
  health: number
  stamina: number
  isDown: boolean
  isLeaving: boolean
  isArmed: boolean
}

/** A place worth checking. */
export type Lead = {
  at: Point
  from: 'glimpse' | 'sound' | 'lost sight'
  stage: 'look' | 'go' | 'search'
  /** When the current stage ends, for the stages that run on time. */
  until: number
  spot?: Point
  restsUntil?: number
  /** Somebody is getting out there, so they run. */
  isUrgent?: boolean
}

/** With `vaults`, the path ends beside a low obstacle, and that is the way over it. */
export type Walk = { goal: Point; path: Point[] | undefined; plannedAt: number; open: string; vaults?: Point }

export type Gone = { what: 'heal' | 'way out'; room: RoomId }

/** What a rival remembers. It is separate from the shared state, so nobody can read what only they know. */
export type Mind = {
  contacts: Map<InternId, Contact>
  grudges: Map<InternId, number>
  /** Whom they gave up chasing, and until when. */
  spared: Map<InternId, number>
  /** Whom they knocked out again, and until when those get to stand up and move. It does not protect them while down. */
  pauses: Map<InternId, number>
  chase?: { id: InternId; since: number }
  /** Whom they keep in view now, and since when. */
  shadowing?: { id: InternId; since: number; until: number }
  /** Whom they watched for long enough, and until when they take no more interest. */
  boredBy: Map<InternId, number>
  lead?: Lead
  walk?: Walk
  /** A shut door they are about to open. */
  door?: { id: string; opensAt: number }
  /** When they will next think of shutting a door behind them. */
  nextShutAt?: number
  retreat?: Point
  /** When they picked that place. */
  retreatsSince?: number
  /** `isStepping` lasts from the doorway of a closing room until they reach the place. */
  refuge?: { issuedAt: number; at: Point; isStepping?: boolean }
  isLeavingFor?: number
  stroll?: { at: Point; staysUntil?: number }
  /** A shelf they mean to look through. */
  shelf?: Shelf
  glance?: { towards: Point; until: number }
  visitedAt: Map<RoomId, number>
  heals: Map<string, Point>
  /** Weapons and rounds they saw lying around. */
  arms: Map<string, Point>
  /** Whom they hold in their sights, the last moment they did, when they fire and how far beside them it goes. */
  aim?: { id: InternId; at: number; firesAt: number; stray: number }
  /** What they remembered and then found gone, under its id. */
  gone: Map<string, Gone>
  /** Hidden exits they noticed themselves. */
  exits: Map<RoomId, Point>
  isTempted: boolean
  /** Ways out they walked past, bolted or not, that they have not found useless. */
  ways: Map<RoomId, Point>
  /** The way out they watch, since when, and when they last gave one up. */
  guard?: { room: RoomId; since?: number }
  guardsAgainAt?: number
  /** Whose surrender they accepted, and until when nothing but a new blow or the last stand makes them fight. */
  peace: Map<InternId, number>
  /** What they have asked Nia for, and when they next mean to, once for each number of open rooms. */
  demand?: Demand
  /** The demand that Nia ignored, while they still press it. */
  insists?: Demand
  /** The last moment they were fighting Nia. */
  foughtNiaAt?: number
  hasMadeThePoint?: boolean
  /** Where they look for Nia to ask her, when they next hear where she is, and when they give up. */
  seeks?: { at: Point; asksAt: number; until: number }
  pressing?: { open: number; at: number; isDone?: boolean }
  isFetching: boolean
  healthBefore: number
  nextStrikeAt: number
  /** When the last blow landed that they mean to answer. */
  answeredAt?: number
  /** Whom they stand over, and when they make up their mind. */
  standsOver?: { id: InternId; decidesAt: number }
  /** When they saw who hit whom, as `by>victim`. */
  seenBlows: Map<string, number>
  /** Everybody they saw hit somebody who had not hit them first. */
  aggressors: Set<InternId>
  /** Whoever did that to them. */
  attackedBy: Set<InternId>
  /** Everybody they know let somebody go. */
  merciful: Set<InternId>
  /** What they will say to somebody who yields to them. */
  answer?: { id: InternId; since: number; at: number; isYes: boolean }
  /** One blow gives one chance to yield. */
  lastBlowConsidered?: number
  yieldsAgainAt?: number
  /** Nobody yields twice to somebody who hit them with their hands up. */
  refusedBy: Set<InternId>
  /** Everybody they have seen swing at somebody. */
  dangers: Set<InternId>
  /** Who knocked them out, and until when they keep clear of them. */
  beatenBy: Map<InternId, number>
  /** Everybody they have knocked out themselves. */
  beaten: Set<InternId>
  /** Everybody they had to stop at a way out, and those of them they have now beaten twice. */
  caught: Set<InternId>
  unforgiven: Set<InternId>
  /** Whom they fought last from close by, and when they were still at it. */
  joined?: { id: InternId; at: number }
  nextLineAt: Partial<Record<Line, number>>
  lastLine?: string
  /** How often they have said each line. */
  said: Map<string, number>
}

/** Nobody strikes in the first moments of a round, or right after a scene. */
export const startsCalmFor = 1.5

const minds = new WeakMap<Intern, Mind>()

/** Everybody comes to where they start, and looks ahead for a moment before they move. */
export function mindOf(intern: Intern, now: number): Mind {
  const known = minds.get(intern)
  if (known) return known
  const mind: Mind = {
    contacts: new Map(), grudges: new Map(), spared: new Map(), pauses: new Map(), boredBy: new Map(), peace: new Map(), beaten: new Set(), caught: new Set(), unforgiven: new Set(), beatenBy: new Map(), dangers: new Set(), seenBlows: new Map(), aggressors: new Set(), attackedBy: new Set(), merciful: new Set(), refusedBy: new Set(), visitedAt: new Map(), heals: new Map(), arms: new Map(), gone: new Map(), exits: new Map(), ways: new Map(), isTempted: false,
    isFetching: false, healthBefore: intern.health, nextStrikeAt: now + startsCalmFor, nextLineAt: {}, said: new Map(),
    stroll: { at: { ...intern.position }, staysUntil: now + 1.8 },
    glance: { towards: headingOf(intern.facing), until: now + 1.2 },
  }
  minds.set(intern, mind)
  return mind
}

/** A knockout wipes what they were doing. They keep grudges, rooms and the supplies they saw. */
export function loseTrack(mind: Mind) {
  mind.contacts.clear()
  for (const key of ['lead', 'chase', 'standsOver', 'walk', 'door', 'retreat', 'stroll', 'glance', 'shelf', 'demand', 'aim', 'guard'] as const) mind[key] = undefined
  mind.isFetching = false
}

/** A promise settles whatever was between them. Without this an old grudge would outweigh it. */
export function settleScore(mind: Mind, about: InternId) {
  mind.grudges.delete(about)
  mind.dangers.delete(about)
  if (mind.chase?.id === about) mind.chase = undefined
}

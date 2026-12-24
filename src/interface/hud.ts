import { combatRules } from '../combat/rules.ts'
import { movementRules } from '../interns/movement.ts'
import { handOf } from '../items/inventory.ts'
import { itemNames, itemRules } from '../items/rules.ts'
import { isInGas } from '../lockout/pocket.ts'
import { roomNames, type RoomId } from '../office/office.ts'
import { onMapOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { watchersOfNia } from '../simulation/awareness.ts'
import { describeOffer, type OfferWords } from '../story/words.ts'
import type { GameState, Intern, InternId, Point, Prompt } from '../simulation/types.ts'

const floorWords: Record<string, string> = { B: 'basement', G: 'ground floor', U: 'upper floor' }
/** A room on another floor also says where it is. */
const nameFrom = (here: RoomId, room: RoomId) => here[0] === room[0] ? roomNames[room] : `${roomNames[room]} (${floorWords[room[0]!]})`
const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' })

export type RoomState = 'open' | 'closing' | 'sealed'

export type Hud = {
  health: number
  severe: boolean
  stamina: number
  heals: number
  slots: { name?: string; isInHand: boolean }[]
  hasRadio: boolean
  /** The rounds of a pistol in the hand. `reloading` runs from 0 to 1. */
  pistol?: { loaded: number; reserve: number; isAiming: boolean; canReload: boolean; reloading?: number }
  searchProgress?: number
  healProgress?: number
  exitProgress?: number
  knockedOutFor?: number
  internsLeft: number
  placesLeft: number
  closing?: { rooms: string; isOne: boolean; seconds: number; inside: boolean; next?: string; final?: string }
  /** The last safe circle. The seconds run to the first shrink, then to when nothing is left. */
  pocket?: { room: string; centre: Point; radius: number; seconds: number; isShrinking: boolean }
  inGas: boolean
  /** The doors of the player's room are shut, so no advice can help. */
  isTrapped: boolean
  /** The last blow the player took, for a moment after it. */
  hitBy?: { id: InternId; from: Point; at: number }
  /** The last blow the player landed, for a moment after it. */
  struck?: { id: InternId; at: number }
  /** Whether a jump just took her out of the way of a blow. */
  hasEvaded: boolean
  /** What a rival wants Nia to do, how long is left, and how much of the time has passed. */
  demand?: { by: InternId; item?: string; isInHand: boolean; isGiven: boolean; seconds: number; passed: number }
  /** Why Nia's last swing hit nobody, for a moment after it. */
  missed?: NonNullable<Intern['lastMiss']>['why']
  prompt?: Prompt
  /** From 0 to 1, how much of the wait for an answer to Nia's surrender has passed. */
  handsUp?: number
  /** Signs of recent use beside Nia. */
  reading?: { text: string; isFresh: boolean }
  /** The intern whose eyes on the player matter most. A partner only counts when nobody else is looking. */
  watcher?: { id: InternId; position: Point; manner: 'attacks' | 'watches' | 'helps' }
  rooms: { id: RoomId; name: string; state: RoomState; isNext: boolean }[]
  route: RoomId[]
  player: { position: Point; facing: number; room: RoomId }
  offer?: OfferWords
}

/** Every slot, the empty ones included, with the one that a drop or a swap would use. */
function readSlots(nia: Intern): Hud['slots'] {
  const hand = handOf(nia)
  return Array.from({ length: itemRules.slots }, (_, index) => {
    const item = nia.carrying[index]
    return { name: item && itemNames[item], isInHand: item !== undefined && nia.carrying.indexOf(hand!) === index }
  })
}

const cueSeconds = 1.5
/** How long somebody who traded a blow with Nia still counts as attacking her. */
const angerSeconds = 6
const missSeconds = 0.8

function readWatcher(state: GameState): Hud['watcher'] {
  const { nia } = state.interns
  const traded = (rival: Intern) => {
    const blows = [nia.lastHit?.by === rival.id && nia.lastHit.at, rival.lastHit?.by === 'nia' && rival.lastHit.at].filter(at => at !== false && at !== undefined)
    return blows.some(at => state.now - at < angerSeconds && at > (rival.madeUpWithNiaAt ?? -Infinity))
  }
  /** Whom somebody strikes at. When they have lost sight of everybody, that is whoever stands nearest. */
  const targetOf = (rival: Intern) => rival.watching ?? Object.values(state.interns)
    .filter(each => each !== rival && !each.outcome)
    .toSorted((a, b) => distance(a.position, rival.position) - distance(b.position, rival.position))[0]?.id
  const isYielding = (rival: Intern) => rival.surrender?.to === 'nia' || nia.surrender?.to === rival.id
  const mannerOf = (rival: Intern) =>
    !isYielding(rival) && (rival.attack ? targetOf(rival) === 'nia' : traded(rival)) ? 'attacks'
      : state.offer.partner === rival.id ? 'helps' : 'watches'
  const order = ['attacks', 'watches', 'helps']
  return watchersOfNia(state)
    .map(rival => ({ id: rival.id, position: { ...rival.position }, manner: mannerOf(rival) } as const))
    .toSorted((a, b) => order.indexOf(a.manner) - order.indexOf(b.manner))[0]
}

function readPistol({ now }: GameState, nia: Intern): Hud['pistol'] {
  if (handOf(nia) !== 'pistol') return undefined
  const { loaded = 0, reserve = 0, isAiming = false, reloadingUntil } = nia
  return {
    loaded, reserve, isAiming,
    canReload: reloadingUntil === undefined && reserve > 0 && loaded < combatRules.pistol.capacity,
    reloading: reloadingUntil === undefined ? undefined : Math.min(1, Math.max(0, 1 - (reloadingUntil - now) / combatRules.pistol.reloadSeconds)),
  }
}

function readDemand({ demand, interns: { nia }, now }: GameState): Hud['demand'] {
  if (!demand) return undefined
  const { by, item, isGiven, askedAt, until } = demand
  return {
    by, isGiven, item: item && itemNames[item], isInHand: item !== undefined && handOf(nia) === item,
    seconds: Math.max(0, Math.ceil(until - now)), passed: Math.min(1, (now - askedAt) / (until - askedAt)),
  }
}

/** The shelf that Nia has searched herself tells her nothing, unless somebody came after her. */
function readTraces({ reading, shelves }: GameState): Hud['reading'] {
  if (!reading) return undefined
  const isFresh = reading.secondsAgo !== undefined
  const hasSearched = shelves?.some(({ id, checkedBy }) => id === reading.thing && checkedBy.includes('nia'))
  return !isFresh && hasSearched ? undefined : { text: reading.text, isFresh }
}

/** Plain values for one frame. The rules change their state in place, so nothing here may point into it. */
export function readHud(state: GameState): Hud {
  const { nia } = state.interns
  const { warning, pocket } = state
  const isClosing = (room: RoomId) => warning?.closing.includes(room) ?? false
  const route = [...(state.wayOut ?? warning?.routes[nia.room] ?? [])]
  const next = state.nextRoom ?? route[1]
  const final = route.at(-1)
  const interns: Intern[] = Object.values(state.interns)
  const others = interns.filter(each => each !== nia)
  const isRecent = ({ lastHit }: Intern) => lastHit !== undefined && state.now - lastHit.at < cueSeconds
  const struck = others.filter(each => isRecent(each) && each.lastHit!.by === 'nia').toSorted((a, b) => b.lastHit!.at - a.lastHit!.at)[0]
  const watcher = readWatcher(state)
  return {
    health: nia.health,
    severe: nia.health < movementRules.severeBelow,
    stamina: nia.stamina,
    heals: nia.carrying.filter(item => item === 'heal').length,
    slots: readSlots(nia),
    hasRadio: nia.carrying.includes('radio'),
    pistol: readPistol(state, nia),
    searchProgress: nia.searchProgress,
    healProgress: nia.healProgress,
    exitProgress: nia.exitProgress,
    knockedOutFor: !nia.outcome && nia.knockedOutUntil !== undefined && nia.knockedOutUntil > state.now
      ? nia.knockedOutUntil - state.now : undefined,
    internsLeft: interns.filter(intern => !intern.outcome).length,
    placesLeft: state.slots,
    closing: warning && {
      rooms: listed.format(warning.closing.map(room => nameFrom(nia.room, room))), isOne: warning.closing.length === 1,
      seconds: Math.max(0, Math.ceil(warning.sealsAt - state.now)),
      inside: isClosing(nia.room),
      next: next && nameFrom(nia.room, next),
      final: final && final !== next ? nameFrom(nia.room, final) : undefined,
    },
    pocket: pocket && {
      room: roomNames[pocket.room], centre: { ...pocket.centre }, radius: Math.max(0, pocket.radius),
      isShrinking: state.now >= pocket.shrinksAt,
      seconds: Math.max(0, Math.ceil((state.now >= pocket.shrinksAt ? pocket.endsAt : pocket.shrinksAt) - state.now)),
    },
    inGas: isInGas(state, nia),
    isTrapped: !state.open.includes(nia.room),
    hitBy: isRecent(nia) ? { id: nia.lastHit!.by, from: { ...state.interns[nia.lastHit!.by].position }, at: nia.lastHit!.at } : undefined,
    struck: struck && { id: struck.id, at: struck.lastHit!.at },
    hasEvaded: nia.lastEvade !== undefined && state.now - nia.lastEvade.at < missSeconds
      && nia.lastEvade.at > Math.max(nia.lastHit?.at ?? -1, struck?.lastHit!.at ?? -1),
    missed: nia.lastMiss && state.now - nia.lastMiss.at < missSeconds && nia.lastMiss.at > (struck?.lastHit!.at ?? -1) ? nia.lastMiss.why : undefined,
    demand: readDemand(state),
    // Nobody chats in the middle of a fight.
    prompt: state.prompt && !(state.prompt.action === 'talk' && watcher?.manner === 'attacks') ? { ...state.prompt } : undefined,
    handsUp: nia.surrender && Math.min(1, (state.now - nia.surrender.since) / combatRules.surrender.waits),
    reading: readTraces(state),
    watcher,
    rooms: state.roundRooms.map(id => ({
      id, name: roomNames[id], isNext: id === next,
      state: !state.open.includes(id) ? 'sealed' : isClosing(id) ? 'closing' : 'open',
    })),
    route: route.length ? route : next ? [nia.room, next] : [],
    player: { position: { ...nia.position }, facing: nia.facing, room: nia.room },
    offer: describeOffer(state),
  }
}

/** During a fight only what helps in the fight shows. */
export const isInFight = (hud: Hud) => Boolean(hud.hitBy || hud.struck || hud.watcher?.manner === 'attacks')

/** Degrees clockwise from where the camera looks. Zero is straight ahead. */
export function bearing(from: Point, to: Point, yaw: number): number {
  // Somebody on another floor is above or below a place on this one.
  const there = onMapOf(from, to)
  const turn = yaw - Math.atan2(there.x - from.x, there.z - from.z)
  return (Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI
}

export const sideOf = (degrees: number) =>
  Math.abs(degrees) < 40 ? 'ahead' : Math.abs(degrees) > 140 ? 'behind you' : degrees > 0 ? 'to your right' : 'to your left'

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

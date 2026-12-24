import { combatRules } from '../combat/rules.ts'
import { movementRules } from '../interns/movement.ts'
import { handOf } from '../items/inventory.ts'
import { itemNames, itemRules } from '../items/rules.ts'
import { isInGas } from '../lockout/pocket.ts'
import { roomNames, type RoomId } from '../office/office.ts'
import { watchersOfNia } from '../simulation/awareness.ts'
import { describeOffer, type OfferWords } from '../story/words.ts'
import { distance } from '../simulation/points.ts'
import type { GameState, Intern, InternId, Point, Prompt } from '../simulation/types.ts'

export const groundRooms = ['G1', 'G2', 'G3', 'G4'] as const satisfies readonly RoomId[]
export type RoomState = 'open' | 'closing' | 'sealed'

export type Hud = {
  health: number
  severe: boolean
  stamina: number
  heals: number
  slots: { name?: string; isInHand: boolean }[]
  hasRadio: boolean
  /** The rounds of a pistol in the hand. `reloading` runs from 0 to 1. */
  pistol?: { loaded: number; reserve: number; isAiming: boolean; reloading?: number }
  searchProgress?: number
  healProgress?: number
  exitProgress?: number
  knockedOutFor?: number
  internsLeft: number
  placesLeft: number
  closing?: { rooms: string; seconds: number; inside: boolean; next?: string; final?: string }
  /** The last safe circle. The seconds run to the first shrink, then to when nothing is left. */
  pocket?: { room: string; centre: Point; radius: number; seconds: number; isShrinking: boolean }
  inGas: boolean
  /** The doors of the player's room are shut, so no advice can help. */
  isTrapped: boolean
  /** The last blow the player took, for a moment after it. */
  hitBy?: { id: InternId; from: Point; at: number }
  /** The last blow the player landed, for a moment after it. */
  struck?: { id: InternId; at: number }
  prompt?: Prompt
  /** Signs of recent use beside Nia. */
  reading?: { text: string; isFresh: boolean }
  /** The nearest intern who knows about the player and is looking at them now. */
  watcher?: { id: InternId; position: Point }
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

function readPistol({ now }: GameState, nia: Intern): Hud['pistol'] {
  if (handOf(nia) !== 'pistol') return undefined
  const { loaded = 0, reserve = 0, isAiming = false, reloadingUntil } = nia
  return {
    loaded, reserve, isAiming,
    reloading: reloadingUntil === undefined ? undefined : Math.min(1, Math.max(0, 1 - (reloadingUntil - now) / combatRules.pistol.reloadSeconds)),
  }
}

/** Plain values for one frame. The rules change their state in place, so nothing here may point into it. */
export function readHud(state: GameState): Hud {
  const { nia } = state.interns
  const { warning, pocket } = state
  const isClosing = (room: RoomId) => warning?.closing.includes(room) ?? false
  const route = [...(warning?.routes[nia.room] ?? [])]
  const next = state.nextRoom ?? route[1]
  const final = route.at(-1)
  const interns: Intern[] = Object.values(state.interns)
  const others = interns.filter(each => each !== nia)
  const isRecent = ({ lastHit }: Intern) => lastHit !== undefined && state.now - lastHit.at < cueSeconds
  const struck = others.filter(each => isRecent(each) && each.lastHit!.by === 'nia').toSorted((a, b) => b.lastHit!.at - a.lastHit!.at)[0]
  const watcher = watchersOfNia(state)
    .toSorted((a, b) => distance(a.position, nia.position) - distance(b.position, nia.position))[0]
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
      rooms: warning.closing.map(room => roomNames[room]).join(' and '),
      seconds: Math.max(0, Math.ceil(warning.sealsAt - state.now)),
      inside: isClosing(nia.room),
      next: next && roomNames[next],
      final: final && final !== next ? roomNames[final] : undefined,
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
    prompt: state.prompt && { ...state.prompt },
    reading: state.reading && { text: state.reading.text, isFresh: state.reading.secondsAgo !== undefined },
    watcher: watcher && { id: watcher.id, position: { ...watcher.position } },
    rooms: groundRooms.map(id => ({
      id, name: roomNames[id], isNext: id === next,
      state: !state.open.includes(id) ? 'sealed' : isClosing(id) ? 'closing' : 'open',
    })),
    route: route.length ? route : next ? [nia.room, next] : [],
    player: { position: { ...nia.position }, facing: nia.facing, room: nia.room },
    offer: describeOffer(state),
  }
}

/** Degrees clockwise from where the camera looks. Zero is straight ahead. */
export function bearing(from: Point, to: Point, yaw: number): number {
  const turn = yaw - Math.atan2(to.x - from.x, to.z - from.z)
  return (Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI
}

export const sideOf = (degrees: number) =>
  Math.abs(degrees) < 40 ? 'ahead' : Math.abs(degrees) > 140 ? 'behind you' : degrees > 0 ? 'to your right' : 'to your left'

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

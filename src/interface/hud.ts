import { movementRules } from '../interns/movement.ts'
import { roomNames, type RoomId } from '../office/office.ts'
import type { GameState, Intern, OfferChoice, Point, Prompt } from '../simulation/types.ts'

export const groundRooms = ['G1', 'G2', 'G3', 'G4'] as const satisfies readonly RoomId[]
export type RoomState = 'open' | 'closing' | 'sealed'

export type Hud = {
  health: number
  severe: boolean
  stamina: number
  heals: number
  healProgress?: number
  knockedOutFor?: number
  internsLeft: number
  placesLeft: number
  closing?: { rooms: string; seconds: number; inside: boolean; next?: string; final?: string }
  inGas: boolean
  prompt?: Prompt
  isWatched: boolean
  rooms: { id: RoomId; name: string; state: RoomState; isNext: boolean }[]
  route: RoomId[]
  player: { position: Point; facing: number; room: RoomId }
  offerChoices?: OfferChoice[]
}

/** Plain values for one frame. The rules change their state in place, so nothing here may point into it. */
export function readHud(state: GameState): Hud {
  const { nia } = state.interns
  const { warning } = state
  const isClosing = (room: RoomId) => warning?.closing.includes(room) ?? false
  const route = [...(warning?.routes[nia.room] ?? [])]
  const next = state.nextRoom ?? route[1]
  const final = route.at(-1)
  const interns: Intern[] = Object.values(state.interns)
  return {
    health: nia.health,
    severe: nia.health < movementRules.severeBelow,
    stamina: nia.stamina,
    heals: nia.carrying.filter(item => item === 'heal').length,
    healProgress: nia.healProgress,
    knockedOutFor: nia.knockedOutUntil !== undefined && nia.knockedOutUntil > state.now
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
    inGas: !state.open.includes(nia.room),
    prompt: state.prompt && { ...state.prompt },
    isWatched: interns.some(each => each !== nia && !each.outcome && each.mood === 'confirmed'),
    rooms: groundRooms.map(id => ({
      id, name: roomNames[id], isNext: id === next,
      state: !state.open.includes(id) ? 'sealed' : isClosing(id) ? 'closing' : 'open',
    })),
    route: route.length ? route : next ? [nia.room, next] : [],
    player: { position: { ...nia.position }, facing: nia.facing, room: nia.room },
    offerChoices: state.offer.state === 'open' ? [...state.offer.choices] : undefined,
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

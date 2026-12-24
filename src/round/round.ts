import type { Warning } from '../lockout/lockout.ts'
import { roomIds, type RoomId } from '../office/office.ts'

export type Outcome = 'released' | 'escaped' | 'dead' | 'incapacitated'
export type Contender = {
  id: string
  room: RoomId
  health: number
  /** When a knocked-out intern wakes. Absent while awake. */
  wakesAt?: number
  outcome?: Outcome
}
export type Round = { now: number; contenders: Contender[]; open: Set<RoomId>; slots: number; warning?: Warning }

export const survivalSlots = 2
export const gasDamagePerSecond = 20
/** The clock adds up fractions, so times this close are the same moment. */
const sameMoment = 1e-6

export function startRound(places: Readonly<Record<string, RoomId>>, rooms: readonly RoomId[] = roomIds): Round {
  return {
    now: 0,
    contenders: Object.entries(places).map(([id, room]) => ({ id, room, health: 100 })),
    open: new Set(rooms),
    slots: survivalSlots,
  }
}

/** Interns still in the contest. A knockout still counts. */
export const activeContenders = (round: Round) => round.contenders.filter(contender => !contender.outcome)
export const isRoundOver = (round: Round) => round.slots === 0 || activeContenders(round).length === 0

/** Record one ending once, then release the rest if everyone left has a place. */
export function settle(round: Round, id: string, outcome: Exclude<Outcome, 'released'>): boolean {
  const contender = round.contenders.find(each => each.id === id)
  if (!contender || contender.outcome || isRoundOver(round)) return false
  contender.outcome = outcome
  if (outcome === 'escaped') round.slots -= 1
  releaseLast(round)
  return true
}

/** Everyone who dies at one moment dies before anyone is released. */
function die(round: Round, dying: readonly Contender[]) {
  if (dying.length === 0) return
  for (const contender of dying) contender.outcome = 'dead'
  releaseLast(round)
}

function releaseLast(round: Round) {
  const active = activeContenders(round)
  if (round.slots > 0 && active.length <= round.slots)
    for (const survivor of active) {
      survivor.outcome = 'released'
      round.slots -= 1
    }
}

/** Advance the clock. Gas also reaches anyone outside the last safe pocket. Gas resolves before a wake-up that is due at the same moment. */
export function advance(round: Round, seconds: number, outsidePocket?: ReadonlySet<string>): void {
  if (isRoundOver(round)) return
  const until = round.now + seconds
  if (round.warning && round.warning.sealsAt <= until + sameMoment) {
    const { closing, sealsAt } = round.warning
    for (const room of closing) round.open.delete(room)
    round.warning = undefined
    die(round, activeContenders(round).filter(({ room, wakesAt }) =>
      !round.open.has(room) && wakesAt !== undefined && wakesAt >= sealsAt - sameMoment))
    gas(round, Math.max(0, until - sealsAt), outsidePocket)
  } else gas(round, seconds, outsidePocket)
  for (const contender of activeContenders(round))
    if (contender.wakesAt !== undefined && contender.wakesAt <= until + sameMoment) contender.wakesAt = undefined
  round.now = until
}

function gas(round: Round, seconds: number, outsidePocket?: ReadonlySet<string>) {
  const exposed = activeContenders(round).filter(({ id, room }) => !round.open.has(room) || outsidePocket?.has(id))
  for (const contender of exposed)
    contender.health = Math.max(0, contender.health - gasDamagePerSecond * seconds)
  die(round, exposed.filter(contender => contender.health < sameMoment))
}

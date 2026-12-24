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
  const active = activeContenders(round)
  if (round.slots > 0 && active.length <= round.slots)
    for (const survivor of active) {
      survivor.outcome = 'released'
      round.slots -= 1
    }
  return true
}

/** Advance the clock. Gas resolves before a wake-up that is due at the same moment. */
export function advance(round: Round, seconds: number): void {
  if (isRoundOver(round)) return
  const until = round.now + seconds
  if (round.warning && round.warning.sealsAt <= until) {
    const { closing, sealsAt } = round.warning
    for (const room of closing) round.open.delete(room)
    round.warning = undefined
    for (const contender of round.contenders)
      if (!round.open.has(contender.room) && contender.wakesAt !== undefined && contender.wakesAt >= sealsAt)
        settle(round, contender.id, 'dead')
    gas(round, until - sealsAt)
  } else gas(round, seconds)
  for (const contender of activeContenders(round))
    if (contender.wakesAt !== undefined && contender.wakesAt <= until) contender.wakesAt = undefined
  round.now = until
}

function gas(round: Round, seconds: number) {
  for (const contender of round.contenders) {
    if (contender.outcome || round.open.has(contender.room)) continue
    contender.health = Math.max(0, contender.health - gasDamagePerSecond * seconds)
    if (contender.health === 0) settle(round, contender.id, 'dead')
  }
}

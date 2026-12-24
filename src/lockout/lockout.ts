import { crossingsFrom, isConnected, roomIds, routeTo, type RoomId } from '../office/office.ts'

export type Warning = {
  readonly closing: readonly RoomId[]
  readonly retained: readonly RoomId[]
  readonly routes: Readonly<Partial<Record<RoomId, readonly RoomId[]>>>
  readonly issuedAt: number
  readonly sealsAt: number
}

/** Best cut first: fewest displaced, shortest escape, farthest from the crowd, then room order. */
type Score = readonly [displaced: number, escape: number, nearness: number, order: number]

const isBetter = (left: Score, right: Score) => {
  const at = left.findIndex((value, index) => value !== right[index])
  return at >= 0 && left[at]! < right[at]!
}

/** Choose the rooms to close from where active interns stand, knocked-out interns included. */
export function chooseClosingRooms(open: ReadonlySet<RoomId>, crowd: readonly RoomId[], keep: number): RoomId[] {
  if (!isConnected(open)) throw new Error('The open rooms must be connected.')
  if (keep < 1 || keep >= open.size) throw new Error(`Cannot keep ${keep} of ${open.size} rooms.`)
  if (crowd.some(room => !open.has(room))) throw new Error('An active intern is in a sealed room.')

  const distances = new Map(roomIds.filter(room => open.has(room)).map(room => [room, crossingsFrom(room, open)]))
  const between = (from: RoomId, to: RoomId) => distances.get(from)!.get(to)!
  const retained = new Set(open)

  while (retained.size > keep) {
    let best: { room: RoomId; score: Score } | undefined
    for (const room of roomIds) {
      if (!retained.has(room)) continue
      const rest = new Set(retained)
      rest.delete(room)
      if (!isConnected(rest)) continue
      const displaced = crowd.filter(place => !rest.has(place))
      const escape = displaced.reduce((sum, place) => sum + Math.min(...[...rest].map(to => between(place, to))), 0)
      const distance = crowd.reduce((sum, place) => sum + between(room, place), 0)
      const score: Score = [displaced.length, escape, -distance, roomIds.indexOf(room)]
      if (!best || isBetter(score, best.score)) best = { room, score }
    }
    retained.delete(best!.room)
  }
  return roomIds.filter(room => open.has(room) && !retained.has(room))
}

/** Issue one warning. Its rooms and routes stay fixed until the cutoff. */
export function issueWarning(
  open: ReadonlySet<RoomId>, crowd: readonly RoomId[], keep: number, now: number, lead: number,
): Warning {
  const closing = chooseClosingRooms(open, crowd, keep)
  const retained = roomIds.filter(room => open.has(room) && !closing.includes(room))
  const routes = Object.fromEntries(
    closing.map(room => [room, Object.freeze(routeTo(room, new Set(retained), open)!)]),
  )
  return Object.freeze({
    closing: Object.freeze(closing), retained: Object.freeze(retained), routes: Object.freeze(routes),
    issuedAt: now, sealsAt: now + lead,
  })
}

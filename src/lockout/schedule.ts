import { advanceContest } from '../round/contest.ts'
import { neighbours, roomNames, type RoomId } from '../office/office.ts'
import { crossingBetween } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import type { Intern } from '../simulation/types.ts'
import { activeInterns, notify, type System } from '../simulation/world.ts'
import { issueWarning, type Warning } from './lockout.ts'
import { pacingFor } from './pacing.ts'
import { stepPocket } from './pocket.ts'

/**
 * Seconds behind the warning lead. The longest way out of any ground-floor room takes a severely injured
 * intern with no stamina under 8 seconds to walk or 14 to cross quietly. The tests walk every room.
 */
export const warningRules = {
  secondsToNotice: 8,
  /** The least time left on entering the open room. */
  reserve: { walk: 12, quiet: 5 },
  finalCall: 10,
} as const

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' })
const namesOf = (closing: readonly RoomId[]) => listed.format(closing.map(room => roomNames[room]))

/** Another door must be this many metres nearer before the arrow turns to it, or it would flicker halfway between two. */
const turnsAfter = 2

/** The planned way out, or a nearer door when several lead straight to a room that stays open. */
function wayOutOf({ room, position }: Intern, { routes, retained }: Warning, before: readonly RoomId[] | undefined): readonly RoomId[] | undefined {
  const planned = routes[room]
  if (planned?.length !== 2) return planned
  const metresTo = (next: RoomId) => {
    const { near, metres } = crossingBetween(room, next)!
    return distance(position, near) + metres
  }
  const current = before?.length === 2 && before[0] === room && retained.includes(before[1]!) ? before[1]! : planned[1]!
  const [nearest] = neighbours(room, new Set([room, ...retained])).toSorted((left, right) => metresTo(left) - metresTo(right))
  return [room, nearest && metresTo(nearest) < metresTo(current) - turnsAfter ? nearest : current]
}

/** Warn, seal and shrink, at the times that fit the size of the office this round began with. */
export const stepLockout: System = (world, _input, seconds) => {
  const { state } = world
  const { contractions: steps, pocket } = pacingFor(state.roundRooms.length)
  const next = steps.find(({ keep }) => keep < state.open.length)
  if (next && !state.warning && state.now >= next.at) {
    const open = new Set(state.open)
    const crowd = activeInterns(world).map(intern => intern.room).filter(room => open.has(room))
    state.warning = issueWarning(open, crowd, next.keep, state.now, next.lead)
    const { closing } = state.warning
    notify(world, { kind: 'pa', text: `Great work, team! ${namesOf(closing)} will close in ${next.lead} seconds. Please move along.` })
    world.events.emit('warning', { rooms: closing })
  }
  const { warning, now } = state
  advanceContest(world, seconds, stepPocket(world, seconds, pocket))
  if (warning) {
    const finalCallAt = warning.sealsAt - warningRules.finalCall
    if (now < finalCallAt && state.now >= finalCallAt)
      notify(world, { kind: 'pa', text: `Final call! ${namesOf(warning.closing)} will close in ${warningRules.finalCall} seconds.` })
    if (!state.warning)
      notify(world, { kind: 'pa', text: `Now closed: ${namesOf(warning.closing)}. Thank you for being a team player.` })
  }
  state.wayOut = state.warning && wayOutOf(state.interns.nia, state.warning, state.wayOut)
  state.nextRoom = state.wayOut?.[1]
}

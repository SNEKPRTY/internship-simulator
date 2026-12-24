import { advanceContest } from '../round/contest.ts'
import { roomNames, type RoomId } from '../office/office.ts'
import { rooms } from '../simulation/geometry.ts'
import { activeInterns, notify, type System } from '../simulation/world.ts'
import { issueWarning } from './lockout.ts'
import { pacingFor, type Pacing } from './pacing.ts'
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

const pacing = pacingFor(rooms.length)
export const { contractions } = pacing

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' })
const namesOf = (closing: readonly RoomId[]) => listed.format(closing.map(room => roomNames[room]))

/** The lockouts for one pacing. The game uses the one that fits its floor plan. */
export const lockoutWith = ({ contractions: steps, pocket }: Pacing): System => (world, _input, seconds) => {
  const { state } = world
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
  const route = state.warning?.routes[state.interns.nia.room]
  state.nextRoom = route?.[1]
}

export const stepLockout = lockoutWith(pacing)

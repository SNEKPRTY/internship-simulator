import { advanceContest } from '../round/contest.ts'
import { roomNames } from '../office/office.ts'
import { activeInterns, notify, type System } from '../simulation/world.ts'
import { issueWarning } from './lockout.ts'

/** When each warning comes and how many rooms stay open after it. Playtests set the final times. */
export const contractions = [
  { at: 60, keep: 3, lead: 45 },
  { at: 150, keep: 2, lead: 45 },
  { at: 240, keep: 1, lead: 45 },
] as const

export const stepLockout: System = (world, _input, seconds) => {
  const { state } = world
  const next = contractions.find(({ keep }) => keep < state.open.length)
  if (next && !state.warning && state.now >= next.at) {
    const open = new Set(state.open)
    const crowd = activeInterns(world).map(intern => intern.room).filter(room => open.has(room))
    state.warning = issueWarning(open, crowd, next.keep, state.now, next.lead)
    const names = state.warning.closing.map(room => roomNames[room]).join(' and ')
    notify(world, { kind: 'pa', text: `Great work, team! ${names} will close in ${next.lead} seconds. Please move along.` })
    world.events.emit('warning', { rooms: state.warning.closing })
  }
  advanceContest(world, seconds)
  const route = state.warning?.routes[state.interns.nia.room]
  state.nextRoom = route?.[1]
}

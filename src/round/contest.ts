import type { World } from '../simulation/world.ts'
import { internsOf } from '../simulation/world.ts'
import type { InternId } from '../simulation/types.ts'
import { advance, settle, type Outcome, type Round } from './round.ts'

/** Run the survival rules on the shared state, then report what changed. */
function withRound<Result>(world: World, change: (round: Round) => Result): Result {
  const { state, events } = world
  const before = internsOf(world).map(intern => ({ intern, outcome: intern.outcome, wakesAt: intern.knockedOutUntil }))
  const round: Round = {
    now: state.now, open: new Set(state.open), slots: state.slots, warning: state.warning,
    contenders: before.map(({ intern }) => ({
      id: intern.id, room: intern.room, health: intern.health, wakesAt: intern.knockedOutUntil, outcome: intern.outcome,
    })),
  }
  const result = change(round)
  const sealed = state.open.filter(room => !round.open.has(room))
  Object.assign(state, { now: round.now, open: [...round.open], slots: round.slots, warning: round.warning })
  for (const [index, { intern, outcome, wakesAt }] of before.entries()) {
    const after = round.contenders[index]!
    Object.assign(intern, { health: after.health, knockedOutUntil: after.wakesAt, outcome: after.outcome })
    if (after.outcome && after.outcome !== outcome) events.emit('outcome', { intern: intern.id, outcome: after.outcome })
    else if (!after.outcome && wakesAt !== undefined && after.wakesAt === undefined) events.emit('wake', { intern: intern.id })
  }
  if (sealed.length) events.emit('seal', { rooms: sealed })
  return result
}

/** The only way to end somebody's round. Returns false when it had already ended. */
export const endFor = (world: World, id: InternId, outcome: Exclude<Outcome, 'released'>) =>
  withRound(world, round => settle(round, id, outcome))

/** Move the round clock: cutoffs, gas, deaths and wake-ups. */
export const advanceContest = (world: World, seconds: number, outsidePocket?: ReadonlySet<InternId>) =>
  withRound(world, round => advance(round, seconds, outsidePocket))

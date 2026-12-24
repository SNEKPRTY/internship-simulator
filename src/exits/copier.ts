import { copierPosition } from '../simulation/geometry.ts'
import { canHear } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { Intern } from '../simulation/types.ts'
import { canAct, notify, type World } from '../simulation/world.ts'

const copierRoom = 'G4'
export const copierRules = {
  reach: 1.4,
  /** One run. It cannot start again before it ends. */
  runSeconds: 6,
  /** Loud enough for both rooms next door, by their doors. */
  heardWithin: 18,
} as const

export const canRunCopier = ({ state }: World, intern: Intern) =>
  canAct(intern) && intern.room === copierRoom && state.open.includes(copierRoom) &&
  distance(intern.position, copierPosition) <= copierRules.reach &&
  (state.copierRanAt === undefined || state.now >= state.copierRanAt + copierRules.runSeconds)

/** Make a noise at the copier. It gives rivals a place to look and nothing else. */
export function runCopier(world: World, intern: Intern): boolean {
  if (!canRunCopier(world, intern)) return false
  const { state, events } = world
  const { nia } = state.interns
  const position = { ...copierPosition }
  state.copierRanAt = state.now
  state.copierRanBy = intern.id
  events.emit('diversion', { position, by: intern.id, from: 'copier' })
  if (canAct(nia) && canHear(nia, { position, room: copierRoom }, copierRules.heardWithin, state))
    notify(world, { kind: 'sound', text: 'The copier runs loudly.', position })
  return true
}

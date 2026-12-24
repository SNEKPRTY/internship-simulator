import { copiers } from '../simulation/geometry.ts'
import { canHear } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { Intern } from '../simulation/types.ts'
import { canAct, notify, type World } from '../simulation/world.ts'

export const copierRules = {
  reach: 1.4,
  /** One run. It cannot start again before it ends. */
  runSeconds: 6,
  /** Loud enough for both rooms next door, by their doors. */
  heardWithin: 18,
} as const

/** The copier an intern could start now. Each one runs on its own. */
function readyCopier({ state }: World, intern: Intern) {
  const copier = copiers.find(({ room, position }) =>
    room === intern.room && distance(intern.position, position) <= copierRules.reach)
  if (!copier || !canAct(intern) || !state.open.includes(copier.room)) return undefined
  const last = state.copierRuns?.[copier.room]
  return last && state.now < last.at + copierRules.runSeconds ? undefined : copier
}

export const canRunCopier = (world: World, intern: Intern) => readyCopier(world, intern) !== undefined

/** Make a noise at the copier. It gives rivals a place to look and nothing else. */
export function runCopier(world: World, intern: Intern): boolean {
  const copier = readyCopier(world, intern)
  if (!copier) return false
  const { state, events } = world
  const { nia } = state.interns
  const position = { ...copier.position }
  state.copierRuns = { ...state.copierRuns, [copier.room]: { at: state.now, by: intern.id } }
  events.emit('diversion', { position, by: intern.id, from: 'copier' })
  if (canAct(nia) && canHear(nia, { position, room: copier.room }, copierRules.heardWithin, state))
    notify(world, { kind: 'sound', text: 'The copier runs loudly.', position })
  return true
}

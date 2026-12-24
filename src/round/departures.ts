import { nameOf } from '../combat/fighters.ts'
import { isKnownToNia } from '../combat/reports.ts'
import type { InternId } from '../simulation/types.ts'
import { activeInterns, internsOf, notify, type System, type World } from '../simulation/world.ts'

const counted = new WeakMap<World, Set<InternId>>()

/** The count on the screen never drops without a word. Combat names whoever Nia saw fall, and the PA announces an escape. */
export const stepDepartures: System = world => {
  const isGone = internsOf(world).filter(({ outcome }) => outcome)
  const before = counted.get(world)
  counted.set(world, new Set(isGone.map(({ id }) => id)))
  if (!before) return
  const news = isGone.filter(({ id, outcome }) => !before.has(id) && id !== 'nia' && (outcome === 'dead' || outcome === 'incapacitated'))
  // Combat names somebody when Nia sees either of the two, so this has to count the same way.
  const seen = news.filter(intern => isKnownToNia(world, intern, ...(intern.endedBy ? [world.state.interns[intern.endedBy.by]] : [])))
  const unseen = news.length - seen.length
  const left = activeInterns(world).length
  const count = left === 1 ? '1 intern is left.' : `${left} interns are left.`
  for (const { id, endedBy } of seen) if (!endedBy) notify(world, { kind: 'status', text: `${nameOf(id)} is dead. ${count}` })
  if (unseen) notify(world, { kind: 'status', text: `${unseen === 1 ? 'Somebody is' : `${unseen} interns are`} out of the contest. ${count}` })
}

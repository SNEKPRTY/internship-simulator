import { roomNames } from '../office/office.ts'
import { barriersFor, rooms } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { pick } from '../simulation/random.ts'
import type { GameState, Intern, InternId, Point, Pocket } from '../simulation/types.ts'
import { activeInterns, notify, type World } from '../simulation/world.ts'
import { pacingFor, type Pacing } from './pacing.ts'

/** On one floor the last room empties at under 0.3 metres a second. A severely injured intern is faster even when quiet. */
export const pocketRules = { ...pacingFor(rooms.length).pocket, clearFloor: 1, cueEvery: 15 } as const

/** Whether gas reaches an intern now, in a sealed room or outside the last safe pocket. */
export const isInGas = ({ open, pocket }: GameState, intern: Intern) =>
  !open.includes(intern.room) || (pocket !== undefined && distance(intern.position, pocket.centre) > pocket.radius)

const isClearFloor = ({ x, z }: Point, state: GameState) =>
  !barriersFor(state.open).standing.some(box =>
    x > box.minX - pocketRules.clearFloor && x < box.maxX + pocketRules.clearFloor &&
    z > box.minZ - pocketRules.clearFloor && z < box.maxZ + pocketRules.clearFloor)

function openPocket(world: World, { waitSeconds, shrinkSeconds }: Pacing['pocket']): Pocket {
  const { state, random } = world
  const room = state.open[0]!
  const { minX, maxX, minZ, maxZ } = rooms.find(({ id }) => id === room)!.bounds
  const places: Point[] = []
  for (let x = minX + 1.5; x < maxX; x++)
    for (let z = minZ + 1.5; z < maxZ; z++) if (isClearFloor({ x, z }, state)) places.push({ x, z })
  const centre = pick(random, places)
  const startRadius = Math.max(...[minX, maxX].flatMap(x => [minZ, maxZ].map(z => distance(centre, { x, z }))))
  const shrinksAt = state.now + waitSeconds
  notify(world, {
    kind: 'pa',
    text: `Too many interns are still here. In ${waitSeconds} seconds, the safe area in ${roomNames[room]} will shrink. Please follow the clean air.`,
  })
  return { room, centre, radius: startRadius, startRadius, shrinksAt, endsAt: shrinksAt + shrinkSeconds }
}

/** Shrink the last safe area, so that a round always ends. Returns everyone the gas reaches in the open room. */
export function stepPocket(world: World, seconds: number, times: Pacing['pocket']): ReadonlySet<InternId> {
  const { state } = world
  const active = activeInterns(world)
  if (!state.pocket && state.open.length === 1 && active.length > state.slots) state.pocket = openPocket(world, times)
  const { pocket, now } = state
  if (!pocket) return new Set()
  const left = (pocket.endsAt - now) / (pocket.endsAt - pocket.shrinksAt)
  // Below zero, so that nobody can stand on the exact centre forever.
  pocket.radius = left > 0 ? pocket.startRadius * Math.min(1, left) : -1
  const sinceOpened = now - (pocket.shrinksAt - times.waitSeconds)
  if (left > 0 && sinceOpened % pocketRules.cueEvery < seconds)
    notify(world, { kind: 'sound', text: 'Clean air hisses from a vent.', position: { ...pocket.centre } })
  return new Set(active.filter(intern => isInGas(state, intern)).map(({ id }) => id))
}

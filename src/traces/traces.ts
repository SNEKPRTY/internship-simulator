import type { RoomId } from '../office/office.ts'
import { copiers, doorBetween, doorCentre, doors } from '../simulation/geometry.ts'
import { hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import type { GameState, Intern, InternId, Point, Reading, ThingKind } from '../simulation/types.ts'
import { canAct, internsOf, type System, type World } from '../simulation/world.ts'

export const traceRules = {
  /** How close Nia has to be, from the middle of the thing. */
  reach: 2.2,
  /** How long she looks before she can tell. Running past tells her nothing. */
  checkSeconds: 0.6,
  /** Older signs are gone. */
  fadesAfter: 120,
} as const

/** People stand at the front of a machine, not inside it. */
type Thing = { id: string; kind: ThingKind; name?: string; position: Point; front?: Point }
export const doorThing = (door: (typeof doors)[number]): Thing =>
  ({ id: `door ${door.id}`, kind: 'door', position: doorCentre(door) })
export const things: readonly Thing[] = [
  ...doors.map(doorThing), ...copiers.map(({ room, position, turn }): Thing => ({
    id: `copier ${room}`, kind: 'copier', position,
    front: { x: position.x, z: position.z + (turn === 2 ? 0.85 : -0.85) },
  })),
]

/** Record that somebody finished using a thing. Nia knows what she did herself, so only others leave signs for her. */
export function leaveTrace({ state, events }: World, { id, kind }: Pick<Thing, 'id' | 'kind'>, by: InternId): void {
  if (by !== 'nia') (state.traces ??= {})[id] = state.now
  events.emit('used', { intern: by, thing: id, kind })
}

/** What the signs say. The rules decide this, so the screen never knows more than Nia does. */
export function wordsFor(name: string, secondsAgo?: number): string {
  if (secondsAgo === undefined) return `No sign that anyone else used this ${name} lately.`
  const age = secondsAgo >= 60 ? 'over a minute'
    : secondsAgo < 7.5 ? 'a few seconds' : `about ${Math.round(secondsAgo / 10) * 10} seconds`
  return `Someone used this ${name} ${age} ago.`
}

type Memory = {
  rooms: Map<Intern, RoomId>
  copierRuns?: GameState['copierRuns']
  checking?: { thing: string; seconds: number }
}
const memories = new WeakMap<GameState, Memory>()

function noticeUse(world: World, memory: Memory) {
  const { state } = world
  for (const intern of internsOf(world)) {
    const before = memory.rooms.get(intern)
    memory.rooms.set(intern, intern.room)
    const door = before && before !== intern.room ? doorBetween(before, intern.room) : undefined
    if (door) leaveTrace(world, doorThing(door), intern.id)
  }
  if (state.copierRuns === memory.copierRuns) return
  for (const { room } of copiers) {
    const run = state.copierRuns?.[room]
    if (run && run.at !== memory.copierRuns?.[room]?.at) leaveTrace(world, { id: `copier ${room}`, kind: 'copier' }, run.by)
  }
  memory.copierRuns = state.copierRuns
}

function nearestThing(state: GameState): Thing | undefined {
  const { interns: { nia }, shelves = [] } = state
  // The copier hides its own middle, so the view stops just short of the thing.
  const canStudy = ({ position }: Thing) => {
    const metres = distance(nia.position, position)
    if (metres > traceRules.reach) return false
    const share = Math.max(0, metres - 0.75) / Math.max(metres, 0.01)
    const edge = {
      x: nia.position.x + (position.x - nia.position.x) * share, z: nia.position.z + (position.z - nia.position.z) * share,
    }
    return hasClearView(nia.position, { position: edge, isQuiet: false }, state)
  }
  const supplies = shelves.map(({ id, name, position }): Thing => ({ id, kind: 'shelf', name, position }))
  return [...things, ...supplies].filter(canStudy).toSorted((left, right) =>
    distance(nia.position, left.position) - distance(nia.position, right.position))[0]
}

function read({ traces, now }: GameState, { id, kind, name = kind, position }: Thing): Reading {
  const usedAt = traces?.[id]
  const secondsAgo = usedAt === undefined || now - usedAt > traceRules.fadesAfter ? undefined : now - usedAt
  return { thing: id, kind, position: { ...position }, secondsAgo, text: wordsFor(name, secondsAgo) }
}

/** Nia's edge: beside a door, a shelf or the copier, she can tell how lately somebody used it, but not who. */
export const stepTraces: System = (world, _input, seconds) => {
  const { state } = world
  const { nia } = state.interns
  const memory: Memory = memories.get(state) ?? { rooms: new Map() }
  memories.set(state, memory)
  noticeUse(world, memory)

  const thing = canAct(nia) && nia.gait !== 'sprint' ? nearestThing(state) : undefined
  if (!thing) {
    state.reading = memory.checking = undefined
    return
  }
  const { checking } = memory
  const before = checking?.thing === thing.id ? checking.seconds : 0
  const spent = before + seconds
  memory.checking = { thing: thing.id, seconds: spent }
  state.reading = spent >= traceRules.checkSeconds ? read(state, thing) : undefined
  if (state.reading && before < traceRules.checkSeconds)
    world.events.emit('inspect', { thing: thing.id, kind: thing.kind, secondsAgo: state.reading.secondsAgo })
}

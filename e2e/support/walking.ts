import { toWorld } from '../../src/interface/controls.ts'
import { chooseClosingRooms } from '../../src/lockout/lockout.ts'
import type { RoomId } from '../../src/office/office.ts'
import { findPath, pathLength } from '../../src/simulation/navigation.ts'
import { rooms } from '../../src/simulation/geometry.ts'
import { direction, distance, facingOf } from '../../src/simulation/points.ts'
import { createSimulation } from '../../src/simulation/simulation.ts'
import { idleInput, tickSeconds, type GameState, type Point, type StartKind } from '../../src/simulation/types.ts'

export const roomMiddles: Partial<Record<RoomId, Point>> = {
  G1: { x: 7, z: 6 }, G2: { x: 20, z: 6 }, G3: { x: 7, z: 18 }, G4: { x: 20, z: 18 },
}

const isDown = (keys: readonly string[], key: string) => Number(keys.includes(key))
/** Where the keys take Nia while the camera looks along this yaw. */
const moveOf = (keys: readonly string[], yaw: number) =>
  toWorld(isDown(keys, 'KeyD') - isDown(keys, 'KeyA'), isDown(keys, 'KeyW') - isDown(keys, 'KeyS'), yaw)

const waysToWalk = [
  ['KeyW'], ['KeyW', 'KeyD'], ['KeyD'], ['KeyS', 'KeyD'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyW', 'KeyA'],
] as const

/** The keys that come closest to a direction in the world. The tests never turn the camera themselves. */
export function keysTowards({ x, z }: Point, yaw: number): readonly string[] {
  const fit = (keys: readonly string[]) => {
    const move = moveOf(keys, yaw)
    return move.x * x + move.z * z
  }
  return waysToWalk.reduce<readonly string[]>((best, keys) => fit(keys) > fit(best) ? keys : best, waysToWalk[0])
}

/** The game turns the camera to whoever waits for an answer when a scene ends. */
export const yawAfterScene = ({ offer, interns }: Pick<GameState, 'offer' | 'interns'>, yaw: number) =>
  offer.state === 'open' && offer.terms
    ? facingOf(direction(interns.nia.position, interns[offer.terms.offeredBy].position)) : yaw

/** The place in Nia's room with the longest walk out, wherever the furniture stands. */
export function farthestFromSafety({ interns, open, nextRoom }: GameState): Point {
  const { bounds } = rooms.find(({ id }) => id === interns.nia.room)!
  const way = roomMiddles[nextRoom!]!
  let best = { place: interns.nia.position, metres: 0 }
  for (let x = bounds.minX + 0.5; x < bounds.maxX; x++)
    for (let z = bounds.minZ + 0.5; z < bounds.maxZ; z++) {
      const place = { x, z }
      // A path ends short of a place that furniture covers.
      if (findPath(interns.nia.position, place, open)?.at(-1) !== place) continue
      const path = findPath(place, way, open)
      const metres = path ? pathLength(place, path) : 0
      if (metres > best.metres) best = { place, metres }
    }
  return best.place
}

/** The rooms the rules would close if they chose again from where everyone stands now. */
export function closingIfChosenNow({ interns, open, warning }: Pick<GameState, 'interns' | 'open' | 'warning'>): RoomId[] {
  const crowd = Object.values(interns).filter(({ outcome }) => !outcome).map(({ room }) => room).filter(room => open.includes(room))
  return chooseClosingRooms(new Set(open), crowd, warning!.retained.length)
}

/** Keys to hold for a number of ticks. A move ends early when a scene opens, and the player skips it. */
export type Move = { keys: readonly string[]; ticks: number }
const ticksPerChoice = 6

/** The rules without a screen, played with the same keys and skipped scenes as in the browser. */
function openRound(seed: number, kind: StartKind) {
  const { state, step } = createSimulation(seed, kind)
  let yaw = state.interns.nia.facing
  return {
    state,
    keysTo(goal: Point | undefined): readonly string[] {
      const { position } = state.interns.nia
      if (!goal || distance(position, goal) < 0.4) return []
      const next = findPath(position, goal, state.open)?.[0]
      return next ? keysTowards(direction(position, next), yaw) : []
    },
    /** Hold keys until the next choice, or until a scene has been skipped. */
    hold(keys: readonly string[]): Move {
      const move = moveOf(keys, yaw)
      let ticks = 0
      while (ticks < ticksPerChoice && state.phase === 'playing' && !state.scenes.playing) {
        step({ ...idleInput, move })
        ticks += 1
      }
      while (state.scenes.playing) {
        yaw = yawAfterScene(state, yaw)
        step({ ...idleInput, sceneFinished: true })
      }
      return { keys, ticks }
    },
  }
}

/** A round where Nia can walk into a closing room, and the rules would close another if they chose again. */
export function seedWhereMovingMatters(kind: StartKind): number {
  for (let seed = 1; seed <= 100; seed++) {
    const { state, hold, keysTo } = openRound(seed, kind)
    while (!state.warning && state.phase === 'playing') hold([])
    const { warning } = state
    const goal = warning?.closing[0]
    if (!warning || !goal || warning.closing.includes(state.interns.nia.room)) continue
    while (state.now < warning.sealsAt - 5 && state.phase === 'playing' && state.interns.nia.room !== goal) hold(keysTo(roomMiddles[goal]))
    if (state.interns.nia.room === goal && closingIfChosenNow({ ...state, warning }).join() !== warning.closing.join()) return seed
  }
  throw new Error(`Nia's place never changes the choice from ${kind}.`)
}

/** Play one round by only following the warnings, and write down the keys. */
function play(seed: number, kind: StartKind) {
  const { state, hold, keysTo } = openRound(seed, kind)
  const moves: Move[] = []
  while (state.phase === 'playing' && state.now < 900) {
    const { nextRoom, pocket } = state
    moves.push(hold(keysTo(pocket?.centre ?? (nextRoom && roomMiddles[nextRoom]))))
  }
  return { state, moves: moves.reduce<Move[]>(joinMoves, []) }
}

/** A scene cuts a move short, so only full moves join the one before. */
function joinMoves(moves: Move[], move: Move): Move[] {
  const last = moves.at(-1)
  if (last && last.ticks % ticksPerChoice === 0 && last.keys.join() === move.keys.join()) last.ticks += move.ticks
  else moves.push({ ...move })
  return moves
}

/** Rounds with rivals can go either way, so find one that ends in a release and return how it was played. */
export function findWinningRound(kind: StartKind): { seed: number; moves: Move[]; seconds: number } {
  for (let seed = 1; seed <= 40; seed++) {
    const { state, moves } = play(seed, kind)
    if (state.interns.nia.outcome === 'released') return { seed, moves, seconds: state.now }
  }
  throw new Error(`Nobody wins from ${kind} by following the warnings.`)
}

export const millisecondsFor = (ticks: number) => ticks * tickSeconds * 1000

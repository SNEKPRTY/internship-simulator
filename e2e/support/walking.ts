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

/** The keys for a direction in the world. The camera starts looking along +Z, where right is -X, and the tests never turn it. */
export function keysTowards({ x, z }: Point): string[] {
  const keys: string[] = []
  if (z > 0.38) keys.push('KeyW')
  if (z < -0.38) keys.push('KeyS')
  if (x < -0.38) keys.push('KeyD')
  if (x > 0.38) keys.push('KeyA')
  return keys
}

/** Where to walk next. Like the rivals, it skips a point she has as good as reached, or she would step to and fro over it. */
export function nextPoint(from: Point, goal: Point, open: GameState['open']): Point | undefined {
  const path = findPath(from, goal, open)
  return path?.find(point => distance(from, point) >= 0.15) ?? path?.at(-1)
}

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

/** Keys to hold for a number of ticks. A move ends early when a film starts. */
export type Move = { keys: readonly string[]; ticks: number }
const ticksPerChoice = 6

function keysToSafety(state: GameState, yaw: number): string[] {
  const { nextRoom, pocket } = state
  return keysTo(state, pocket?.centre ?? (nextRoom && roomMiddles[nextRoom]), yaw)
}

function keysTo({ interns, open }: GameState, goal: Point | undefined, yaw = 0): string[] {
  const { position } = interns.nia
  if (!goal || distance(position, goal) < 0.4) return []
  const next = nextPoint(position, goal, open)
  if (!next) return []
  const { x, z } = direction(position, next)
  return keysTowards({ x: x * Math.cos(yaw) - z * Math.sin(yaw), z: x * Math.sin(yaw) + z * Math.cos(yaw) })
}

function moveOf(keys: readonly string[], yaw = 0) {
  const isDown = (key: string) => Number(keys.includes(key))
  return toWorld(isDown('KeyD') - isDown('KeyA'), isDown('KeyW') - isDown('KeyS'), yaw)
}

/** A round where Nia can walk into a closing room, and the rules would close another if they chose again. */
export function seedWhereMovingMatters(kind: StartKind): number {
  for (let seed = 1; seed <= 100; seed++) {
    const { state, step } = createSimulation(seed, kind)
    // The clock stands still in a film, so a round that has one by now is no use here.
    while (!state.warning && state.phase === 'playing' && !state.scenes.playing)
      // The test looks once a second too. A different start of the walk is a different round.
      for (let tick = 0; tick < 60; tick++) step(idleInput)
    const { warning } = state
    const goal = warning?.closing[0]
    if (!warning || !goal || warning.closing.includes(state.interns.nia.room)) continue
    while (state.now < warning.sealsAt - 5 && state.phase === 'playing' && !state.scenes.playing && state.interns.nia.room !== goal) {
      const move = moveOf(keysTo(state, roomMiddles[goal]))
      for (let tick = 0; tick < ticksPerChoice; tick++) step({ ...idleInput, move })
    }
    if (state.interns.nia.room === goal && closingIfChosenNow({ ...state, warning }).join() !== warning.closing.join()) return seed
  }
  throw new Error(`Nia's place never changes the choice from ${kind}.`)
}

/** Play one round by only following the warnings, and write down the keys. */
function play(seed: number, kind: StartKind) {
  const { state, step } = createSimulation(seed, kind)
  const moves: Move[] = []
  let yaw = 0
  while (state.phase === 'playing' && state.now < 900) {
    const hasFilm = state.scenes.playing !== undefined
    while (state.scenes.playing) {
      // The game turns the camera to whoever waits for an answer, and ends the film with a tick of its own.
      const { offer: { state: stage, terms }, interns } = state
      if (stage === 'open' && terms) yaw = facingOf(direction(interns.nia.position, interns[terms.offeredBy].position))
      step({ ...idleInput, sceneFinished: true })
    }
    const keys = keysToSafety(state, yaw)
    const move = moveOf(keys, yaw)
    const last = moves.at(-1)
    let ticks = 0
    do {
      step({ ...idleInput, move })
      ticks += 1
    } while (ticks < ticksPerChoice && state.phase === 'playing' && !state.scenes.playing)
    if (last && !hasFilm && last.keys.join() === keys.join()) last.ticks += ticks
    else moves.push({ keys, ticks })
  }
  return { state, moves }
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

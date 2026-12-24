import { expect, test } from 'bun:test'
import { movementRules, type Gait } from '../interns/movement.ts'
import { roomIds, routeTo, type RoomId } from '../office/office.ts'
import { barriersFor, internRadius, rooms } from '../simulation/geometry.ts'
import { findPath, pathLength } from '../simulation/navigation.ts'
import { direction, distance } from '../simulation/points.ts'
import { createStillRound } from './still-round.ts'
import { idleInput, tickSeconds, type Point, type Simulation } from '../simulation/types.ts'
import { oneFloor } from './pacing.ts'
import { warningRules } from './schedule.ts'

const { contractions } = oneFloor

const ground: RoomId[] = ['G1', 'G2', 'G3', 'G4']
/** A clear place near the middle of each room. */
const middles: Partial<Record<RoomId, Point>> = { G1: { x: 7, z: 7 }, G2: { x: 20, z: 7.7 }, G3: { x: 7, z: 19 }, G4: { x: 19, z: 17 } }
const middleOf = (id: RoomId) => ({ ...middles[id]! })
const run = ({ step }: Simulation, seconds: number) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(idleInput)
}
const texts = ({ state }: Simulation) => state.notices.filter(({ kind }) => kind === 'pa').map(({ text }) => text)

/** The place in a room with the longest walk to the next one. */
function furthestPlace(id: RoomId, goal: Point, open: readonly RoomId[]): Point {
  const { bounds } = rooms.find(room => room.id === id)!
  const barriers = barriersFor(open)
  let furthest = { metres: 0, place: middleOf(id) }
  for (let x = bounds.minX + 0.5; x < bounds.maxX; x++)
    for (let z = bounds.minZ + 0.5; z < bounds.maxZ; z++) {
      const place = { x, z }
      if (barriers.standing.some(box => x > box.minX - internRadius && x < box.maxX + internRadius &&
        z > box.minZ - internRadius && z < box.maxZ + internRadius)) continue
      const path = findPath(place, goal, open)
      const metres = path ? pathLength(place, path) : 0
      if (metres > furthest.metres) furthest = { metres, place }
    }
  return furthest.place
}

/** Every way the ground floor can shrink by one room, with the room that closes. */
const closures = [ground, ...ground.map(gone => ground.filter(room => room !== gone))].flatMap(open =>
  open.flatMap(closing => {
    const retained = open.filter(room => room !== closing)
    const route = routeTo(closing, new Set(retained), new Set(open))
    return route ? [{ open, closing, retained, route }] : []
  }))

/** Seconds left when a severely injured, tired Nia enters the room that stays, after a slow start. */
function reserveAfter(closure: (typeof closures)[number], lead: number, gait: Gait): number {
  const { open, closing, retained, route } = closure
  const simulation = createStillRound(5, 'severely-injured')
  const { state } = simulation
  const goal = middleOf(route.at(-1)!)
  state.now = 1000
  state.open = [...open]
  Object.assign(state.interns.nia, { position: furthestPlace(closing, goal, open), room: closing, stamina: 0 })
  for (const rival of [state.interns.celeste, state.interns.aaron, state.interns.marisol])
    Object.assign(rival, { position: middleOf(retained[0]!), room: retained[0]! })
  state.warning = { closing: [closing], retained, routes: { [closing]: route }, issuedAt: state.now, sealsAt: state.now + lead }
  const { sealsAt } = state.warning
  run(simulation, warningRules.secondsToNotice)
  const path = findPath(state.interns.nia.position, goal, state.open)!
  while (state.interns.nia.room === closing && state.now < sealsAt) {
    const { position } = state.interns.nia
    if (path.length > 1 && distance(position, path[0]!) < 0.06) path.shift()
    simulation.step({ ...idleInput, move: direction(position, path[0]!), quiet: gait === 'quiet' })
  }
  expect(state.interns.nia.room).not.toBe(closing)
  expect(state.interns.nia.health).toBeLessThan(movementRules.severeBelow)
  return sealsAt - state.now
}

test.each(closures)('from the furthest corner of $closing, $open.length rooms open, a severely injured and tired player gets out in time', closure => {
  for (const lead of new Set(contractions.map(each => each.lead))) {
    const walking = reserveAfter(closure, lead, 'walk')
    const quiet = reserveAfter(closure, lead, 'quiet')
    expect(walking).toBeGreaterThan(warningRules.reserve.walk)
    expect(quiet).toBeGreaterThan(warningRules.reserve.quiet)
    expect(quiet).toBeLessThan(walking)
  }
})

test('those cases close every room', () => {
  expect(new Set(closures.map(({ closing }) => closing))).toEqual(new Set(ground))
})

test('the first warning comes on time and its rooms stay fixed while people move', () => {
  const simulation = createStillRound(5, 'normal')
  const { state } = simulation
  run(simulation, contractions[0].at - 0.5)
  expect(state.warning).toBeUndefined()
  run(simulation, 1)
  const issued = state.warning!
  expect(issued.sealsAt - issued.issuedAt).toBeCloseTo(contractions[0].lead)
  Object.assign(state.interns.nia, { position: middleOf(issued.closing[0]!), room: issued.closing[0]! })
  run(simulation, 5)
  expect(state.warning).toBe(issued)
  expect(state.nextRoom).toBe(issued.routes[issued.closing[0]!]![1])
})

test('a final call comes once, and the seal is announced', () => {
  const simulation = createStillRound(5, 'before-warning')
  run(simulation, 3 + contractions[0].lead - warningRules.finalCall - 2)
  expect(texts(simulation)).toHaveLength(1)
  run(simulation, 2)
  expect(texts(simulation)).toHaveLength(2)
  expect(texts(simulation)[1]).toContain(`${warningRules.finalCall} seconds`)
  run(simulation, warningRules.finalCall)
  expect(simulation.state.open).toHaveLength(3)
  expect(texts(simulation)).toHaveLength(3)
  expect(texts(simulation)[2]).toContain('Now closed')
})

test('each contraction leaves time before the next warning', () => {
  for (const [index, { at, lead, keep }] of contractions.entries()) {
    const next = contractions[index + 1]
    if (!next) continue
    expect(next.at).toBeGreaterThan(at + lead)
    expect(next.keep).toBeLessThan(keep)
  }
  expect(roomIds.length).toBeGreaterThan(contractions[0].keep)
})

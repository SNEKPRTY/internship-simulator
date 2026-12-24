import { expect, test } from 'bun:test'
import { neighbours, roomIds, routeTo, type RoomId } from '../office/office.ts'
import { crossingBetween, flights, onMapOf } from '../simulation/geometry.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { reserveAfter } from './walk-out.ts'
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

/** Every way the ground floor can shrink by one room, with the room that closes. */
const closures = [ground, ...ground.map(gone => ground.filter(room => room !== gone))].flatMap(open =>
  open.flatMap(closing => {
    const retained = open.filter(room => room !== closing)
    const route = routeTo(closing, new Set(retained), new Set(open))
    return route ? [{ open, closing, retained, route }] : []
  }))

test.each(closures)('from the furthest corner of $closing, $open.length rooms open, a severely injured and tired player gets out in time', ({ closing, retained, route }) => {
  const warning = { closing: [closing], retained, routes: { [closing]: route } }
  for (const lead of new Set(contractions.map(each => each.lead))) {
    const walking = reserveAfter(warning, closing, lead, 'walk')
    const quiet = reserveAfter(warning, closing, lead, 'quiet')
    expect(walking).toBeGreaterThan(warningRules.reserve.walk)
    expect(quiet).toBeGreaterThan(warningRules.reserve.quiet)
    expect(quiet).toBeLessThan(walking)
    expect(reserveAfter(warning, closing, lead, 'walk', true)).toBeGreaterThan(warningRules.reserve.walk)
    expect(reserveAfter(warning, closing, lead, 'quiet', true)).toBeGreaterThan(warningRules.reserve.quiet)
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
  expect(issued.retained).toContain(state.nextRoom!)
})

test('the arrow points to the nearest way out, and does not flicker between two', () => {
  const simulation = createStillRound(5, 'normal')
  const { state } = simulation
  run(simulation, contractions[0].at + 0.5)
  const [closing] = state.warning!.closing
  const doors = neighbours(closing!, new Set(ground)).map(next => ({ next, at: crossingBetween(closing!, next)!.near }))
  const stand = (position: Point) => {
    Object.assign(state.interns.nia, { position: { ...position }, room: closing })
    run(simulation, tickSeconds)
    return state.nextRoom
  }
  const [one, other] = doors as [typeof doors[number], typeof doors[number]]
  expect(stand(one.at)).toBe(one.next)
  expect(stand(other.at)).toBe(other.next)
  // Just past halfway between the two, it keeps to the one it showed.
  const towardsOne = { x: other.at.x + (one.at.x - other.at.x) * 0.52, z: other.at.z + (one.at.z - other.at.z) * 0.52 }
  expect(stand(towardsOne)).toBe(other.next)
})

test.each(flights.flatMap(({ between: [lower, upper] }) => [[lower, upper], [upper, lower]] as const))('on the stairs from %s to %s, the arrow does not turn back', (from, to) => {
  const simulation = createSimulation(5, 'whole-office')
  const { state } = simulation
  const beside = neighbours(from, new Set(roomIds))
  const closing = state.open.filter(room => !beside.includes(room))
  state.warning = { closing, retained: beside, routes: { [from]: [from, to] }, issuedAt: state.now, sealsAt: state.now + 60 }
  const { near, far, metres } = crossingBetween(from, to)!
  const end = onMapOf(near, far)
  let isChosen = false
  for (let share = 0; share < 0.5; share += 0.02) {
    const position = { x: near.x + (end.x - near.x) * share, z: near.z }
    Object.assign(state.interns.nia, { position, room: from })
    run(simulation, tickSeconds)
    // At the first steps another way out can still be the nearest one.
    if (isChosen) expect({ metres: Math.round(share * metres), next: state.nextRoom }).toEqual({ metres: Math.round(share * metres), next: to })
    isChosen = state.nextRoom === to
  }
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

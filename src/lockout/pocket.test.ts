import { expect, test } from 'bun:test'
import type { RoomId } from '../office/office.ts'
import { barriersFor, internRadius, roomOf, rooms } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { createStillRound } from './still-round.ts'
import { idleInput, tickSeconds, type InternId, type Point, type Simulation } from '../simulation/types.ts'
import { isInGas, pocketRules } from './pocket.ts'
import { contractions } from './schedule.ts'

const step = (simulation: Simulation, seconds: number) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) simulation.step(idleInput)
}
const everyone: InternId[] = ['nia', 'celeste', 'aaron', 'marisol']
const place = ({ state }: Simulation, id: InternId, position: Point) =>
  Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
/** Clear floor in each room, apart enough to tell the interns from one another. */
const corner: Partial<Record<RoomId, Point>> = { G1: { x: 1, z: 11 }, G2: { x: 15, z: 11 }, G3: { x: 1, z: 13 }, G4: { x: 15, z: 13 } }

/** Play until only the given room is open, with everybody alive in it. */
function inLastRoom(last: RoomId, seed = 7) {
  const simulation = createStillRound(seed, 'normal')
  const { state } = simulation
  state.now = 1000
  state.open = ([last === 'G1' ? 'G2' : last === 'G2' ? 'G4' : last === 'G4' ? 'G3' : 'G1', last] as RoomId[]).toSorted()
  for (const id of everyone) place(simulation, id, corner[last]!)
  while (!state.pocket && state.phase === 'playing') simulation.step(idleInput)
  expect(state.open).toEqual([last])
  return simulation
}

test.each(['G1', 'G2', 'G3', 'G4'] as RoomId[])('the safe pocket in %s starts around the whole room, on clear floor', last => {
  for (let seed = 1; seed <= 8; seed++) {
    const { state } = inLastRoom(last, seed)
    const { centre, radius, room } = state.pocket!
    const { bounds } = rooms.find(({ id }) => id === last)!
    expect(room).toBe(last)
    for (const x of [bounds.minX, bounds.maxX])
      for (const z of [bounds.minZ, bounds.maxZ]) expect(distance(centre, { x, z })).toBeLessThanOrEqual(radius)
    expect(roomOf(centre)).toBe(last)
    for (const box of barriersFor(state.open).standing) {
      const nearest = { x: Math.min(box.maxX, Math.max(box.minX, centre.x)), z: Math.min(box.maxZ, Math.max(box.minZ, centre.z)) }
      expect(distance(centre, nearest)).toBeGreaterThan(internRadius * 2)
    }
    expect(state.notices.some(({ kind, text }) => kind === 'pa' && text.includes('safe area'))).toBe(true)
  }
})

test('no pocket exists while two rooms are open', () => {
  const simulation = createStillRound(7, 'normal')
  step(simulation, contractions[1]!.at + contractions[1]!.lead + 1)
  expect(simulation.state.pocket).toBeUndefined()
})

test('the pocket waits, then shrinks slower than the slowest injured intern', () => {
  const simulation = inLastRoom('G1')
  const pocket = simulation.state.pocket!
  const whole = pocket.radius
  step(simulation, pocketRules.waitSeconds - 1)
  expect(pocket.radius).toBe(whole)
  step(simulation, 11)
  expect(pocket.radius).toBeLessThan(whole)
  expect(whole / pocketRules.shrinkSeconds).toBeLessThan(1.7 * 0.7 * 0.5)
})

test('gas hurts only those outside the pocket', () => {
  const simulation = inLastRoom('G1')
  const { state } = simulation
  for (const id of everyone) place(simulation, id, state.pocket!.centre)
  place(simulation, 'aaron', corner.G1!)
  while (!isInGas(state, state.interns.aaron) && state.phase === 'playing') simulation.step(idleInput)
  step(simulation, 1)
  expect(state.interns.aaron.health).toBeLessThan(90)
  expect(state.interns.nia.health).toBe(100)
})

test('a round where nobody dies still ends, and the last two near the middle are released', () => {
  const simulation = inLastRoom('G1')
  const { state } = simulation
  const { centre } = state.pocket!
  for (const [index, id] of everyone.entries()) place(simulation, id, { x: centre.x + index * 0.5, z: centre.z })
  step(simulation, pocketRules.waitSeconds + pocketRules.shrinkSeconds + 6)
  expect(state.phase).toBe('won')
  expect(everyone.map(id => state.interns[id].outcome)).toEqual(['released', 'released', 'dead', 'dead'])
})

test('dying outside the pocket is a loss to gas', () => {
  const simulation = inLastRoom('G1')
  const { state } = simulation
  for (const id of everyone) place(simulation, id, state.pocket!.centre)
  place(simulation, 'nia', corner.G1!)
  step(simulation, pocketRules.waitSeconds + pocketRules.shrinkSeconds)
  expect(state).toMatchObject({ phase: 'lost', lostTo: 'gas' })
})

test('Nia hears where the clean air is', () => {
  const simulation = inLastRoom('G1')
  const { state } = simulation
  step(simulation, 1)
  expect(state.notices.find(({ kind }) => kind === 'sound')?.position).toEqual(state.pocket!.centre)
})

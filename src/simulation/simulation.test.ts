import { expect, test } from 'bun:test'
import { barriersFor, internRadius, keepClear } from './geometry.ts'
import { findPath } from './navigation.ts'
import { direction, distance } from './points.ts'
import { oneFloor } from '../lockout/pacing.ts'
import { routeTo, type RoomId } from '../office/office.ts'
import { createSimulation } from './simulation.ts'
import { idleInput, startKinds, tickSeconds, type Simulation } from './types.ts'

/** Whole rounds can take longer than the usual five seconds on a busy computer. */
const wholeRounds = 30_000

/** Run on, and end every story scene at once so the clock never waits. */
function run({ state, step }: Simulation, seconds: number, input = idleInput) {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step({ ...input, sceneFinished: state.scenes.playing !== undefined })
}

/** Walk Nia along the public route until she is out of the closing room. */
function followRoute(simulation: Simulation) {
  const { state } = simulation
  const goal = state.warning!.routes[state.interns.nia.room]!.at(-1)!
  const target = { G1: { x: 7, z: 6 }, G2: { x: 20, z: 6 }, G3: { x: 7, z: 18 }, G4: { x: 20, z: 18 } }[goal as 'G1']
  const path = findPath(state.interns.nia.position, target, state.open) ?? []
  while (state.phase === 'playing' && state.interns.nia.room !== goal && state.warning) {
    const { position } = state.interns.nia
    if (path[0] && distance(position, path[0]) < 0.06) path.shift()
    simulation.step({ ...idleInput, move: path[0] ? direction(position, path[0]) : idleInput.move })
  }
}

test('one seed and one set of inputs always give the same round', () => {
  const results = [1, 2].map(() => {
    const simulation = createSimulation(7, 'normal')
    run(simulation, 30, { ...idleInput, move: { x: 0.6, z: 0.8 } })
    run(simulation, 200)
    return JSON.stringify(simulation.state)
  })
  expect(results[0]).toBe(results[1]!)
}, wholeRounds)

test('nobody can walk through a wall', () => {
  const simulation = createSimulation(3, 'normal')
  run(simulation, 12, { ...idleInput, move: { x: -1, z: 0 } })
  const { nia } = simulation.state.interns
  expect(nia.position.x).toBeGreaterThanOrEqual(internRadius)
  expect(barriersFor(simulation.state.open).standing.length).toBeGreaterThan(4)
})

const farCorners = { G1: { x: 1, z: 1 }, G2: { x: 25, z: 1 }, G3: { x: 1, z: 23 }, G4: { x: 25.5, z: 20.25 } }
type GroundRoom = keyof typeof farCorners

test('a severely injured player with no stamina can leave any closing room in time', () => {
  const layouts: GroundRoom[][] = [['G1', 'G2', 'G3', 'G4'], ['G1', 'G2', 'G3'], ['G2', 'G4', 'G3'], ['G1', 'G2'], ['G4', 'G3']]
  for (const open of layouts)
    for (const room of open)
      for (const goal of open) {
        if (goal === room) continue
        const simulation = createSimulation(5, 'severely-injured')
        const { state } = simulation
        const { nia } = state.interns
        Object.assign(nia, { room, position: farCorners[room] })
        const route = routeTo(room, new Set([goal]), new Set(open))
        if (!route) throw new Error(`No way from ${room} to ${goal}.`)
        // Everybody else is already there, so only this room closes. They are out cold, because this measures the way
        // out and not a fight on it.
        for (const other of Object.values(state.interns).filter(({ id }) => id !== 'nia'))
          Object.assign(other, { room: goal, position: { x: 7, z: 6 }, knockedOutUntil: Infinity })
        Object.assign(state, {
          open: [...open],
          warning: { closing: [room], retained: open.filter(each => each !== room), routes: { [room]: route }, issuedAt: 0, sealsAt: oneFloor.contractions[0].lead },
        })
        run(simulation, 6)
        expect(nia.room).toBe(room)
        followRoute(simulation)
        expect(nia.room).toBe(goal)
        expect(nia.outcome).toBeUndefined()
        expect(oneFloor.contractions[0].lead - state.now).toBeGreaterThan(5)
      }
})

test('gas beats a wake-up on the same tick, for every whole second', () => {
  for (let seconds = 2; seconds <= 40; seconds += 2) {
    const simulation = createSimulation(5, 'before-warning')
    const { state } = simulation
    while (!state.warning) run(simulation, tickSeconds)
    const { sealsAt, closing } = state.warning
    const [room] = closing
    Object.assign(state.interns.nia, { room, position: { ...farCorners[room as GroundRoom] } })
    while (sealsAt - state.now > seconds + tickSeconds / 2) run(simulation, tickSeconds)
    state.interns.nia.knockedOutUntil = state.now + seconds
    run(simulation, seconds + tickSeconds)
    expect(state.interns.nia.outcome).toBe('dead')
  }
}, 30_000)

test('every place a body fits has a route out', () => {
  const open: RoomId[] = ['G1', 'G2', 'G3', 'G4']
  for (const start of [{ x: 25.5, z: 20.25 }, ...Object.values(farCorners)])
    expect(findPath(start, { x: 7, z: 6 }, open)).toBeDefined()
})

test('staying in a sealed room is fatal, and the last two are released', () => {
  const simulation = createSimulation(5, 'normal')
  run(simulation, 60 + 45 + 45 * 2 + 200)
  const outcomes = Object.values(simulation.state.interns).map(intern => intern.outcome)
  expect(simulation.state.phase).not.toBe('playing')
  expect(outcomes.filter(outcome => outcome === 'released').length + simulation.state.slots).toBeLessThanOrEqual(2)
}, 30_000)

test('every start plays on without an error', () => {
  for (const start of startKinds) {
    const simulation = createSimulation(11, start)
    expect(simulation.state.phase).toBe('playing')
    run(simulation, 5)
    expect(simulation.state.now).toBeGreaterThan(4.9)
  }
})

test('nobody and nothing starts inside the furniture', () => {
  for (const start of startKinds)
    for (let seed = 1; seed <= 12; seed++) {
      const { state } = createSimulation(seed, start)
      const places = [...Object.values(state.interns), ...state.pickups].map(each => each.position)
      for (const place of places) {
        const clear = keepClear(place, barriersFor(state.open))
        expect(distance(place, clear)).toBeLessThan(0.001)
        expect(findPath(state.interns.nia.position, place, state.open)).toBeDefined()
      }
    }
})

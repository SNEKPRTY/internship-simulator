import { expect, test } from 'bun:test'
import { contractions } from '../lockout/schedule.ts'
import { exitSockets, internRadius, barriersFor, roomOf, rooms } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { createStillRound } from '../lockout/still-round.ts'
import { idleInput, tickSeconds, type HiddenExit, type Input, type InternId, type Point, type Simulation } from '../simulation/types.ts'
import { roomIds, type RoomId } from '../office/office.ts'
import { claimExit, exitClues, exitRules } from './exits.ts'

const run = ({ step }: Simulation, seconds: number, input: Input = idleInput) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(input)
}
const press = (simulation: Simulation) => {
  run(simulation, 0.1)
  run(simulation, 0.1, { ...idleInput, action: true })
}
const place = ({ state }: Simulation, id: InternId, position: Point) =>
  Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
const texts = ({ state }: Simulation) => state.notices.map(({ text }) => text)
const claim = ({ state, events }: Simulation, id: InternId) =>
  claimExit({ state, events, random: () => 0 }, state.interns[id])
const ground = roomIds.filter(room => room.startsWith('G'))

/** Play until the first room has just sealed, with everybody in an open room. */
function afterFirstLockout(seed = 7) {
  const simulation = createStillRound(seed, 'before-warning')
  while (!simulation.state.warning && simulation.state.phase === 'playing') run(simulation, tickSeconds)
  const { retained } = simulation.state.warning!
  for (const id of Object.keys(simulation.state.interns) as InternId[]) {
    const { bounds } = rooms.find(room => room.id === retained[0])!
    place(simulation, id, { x: bounds.minX + 1.2, z: bounds.minZ + 1.2 })
  }
  while (simulation.state.warning && simulation.state.phase === 'playing') run(simulation, tickSeconds)
  run(simulation, tickSeconds)
  return simulation
}
const exitsOf = ({ state }: Simulation) => state.exits as [HiddenExit, HiddenExit]

test('every three rooms that can stay open hold two exits that anyone can walk to', () => {
  for (const gone of ground) {
    const open = ground.filter(room => room !== gone)
    const sockets = open.flatMap(room => exitSockets[room] ?? [])
    expect(sockets.length).toBeGreaterThanOrEqual(2)
    for (const socket of sockets) {
      expect(barriersFor(open).standing.some(box =>
        socket.x > box.minX - internRadius && socket.x < box.maxX + internRadius &&
        socket.z > box.minZ - internRadius && socket.z < box.maxZ + internRadius)).toBe(false)
      for (const room of rooms.filter(({ id }) => open.includes(id))) {
        const from = { x: room.bounds.minX + 1.2, z: room.bounds.minZ + 1.2 }
        expect(findPath(from, socket, open)).toBeDefined()
      }
    }
  }
})

test('all six places in the design have a clue of their own', () => {
  const clues = (['G2', 'G4', 'U2', 'U4', 'B2', 'B4'] as const).map(room => exitClues[room]?.text)
  expect(clues.every(Boolean)).toBe(true)
  expect(new Set(clues).size).toBe(6)
})

test('no exit exists before the first room seals', () => {
  const simulation = createStillRound(7, 'normal')
  run(simulation, contractions[0].at + contractions[0].lead - 1)
  expect(simulation.state.exits).toBeUndefined()
})

test('two exits open in different rooms after the first lockout, and the seed changes them', () => {
  const choices = new Set<string>()
  for (let seed = 1; seed <= 20; seed++) {
    const { state } = afterFirstLockout(seed)
    expect(state.exits).toHaveLength(2)
    const [first, second] = state.exits!
    expect(first!.room).not.toBe(second!.room)
    for (const exit of state.exits!) {
      expect(state.open).toContain(exit.room)
      expect(exit.state).toBe('live')
    }
    choices.add(state.exits!.map(({ room }) => room).join())
  }
  expect(choices.size).toBeGreaterThan(1)
  expect(exitsOf(afterFirstLockout(3))).toEqual(exitsOf(afterFirstLockout(3)))
})

test('Nia leaves by a hidden exit and wins', () => {
  const simulation = afterFirstLockout()
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  run(simulation, 0.1)
  expect(simulation.state.prompt?.action).toBe('exit')
  press(simulation)
  expect(simulation.state.interns.nia.outcome).toBe('escaped')
  expect(simulation.state.phase).toBe('won')
  expect(exit.state).toBe('spent')
  expect(simulation.state.slots).toBe(1)
})

test('holding the button from before does not use an exit', () => {
  const simulation = afterFirstLockout()
  const [exit] = exitsOf(simulation)
  const hold = { ...idleInput, action: true }
  run(simulation, 0.2, hold)
  place(simulation, 'nia', exit.position)
  run(simulation, 0.5, hold)
  expect(simulation.state.phase).toBe('playing')
  press(simulation)
  expect(simulation.state.phase).toBe('won')
})

test('a rival crossing takes one place, spends the exit and tells nobody who or where', () => {
  const simulation = afterFirstLockout()
  const [exit, other] = exitsOf(simulation)
  place(simulation, 'celeste', exit.position)
  expect(claim(simulation, 'celeste')).toBe(true)
  place(simulation, 'aaron', exit.position)
  expect(claim(simulation, 'aaron')).toBe(false)
  expect(simulation.state.slots).toBe(1)
  expect(simulation.state.interns.aaron.outcome).toBeUndefined()
  expect(other.state).toBe('live')
  const news = texts(simulation).at(-1)!
  expect(news).toContain('One place is left')
  expect(news).not.toMatch(/Celeste|Client|Mailroom|Visitor/)
})

test('two rivals leaving ends the round for Nia', () => {
  const simulation = afterFirstLockout()
  for (const [index, id] of (['celeste', 'aaron'] as const).entries()) {
    place(simulation, id, exitsOf(simulation)[index]!.position)
    expect(claim(simulation, id)).toBe(true)
  }
  run(simulation, 0.1)
  expect(simulation.state).toMatchObject({ phase: 'lost', lostTo: 'no places left', slots: 0 })
})

test('the last active intern is released once the other place is taken', () => {
  const simulation = afterFirstLockout()
  const { interns } = simulation.state
  interns.aaron.outcome = 'dead'
  interns.marisol.outcome = 'incapacitated'
  place(simulation, 'celeste', exitsOf(simulation)[0].position)
  claim(simulation, 'celeste')
  run(simulation, 0.1)
  expect(interns.nia.outcome).toBe('released')
  expect(simulation.state.phase).toBe('won')
})

test('an unconscious intern cannot cross', () => {
  const simulation = afterFirstLockout()
  const { interns } = simulation.state
  place(simulation, 'celeste', exitsOf(simulation)[0].position)
  interns.celeste.knockedOutUntil = simulation.state.now + 5
  expect(claim(simulation, 'celeste')).toBe(false)
})

test('an exit cannot be used from the other side of a wall', () => {
  const simulation = afterFirstLockout()
  const exit = exitsOf(simulation)[0]
  Object.assign(exit, { room: 'G4', position: { ...exitSockets.G4! } })
  simulation.state.open = ['G2', 'G3', 'G4']
  place(simulation, 'celeste', { x: 13.6, z: exit.position.z })
  expect(claim(simulation, 'celeste')).toBe(false)
})

test('a later lockout closes the exit in its room and keeps the other', () => {
  const simulation = afterFirstLockout()
  const [exit, other] = exitsOf(simulation)
  simulation.state.open = simulation.state.open.filter(room => room !== exit.room)
  place(simulation, 'nia', other.position)
  run(simulation, tickSeconds)
  expect(exit.state).toBe('sealed')
  expect(other.state).toBe('live')
  place(simulation, 'celeste', exit.position)
  expect(claim(simulation, 'celeste')).toBe(false)
})

test.each(['G2', 'G3', 'G4'] as RoomId[])('the exit in %s gives a clue only to someone close', room => {
  const simulation = afterFirstLockout()
  const [exit, other] = exitsOf(simulation)
  Object.assign(exit, { room, position: { ...exitSockets[room]! }, state: 'live' })
  other.state = 'spent'
  simulation.state.open = ['G2', 'G3', 'G4']
  const before = texts(simulation).length
  place(simulation, 'nia', room === 'G2' ? { x: 20, z: 14 } : { x: 25, z: 2 })
  run(simulation, 1)
  expect(texts(simulation)).toHaveLength(before)
  place(simulation, 'nia', { x: exit.position.x + (room === 'G2' ? -3 : 3), z: exit.position.z })
  run(simulation, 1)
  expect(texts(simulation)).toHaveLength(before + 1)
  run(simulation, exitRules.clueEvery)
  expect(texts(simulation)).toHaveLength(before + 2)
})

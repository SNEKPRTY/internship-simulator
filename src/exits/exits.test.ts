import { expect, test } from 'bun:test'
import { combatRules, stepYield } from '../combat/combat.ts'
import { oneFloor } from '../lockout/pacing.ts'
import { exitSockets, internRadius, barriersFor, roomOf, rooms } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { createStillRound } from '../lockout/still-round.ts'
import { idleInput, tickSeconds, type HiddenExit, type Input, type InternId, type Point, type Simulation } from '../simulation/types.ts'
import { roomIds, type RoomId } from '../office/office.ts'
import { exitClues, exitRules, workExit } from './exits.ts'

const run = ({ step }: Simulation, seconds: number, input: Input = idleInput) => {
  for (let tick = 0; tick < seconds / tickSeconds; tick++) step(input)
}
const place = ({ state }: Simulation, id: InternId, position: Point) =>
  Object.assign(state.interns[id], { position: { ...position }, room: roomOf(position) })
const texts = ({ state }: Simulation) => state.notices.map(({ text }) => text)
/** Let a rival work on whatever exit is in reach, for this long. Tells whether they got out. */
function force(simulation: Simulation, id: InternId, seconds = exitRules.holdSeconds + 0.1) {
  const { state, events } = simulation
  for (let tick = 0; tick < seconds / tickSeconds; tick++) {
    simulation.step(idleInput)
    if (workExit({ state, events, random: () => 0 }, state.interns[id], tickSeconds) === 'left') return true
  }
  return false
}
const hold = { ...idleInput, action: true }
const ground = roomIds.filter(room => room.startsWith('G'))

/** Play until the exits have just opened, with everybody alive in an open room. */
function withExits(seed = 7) {
  const simulation = createStillRound(seed, 'before-warning')
  const { state } = simulation
  while (!state.warning && state.phase === 'playing') run(simulation, tickSeconds)
  const { bounds } = rooms.find(room => room.id === state.warning!.retained[0])!
  for (const id of Object.keys(state.interns) as InternId[]) place(simulation, id, { x: bounds.minX + 1.2, z: bounds.minZ + 1.2 })
  while (!state.exits && state.phase === 'playing') run(simulation, tickSeconds)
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
  run(simulation, oneFloor.contractions[0].at + oneFloor.contractions[0].lead - 1)
  expect(simulation.state.exits).toBeUndefined()
})

test('two exits open in different rooms after the first lockout, and the seed changes them', () => {
  const choices = new Set<string>()
  for (let seed = 1; seed <= 20; seed++) {
    const { state } = withExits(seed)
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
  expect(exitsOf(withExits(3))).toEqual(exitsOf(withExits(3)))
})

test('Nia leaves by a hidden exit and wins', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  run(simulation, 0.1)
  expect(simulation.state.prompt?.action).toBe('exit')
  run(simulation, exitRules.holdSeconds - 0.5, hold)
  expect(simulation.state.phase).toBe('playing')
  expect(simulation.state.interns.nia.exitProgress).toBeGreaterThan(0.8)
  run(simulation, 1, hold)
  expect(simulation.state.interns.nia.outcome).toBe('escaped')
  expect(simulation.state.phase).toBe('won')
  expect(exit.state).toBe('spent')
  expect(simulation.state.slots).toBe(1)
})

test('holding the button from before does not use an exit', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  run(simulation, 0.2, hold)
  place(simulation, 'nia', exit.position)
  run(simulation, exitRules.holdSeconds + 1, hold)
  expect(simulation.state.phase).toBe('playing')
  run(simulation, 0.1)
  run(simulation, exitRules.holdSeconds + 0.1, hold)
  expect(simulation.state.phase).toBe('won')
})

const interruptions: [string, (simulation: Simulation) => void][] = [
  ['letting go', simulation => run(simulation, 0.1)],
  ['walking', simulation => run(simulation, 0.1, { ...hold, move: { x: 0, z: 1 } })],
  ['being hurt', ({ state }) => (state.interns.nia.health -= 5)],
  ['attacking', ({ state }) => (state.interns.nia.attackingUntil = state.now + 0.2)],
  ['a knockout', simulation => {
    simulation.state.interns.nia.knockedOutUntil = simulation.state.now + 0.2
    run(simulation, 0.5, hold)
  }],
]
test.each(interruptions)('%s starts the work on an exit again', (_name, interrupt) => {
  const simulation = withExits()
  place(simulation, 'nia', exitsOf(simulation)[0].position)
  run(simulation, 0.1)
  run(simulation, exitRules.holdSeconds - 1, hold)
  interrupt(simulation)
  run(simulation, 0.1)
  expect(simulation.state.interns.nia.exitProgress).toBeUndefined()
  run(simulation, 1.5, hold)
  expect(simulation.state.phase).toBe('playing')
  expect(simulation.state.interns.nia.exitProgress ?? 0).toBeLessThan(0.3)
})

test('forcing an exit is heard again and again, and says who made the noise', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  const noises: unknown[] = []
  simulation.events.on('diversion', noise => noises.push(noise))
  place(simulation, 'nia', exit.position)
  run(simulation, 0.1)
  run(simulation, exitRules.holdSeconds - 0.5, hold)
  expect(noises.length).toBe(Math.ceil((exitRules.holdSeconds - 0.5) / exitRules.noiseEvery))
  expect(noises[0]).toEqual({ position: exit.position, by: 'nia', from: 'exit', within: exitRules.heardWithin })
})

test('Nia hears a rival forcing an exit close by', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  place(simulation, 'celeste', exit.position)
  place(simulation, 'nia', { x: exit.position.x + (exit.room === 'G2' ? -4 : 4), z: exit.position.z })
  force(simulation, 'celeste', 1)
  expect(simulation.state.notices.some(({ kind, text }) => kind === 'sound' && text.includes('forcing a way out'))).toBe(true)
  expect(texts(simulation).some(text => text.includes('Celeste'))).toBe(false)
})

test('a rival crossing takes one place, spends the exit and tells nobody who or where', () => {
  const simulation = withExits()
  const [exit, other] = exitsOf(simulation)
  place(simulation, 'celeste', exit.position)
  expect(force(simulation, 'celeste')).toBe(true)
  place(simulation, 'aaron', exit.position)
  expect(force(simulation, 'aaron')).toBe(false)
  expect(simulation.state.slots).toBe(1)
  expect(simulation.state.interns.aaron.outcome).toBeUndefined()
  expect(other.state).toBe('live')
  const news = texts(simulation).find(text => text.includes('has been accepted'))!
  expect(news).toContain('One place is left')
  expect(news).not.toMatch(/Celeste|Client|Mailroom|Visitor/)
})

test('two rivals leaving ends the round for Nia', () => {
  const simulation = withExits()
  for (const [index, id] of (['celeste', 'aaron'] as const).entries()) {
    place(simulation, id, exitsOf(simulation)[index]!.position)
    expect(force(simulation, id)).toBe(true)
  }
  run(simulation, 0.1)
  expect(simulation.state).toMatchObject({ phase: 'lost', lostTo: 'no places left', slots: 0 })
})

test('the last active intern is released once the other place is taken', () => {
  const simulation = withExits()
  const { interns } = simulation.state
  for (const intern of Object.values(interns))
    if (intern.id !== 'nia' && intern.id !== 'celeste') intern.outcome = intern.id === 'aaron' ? 'dead' : 'incapacitated'
  place(simulation, 'celeste', exitsOf(simulation)[0].position)
  force(simulation, 'celeste')
  run(simulation, 0.1)
  expect(interns.nia.outcome).toBe('released')
  expect(simulation.state.phase).toBe('won')
})

test('an unconscious intern cannot cross', () => {
  const simulation = withExits()
  const { interns } = simulation.state
  place(simulation, 'celeste', exitsOf(simulation)[0].position)
  interns.celeste.knockedOutUntil = simulation.state.now + 5
  expect(force(simulation, 'celeste')).toBe(false)
})

test('an exit cannot be used from the other side of a wall', () => {
  const simulation = withExits()
  const exit = exitsOf(simulation)[0]
  Object.assign(exit, { room: 'G4', position: { ...exitSockets.G4! } })
  simulation.state.open = ['G2', 'G3', 'G4']
  place(simulation, 'celeste', { x: 13.6, z: exit.position.z })
  expect(force(simulation, 'celeste')).toBe(false)
})

test('a later lockout closes the exit in its room and keeps the other', () => {
  const simulation = withExits()
  const [exit, other] = exitsOf(simulation)
  simulation.state.open = simulation.state.open.filter(room => room !== exit.room)
  place(simulation, 'nia', other.position)
  run(simulation, tickSeconds)
  expect(exit.state).toBe('sealed')
  expect(other.state).toBe('live')
  place(simulation, 'celeste', exit.position)
  expect(force(simulation, 'celeste')).toBe(false)
})

test.each(['G2', 'G3', 'G4'] as RoomId[])('the exit in %s gives a clue only to someone close', room => {
  const simulation = withExits()
  const [exit, other] = exitsOf(simulation)
  Object.assign(exit, { room, position: { ...exitSockets[room]! }, state: 'live' })
  other.state = 'spent'
  simulation.state.open = ['G2', 'G3', 'G4']
  const heard = () => texts(simulation).filter(text => text === exitClues[room]!.text)
  const before = heard().length
  place(simulation, 'nia', room === 'G2' ? { x: 20, z: 14 } : { x: 25, z: 2 })
  run(simulation, 1)
  expect(heard()).toHaveLength(before)
  place(simulation, 'nia', { x: exit.position.x + (room === 'G2' ? -3 : 3), z: exit.position.z })
  run(simulation, 1)
  expect(heard()).toHaveLength(before + 1)
  run(simulation, exitRules.clueEvery)
  expect(heard()).toHaveLength(before + 2)
})

test('a full round uses the six places from the design, and every one of them comes up', () => {
  const used = new Set<RoomId>()
  for (let seed = 1; seed <= 60; seed++) {
    const simulation = createStillRound(seed, 'normal')
    const { state } = simulation
    Object.assign(state, { roundRooms: roomIds, open: roomIds.filter(room => room !== 'B3' && room !== 'U1') })
    simulation.step(idleInput)
    expect(state.exits).toBeUndefined()
    state.now += exitRules.opensAfter
    simulation.step(idleInput)
    expect(new Set(exitsOf(simulation).map(({ room }) => room)).size).toBe(2)
    for (const { room } of exitsOf(simulation)) used.add(room)
  }
  expect([...used].toSorted()).toEqual(['B2', 'B4', 'G2', 'G4', 'U2', 'U4'])
})

test('the exits open a while after the first seal, not with it', () => {
  const simulation = createStillRound(7, 'normal')
  const { state } = simulation
  let sealedAt = 0
  simulation.events.on('seal', () => (sealedAt ||= state.now))
  while (!state.warning) run(simulation, tickSeconds)
  const { bounds } = rooms.find(room => room.id === state.warning!.retained[0])!
  for (const id of Object.keys(state.interns) as InternId[]) place(simulation, id, { x: bounds.minX + 1.2, z: bounds.minZ + 1.2 })
  while (!state.exits && state.phase === 'playing') run(simulation, tickSeconds)
  expect(state.now - sealedAt).toBeCloseTo(exitRules.opensAfter, 0)
  expect(state.now).toBeLessThan(oneFloor.contractions[1]!.at)
})

test('pressing the button before standing still starts the work once Nia stops', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  run(simulation, 0.1)
  run(simulation, 0.1, { ...hold, move: { x: 0.1, z: 0 } })
  expect(simulation.state.interns.nia.exitProgress).toBeUndefined()
  run(simulation, 2, hold)
  expect(simulation.state.interns.nia.exitProgress).toBeGreaterThan(0.15)
  expect(simulation.state.prompt?.text).toContain('Keep holding')
})

test('a hold that cannot start the work says to let go first', () => {
  const simulation = withExits()
  run(simulation, 0.2, hold)
  place(simulation, 'nia', exitsOf(simulation)[0].position)
  run(simulation, 0.5, hold)
  expect(simulation.state.prompt?.text).toBe('Let go, then hold to force the hidden exit')
})

test('a hit says that the work starts again', () => {
  const simulation = withExits()
  const { nia } = simulation.state.interns
  place(simulation, 'nia', exitsOf(simulation)[0].position)
  run(simulation, 0.1)
  run(simulation, 4, hold)
  const lost = () => texts(simulation).filter(text => text === 'You were hurt. The way out slams shut, and you have to start again.')
  expect(lost()).toHaveLength(0)
  nia.health -= 5
  run(simulation, 1, hold)
  expect(lost()).toHaveLength(1)
})

test('a way out that does not work says why, and only to somebody beside it', () => {
  const simulation = createStillRound(7, 'normal')
  const { state } = simulation
  const reads = (part: string) => texts(simulation).filter(text => text.includes(part)).length
  place(simulation, 'nia', { x: 21, z: 2 })
  run(simulation, 0.5)
  expect(reads('way out')).toBe(0)
  place(simulation, 'nia', exitSockets.G2!)
  run(simulation, 0.5)
  expect(reads('A hidden way out, bolted. Two of these unlock 45 seconds after the first room shuts.')).toBe(1)
  state.exits = [{ room: 'G3', position: { ...exitSockets.G3! }, state: 'live' }]
  run(simulation, 0.5)
  expect(reads('This way out stays bolted. Look in another room.')).toBe(1)
  state.exits.push({ room: 'G2', position: { ...exitSockets.G2! }, state: 'spent' })
  run(simulation, 0.5)
  expect(reads('already used')).toBe(1)
})

test('after the first room shuts, a bolted way out counts down without repeating itself', () => {
  const simulation = createStillRound(7, 'normal')
  const { state } = simulation
  while (!state.warning) run(simulation, tickSeconds)
  const { bounds } = rooms.find(room => room.id === state.warning!.retained[0])!
  place(simulation, 'nia', { x: bounds.minX + 1.2, z: bounds.minZ + 1.2 })
  while (state.open.length === state.roundRooms.length) run(simulation, tickSeconds)
  const socket = Object.entries(exitSockets).find(([room]) => state.open.includes(room as RoomId))![1]
  run(simulation, 5.5)
  place(simulation, 'nia', socket)
  run(simulation, 3)
  const told = texts(simulation).filter(text => text.startsWith('A hidden way out, bolted. Two of these unlock in'))
  expect(told).toEqual(['A hidden way out, bolted. Two of these unlock in 40 seconds.'])
})

test('a bolted way out in a sealed room promises nothing', () => {
  const simulation = createStillRound(7, 'normal')
  simulation.state.open = ['G1', 'G2', 'G3']
  place(simulation, 'nia', exitSockets.G4!)
  run(simulation, 0.5)
  expect(texts(simulation).filter(text => text.includes('unlock in'))).toEqual([])
  expect(texts(simulation)).toContain('This way out stays bolted. Look in another room.')
})

test('nobody who stands at a live exit hears its clue, because the prompt already says what it is', () => {
  const simulation = withExits()
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  const before = texts(simulation).length
  run(simulation, exitRules.clueEvery * 1.5)
  expect(simulation.state.prompt?.action).toBe('exit')
  expect(texts(simulation).slice(before)).not.toContain(exitClues[exit.room]!.text)
})

test('an unlocked way out comes before an item that lies beside it, and one press never does both', () => {
  const simulation = withExits()
  const { state } = simulation
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  state.pickups.push({ id: 'radio beside it', item: 'radio', position: { ...exit.position } })
  run(simulation, 0.1)
  expect(state.prompt?.action).toBe('exit')
  run(simulation, 1, hold)
  expect(state.interns.nia.carrying).toEqual([])
  expect(state.interns.nia.exitProgress).toBeGreaterThan(0)
})

test('in the whole office a way out takes longer to force and is heard across a floor', () => {
  const simulation = withExits()
  const { state, events } = simulation
  state.roundRooms = roomIds
  const [exit] = exitsOf(simulation)
  place(simulation, 'aaron', exit.position)
  const carried: (number | undefined)[] = []
  events.on('diversion', ({ within }) => carried.push(within))
  expect(force(simulation, 'aaron', exitRules.wholeOffice.holdSeconds - 0.5)).toBe(false)
  expect(state.interns.aaron.exitProgress).toBeGreaterThan(0.9)
  expect(new Set(carried)).toEqual(new Set([exitRules.wholeOffice.heardWithin]))
})

test('just after a blow, a badly hurt Nia beside an exit is offered a surrender before the exit', () => {
  const simulation = withExits()
  const { state } = simulation
  const [exit] = exitsOf(simulation)
  const { nia, celeste } = state.interns
  place(simulation, 'nia', exit.position)
  place(simulation, 'celeste', exit.position)
  run(simulation, 1)
  expect(state.prompt).toMatchObject({ action: 'exit' })
  nia.health = 30
  nia.lastHit = { by: 'celeste', at: state.now, heavy: false }
  const step = (input: Input) => {
    simulation.step(input)
    stepYield({ ...simulation, random: () => 0 }, input, tickSeconds)
  }
  const shownFrom = state.now
  while (state.now < shownFrom + combatRules.surrender.readFor + tickSeconds * 2) step(idleInput)
  expect(state.prompt).toMatchObject({ action: 'surrender' })
  step(hold)
  expect(nia.surrender).toMatchObject({ to: celeste.id })
  expect(nia.exitProgress).toBeUndefined()
})

test('the exit comes back a moment later when Nia does not surrender', () => {
  const simulation = withExits()
  const { state } = simulation
  const [exit] = exitsOf(simulation)
  place(simulation, 'nia', exit.position)
  place(simulation, 'celeste', exit.position)
  Object.assign(state.interns.nia, { health: 30, lastHit: { by: 'celeste', at: state.now, heavy: false } })
  run(simulation, combatRules.surrender.beforeExitsFor + 0.1)
  expect(state.prompt).toMatchObject({ action: 'exit' })
})

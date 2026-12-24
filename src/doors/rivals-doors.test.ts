import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepRivals } from '../rivals/rivals.ts'
import { doorCentre, doors, roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'

const door = doors.find(({ id }) => id === 'G3-G1')!

function stage(places: Partial<Record<InternId, Point>>, seed = 5) {
  const random = seededRandom(seed)
  const world: World = { state: startState(seed, 'normal', random), random, events: mitt<GameEvents>() }
  world.state.pickups = []
  world.state.shelves = []
  for (const intern of Object.values(world.state.interns)) {
    const place = places[intern.id]
    if (!place) intern.outcome = 'escaped'
    else Object.assign(intern, { position: { ...place }, room: roomOf(place) })
  }
  const run = (seconds: number) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) {
      stepRivals(world, idleInput, tickSeconds)
      world.state.now += tickSeconds
    }
  }
  return { world, run }
}

const shuttersNear = (id: InternId) => {
  const { world, run } = stage({ [id]: { x: 4, z: 13 }, nia: { x: 4, z: 9 } })
  world.state.interns[id].facing = Math.PI
  const by = new Set<InternId | undefined>()
  world.events.on('door', ({ intern, isShut }) => { if (isShut) by.add(intern) })
  run(4)
  return [...by]
}

test('somebody who avoids a threat shuts the door between them, and nobody else does', () => {
  expect(shuttersNear('aaron')).toEqual(['aaron'])
  expect(shuttersNear('marisol')).toEqual([])
})

test('a rival walks up to a shut door, needs a moment, then opens it', () => {
  const { world, run } = stage({ marisol: { x: 4, z: 8 }, nia: { x: 25, z: 1 } })
  const { marisol } = world.state.interns
  world.state.shutDoors = [door.id]
  marisol.errand = { x: 4, z: 15.5 }
  let opened: number | undefined
  let arrived: number | undefined
  world.events.on('door', ({ isShut, intern }) => { if (!isShut && intern === 'marisol') opened ??= world.state.now })
  for (let tick = 0; tick < 12 / tickSeconds; tick++) {
    run(tickSeconds)
    if (opened === undefined && arrived === undefined && distance(marisol.position, doorCentre(door)) < 1.5) arrived = world.state.now
  }
  expect(opened! - arrived!).toBeGreaterThan(0.4)
  expect(marisol.room).toBe('G3')
})

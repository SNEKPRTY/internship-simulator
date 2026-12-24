import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { isConnected, roomIds, type RoomId } from '../office/office.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, type GameEvents } from '../simulation/types.ts'
import { activeInterns, type World } from '../simulation/world.ts'
import type { Warning } from './lockout.ts'
import { pacingFor } from './pacing.ts'
import { stepLockout } from './schedule.ts'

const full = pacingFor(12)

test('the full office shrinks from 12 rooms to 10, 8, 6, 3 and 1', () => {
  expect(full.contractions.map(({ keep }) => keep)).toEqual([10, 8, 6, 3, 1])
})

test('a full round that nobody ends early lasts between 35 and 50 minutes', () => {
  const last = full.contractions.at(-1)!
  const minutes = (last.at + last.lead + full.pocket.waitSeconds + full.pocket.shrinkSeconds) / 60
  expect(minutes).toBeGreaterThan(35)
  expect(minutes).toBeLessThan(50)
})

test('one floor keeps its own short round', () => {
  expect(pacingFor(4).contractions.map(({ keep }) => keep)).toEqual([3, 2, 1])
})

test('an office of any other size is refused', () => {
  expect(() => pacingFor(7)).toThrow()
})

test('five warnings come on time, stay fixed and leave connected rooms, wherever people stand', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const random = seededRandom(seed)
    const world: World = { state: startState(seed, 'normal', random), random, events: mitt<GameEvents>() }
    const { state } = world
    Object.assign(state, { roundRooms: roomIds, open: [...roomIds] })
    const warnings: Warning[] = []
    world.events.on('warning', () => warnings.push(state.warning!))
    const sizes: number[] = []
    world.events.on('seal', () => sizes.push(state.open.length))
    let settled: readonly RoomId[] = []
    // Whole seconds are enough here, because nobody walks. The pocket needs the plan of every floor.
    while (sizes.length < 4 || state.now < full.contractions[4]!.at + 1) {
      if (settled !== state.open && !state.warning) {
        settled = state.open
        for (const intern of activeInterns(world)) intern.room = state.open[Math.floor(random() * state.open.length)]!
      }
      if (state.warning) for (const intern of activeInterns(world)) intern.room = state.warning.retained[0]!
      stepLockout(world, idleInput, 1)
    }
    expect(warnings.map(({ issuedAt }) => issuedAt)).toEqual(full.contractions.map(({ at }) => at))
    expect(sizes).toEqual([10, 8, 6, 3])
    for (const { closing, retained, routes } of warnings) {
      expect(isConnected(new Set(retained))).toBe(true)
      for (const room of closing) expect(retained).toContain(routes[room]!.at(-1)!)
    }
  }
})

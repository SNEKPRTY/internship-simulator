import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepLockout } from '../lockout/schedule.ts'
import { stepPlayer } from '../player/player.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type Intern, type Item, type Pickup, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { aim, blowOf, combatRules, evade, isBusy, leaveRounds, reload, shoot, stepCombat, strike, surrender, takeRounds } from './combat.ts'

const { pistol, light } = combatRules
const north: Point = { x: 0, z: 1 }

const put = (intern: Intern, position: Point, facing = 0) => Object.assign(intern, { position, facing, room: roomOf(position) })

const holding = (item: Item | undefined) => ({ carrying: item ? [item] : [], inHand: item }) as unknown as Intern

/** Nia faces Celeste in the lobby with something in her hand. Nobody else is near. */
function armed(item: Item | undefined, gap = 5) {
  const random = seededRandom(7)
  const state = startState(7, 'normal', random)
  const events = mitt<GameEvents>()
  const world: World = { state, events, random }
  const { nia, celeste, aaron, marisol } = state.interns
  put(nia, { x: 4, z: 5 })
  // In the middle of the picture when Nia aims a pistol, and straight ahead otherwise.
  put(celeste, { x: item === 'pistol' ? 4 - pistol.shoulder : 4, z: 5 + gap }, Math.PI)
  if (item) Object.assign(nia, { carrying: [item], inHand: item })
  if (item === 'pistol') nia.loaded = 2
  const log: [keyof GameEvents, unknown][] = []
  events.on('*', (kind, event) => log.push([kind, event]))
  const tap = (input: Partial<Input> = {}) => {
    for (const step of [stepPlayer, stepCombat, stepLockout]) step(world, { ...idleInput, ...input }, tickSeconds)
  }
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) tap(input)
  }
  const count = (kind: keyof GameEvents) => log.filter(([each]) => each === kind).length
  const said = (text: RegExp) => state.notices.some(notice => text.test(notice.text))
  return { world, state, nia, celeste, aaron, marisol, tap, run, count, said, log }
}

/** Seconds until the next attack can start. */
function secondsFor(item: Item | undefined) {
  const { world, nia, run, state } = armed(item)
  strike(world, nia, false)
  while (isBusy(world, nia)) run(tickSeconds)
  return state.now
}

test('the stapler follows up sooner, and the umbrella reaches further but recovers later', () => {
  expect(secondsFor('stapler')).toBeLessThan(secondsFor(undefined))
  expect(secondsFor('umbrella')).toBeGreaterThan(secondsFor(undefined))
  for (const heavy of [false, true]) {
    const [bare, stapler, umbrella] = ([undefined, 'stapler', 'umbrella'] as const).map(item => blowOf(holding(item), heavy))
    expect(stapler!.reach).toBeLessThan(bare!.reach)
    expect(umbrella!.reach).toBeGreaterThan(bare!.reach)
  }
})

test('the umbrella hits somebody that a bare hand cannot reach', () => {
  for (const [item, health] of [[undefined, 100], ['umbrella', 100 - blowOf(holding('umbrella'), false).damage]] as const) {
    const { tap, run, celeste } = armed(item, light.reach + 0.4)
    tap({ attack: true })
    run(1)
    expect(celeste.health).toBe(health)
  }
})

test('a weapon that is carried but not in the hand changes nothing', () => {
  expect(blowOf({ ...holding('heal'), carrying: ['umbrella', 'heal'] }, false)).toEqual(blowOf(holding(undefined), false))
})

test('aiming turns Nia to where the camera looks and slows her down', () => {
  const { tap, run, nia } = armed('pistol')
  tap({ aim: { x: 1, z: 0 } })
  expect(nia.isAiming).toBe(true)
  expect(nia.facing).toBeCloseTo(Math.PI / 2, 3)
  run(0.5, { aim: { x: 1, z: 0 }, move: north, sprint: true })
  expect(nia.gait).toBe('quiet')
  expect(nia.facing).toBeCloseTo(Math.PI / 2, 3)
  tap()
  expect(nia.isAiming).toBeFalsy()
})

test('a heavy attack button only aims with a pistol, and nothing aims without one', () => {
  const gun = armed('pistol', 1.2)
  gun.tap({ heavy: true, aim: north })
  gun.run(1.5, { aim: north })
  expect(gun.count('swing')).toBe(0)
  const bare = armed(undefined, 1.2)
  bare.tap({ heavy: true, aim: north })
  expect(bare.nia.isAiming).toBeFalsy()
  expect(bare.count('swing')).toBe(1)
})

test('a shot wounds from a distance, spends one round and is heard far away', () => {
  const { tap, nia, celeste, count } = armed('pistol')
  tap({ aim: north, attack: true })
  expect(celeste.health).toBe(100 - pistol.damage)
  expect(celeste.lastHit?.by).toBe('nia')
  expect(nia.loaded).toBe(1)
  expect(count('shot')).toBe(1)
  expect(pistol.heardWithin).toBeGreaterThan(combatRules.finishers.kill.heardWithin)
})

test('a shot that takes the last health kills, with no knockout', () => {
  const { tap, celeste, count, said } = armed('pistol')
  celeste.health = 40
  tap({ aim: north, attack: true })
  expect(celeste.outcome).toBe('dead')
  expect(celeste.endedBy).toEqual({ by: 'nia', kind: 'shot' })
  expect(count('knockout')).toBe(0)
  expect(said(/Celeste is dead/)).toBe(true)
})

test('a miss spends the round too', () => {
  const { tap, nia, celeste, log } = armed('pistol')
  tap({ aim: { x: 1, z: 0 }, attack: true })
  expect(celeste.health).toBe(100)
  expect(nia.loaded).toBe(1)
  expect(log.find(([kind]) => kind === 'shot')?.[1]).not.toHaveProperty('hit')
})

test('walls stop a shot, and low cover stops it for somebody who keeps low', () => {
  const walled = armed('pistol')
  put(walled.nia, { x: 12, z: 6 })
  put(walled.celeste, { x: 15, z: 6 })
  walled.tap({ aim: { x: 1, z: 0 }, attack: true })
  expect(walled.celeste.health).toBe(100)

  for (const [gait, health] of [['quiet', 100], ['walk', 100 - pistol.damage]] as const) {
    const desk = armed('pistol')
    put(desk.nia, { x: 7, z: 3 })
    put(desk.celeste, { x: 7 - pistol.shoulder, z: 7 })
    desk.celeste.gait = gait
    desk.tap({ aim: north, attack: true })
    expect(desk.celeste.health).toBe(health)
  }
})

test('the shot follows the middle of the picture, which is beside Nia', () => {
  const { tap, celeste, aaron } = armed('pistol')
  put(celeste, { x: 4 - pistol.shoulder, z: 10 })
  put(aaron, { x: 4 + 0.5, z: 9 })
  tap({ aim: north, attack: true })
  expect([celeste.health, aaron.health]).toEqual([100 - pistol.damage, 100])
})

test('shots need aim, a moment between them and a round', () => {
  const { world, tap, run, nia, count, said } = armed('pistol')
  expect(shoot(world, nia)).toBe(false)
  tap({ aim: { x: 1, z: 0 }, attack: true })
  tap({ aim: { x: 1, z: 0 } })
  expect(shoot(world, nia)).toBe(false)
  run(1, { aim: { x: 1, z: 0 } })
  tap({ aim: { x: 1, z: 0 }, attack: true })
  run(1, { aim: { x: 1, z: 0 } })
  tap({ aim: { x: 1, z: 0 }, attack: true })
  expect(nia.loaded).toBe(0)
  expect([count('shot'), count('empty')]).toEqual([2, 1])
  expect(said(/empty/i)).toBe(true)
})

test('a reload moves only the rounds that fit, and only at the end', () => {
  const { tap, run, nia, count } = armed('pistol')
  Object.assign(nia, { carrying: ['pistol', 'ammo'], loaded: 1, reserve: 5 })
  tap({ reload: true })
  run(pistol.reloadSeconds - 0.1)
  expect([nia.loaded, nia.reserve]).toEqual([1, 5])
  run(0.2)
  expect([nia.loaded, nia.reserve]).toEqual([pistol.capacity, 5 - (pistol.capacity - 1)])
  expect(count('reload')).toBe(2)
  tap({ reload: true })
  expect(nia.reloadingUntil).toBeUndefined()
})

test('the last rounds free the slot that the ammo took', () => {
  const { tap, run, nia } = armed('pistol')
  Object.assign(nia, { carrying: ['pistol', 'ammo'], loaded: 0, reserve: 2 })
  tap({ aim: north, attack: true })
  run(pistol.reloadSeconds + 0.1)
  expect(nia.loaded).toBe(2)
  expect(nia.reserve).toBeUndefined()
  expect(nia.carrying).toEqual(['pistol'])
})

test('a hit, an evade or a heal stops a reload and leaves the rounds as they were', () => {
  const stops: ((scene: ReturnType<typeof armed>) => void)[] = [
    ({ world, celeste, run }) => { strike(world, celeste, false); run(light.landsAfter + 0.1) },
    ({ world, nia }) => evade(world, nia, { x: -1, z: 0 }),
    ({ tap }) => tap({ heal: true }),
    ({ nia, tap }) => { nia.inHand = 'heal'; tap() },
  ]
  for (const stop of stops) {
    const scene = armed('pistol', 1.2)
    const { world, nia, run } = scene
    Object.assign(nia, { carrying: ['pistol', 'ammo', 'heal'], loaded: 1, reserve: 5, health: 60 })
    expect(reload(world, nia)).toBe(true)
    stop(scene)
    run(pistol.reloadSeconds)
    expect([nia.loaded, nia.reserve]).toEqual([1, 5])
    expect(scene.log.filter(([kind]) => kind === 'reload').map(([, event]) => (event as { stage: string }).stage)).toEqual(['started', 'stopped'])
  }
})

test('heavy attack still kills somebody who is down while a pistol is in the hand', () => {
  const { tap, run, state, celeste } = armed('pistol', 1.2)
  celeste.knockedOutUntil = state.now + 20
  tap()
  tap({ heavy: true, aim: north })
  run(combatRules.finishers.kill.seconds + 0.1, { aim: north })
  expect(celeste.outcome).toBe('dead')
})

test('rounds stay with the pistol and the ammo when they change hands', () => {
  const { nia } = armed(undefined)
  const gun: Pickup = { id: 'gun', item: 'pistol', position: nia.position, rounds: 2 }
  const box: Pickup = { id: 'box', item: 'ammo', position: nia.position, rounds: 3 }
  takeRounds(nia, gun)
  takeRounds(nia, box)
  expect([nia.loaded, nia.reserve]).toEqual([2, 3])
  nia.loaded = 1
  leaveRounds(nia, gun)
  leaveRounds(nia, box)
  expect([gun.rounds, box.rounds, nia.loaded, nia.reserve]).toEqual([1, 3, undefined, undefined])
})

test('a rival shoots by the same rules, and the player hears it without a name', () => {
  const { world, celeste, aaron, nia, state, said } = armed(undefined)
  put(nia, { x: 4, z: 22 }, Math.PI)
  put(celeste, { x: 18, z: 2 })
  put(aaron, { x: 23, z: 2 })
  Object.assign(celeste, { carrying: ['pistol'], inHand: 'pistol', loaded: 1 })
  aim(world, celeste, { x: 1, z: 0 })
  expect(shoot(world, celeste)).toBe(true)
  expect(aaron.health).toBe(100 - pistol.damage)
  expect(said(/You hear a gunshot/)).toBe(true)
  expect(state.notices.some(({ text }) => /Celeste|Aaron/.test(text))).toBe(false)
})

const hitsThroughDoorway = (shutDoors: string[]) => {
  const { world, state, nia, celeste, count } = armed('pistol')
  put(nia, { x: 4, z: 10 })
  put(celeste, { x: 4 - pistol.shoulder, z: 14 })
  state.shutDoors = shutDoors
  aim(world, nia, north)
  shoot(world, nia, pistol.shoulder)
  return count('hit')
}

test('a shut door stops a shot, and an open one does not', () => {
  expect([hitsThroughDoorway([]), hitsThroughDoorway(['G3-G1'])]).toEqual([1, 0])
})

test('the window between the lobby and the meeting suite stops a shot', () => {
  const { world, nia, celeste, log } = armed('pistol')
  put(nia, { x: 12.5, z: 8.3 })
  put(celeste, { x: 15.5, z: 8.3 })
  aim(world, nia, { x: 1, z: 0 })
  expect(shoot(world, nia)).toBe(true)
  expect(celeste.health).toBe(100)
  const [, shot] = log.find(([kind]) => kind === 'shot')! as [string, GameEvents['shot']]
  expect(shot.to.x).toBeCloseTo(13.85, 1)
})

test('a shot at somebody with their hands up refuses the surrender', () => {
  const { world, nia, celeste, tap, run, log } = armed('pistol', 3)
  surrender(world, celeste, nia, 'leave')
  expect(celeste.surrender).toBeDefined()
  run(combatRules.surrender.stopsBlowsFor + 0.1, { aim: north })
  tap({ aim: north, attack: true })
  expect(celeste.surrender).toBeUndefined()
  expect(log.filter(([kind]) => kind === 'surrender').map(([, event]) => (event as GameEvents['surrender']).stage)).toEqual(['offered', 'refused'])
})

test('nobody fires through somebody they spare, and the round stays in the pistol', () => {
  const { world, celeste, aaron, nia, count } = armed(undefined)
  put(celeste, { x: 18, z: 2 })
  put(nia, { x: 20, z: 2 })
  put(aaron, { x: 23, z: 2 })
  Object.assign(celeste, { carrying: ['pistol'], inHand: 'pistol', loaded: 1 })
  aim(world, celeste, { x: 1, z: 0 })
  expect(shoot(world, celeste, 0, { at: aaron, spares: ({ id }) => id === 'nia' })).toBe(false)
  expect([celeste.loaded, count('shot'), nia.health, aaron.health]).toEqual([1, 0, 100, 100])
  put(nia, { x: 25, z: 2 })
  expect(shoot(world, celeste, 0, { at: aaron, spares: ({ id }) => id === 'nia' })).toBe(true)
  expect([nia.health, aaron.health]).toEqual([100, 100 - pistol.damage])
})

test('Nia holds fire at whoever just put their hands up, and can still shoot somebody else', () => {
  const { world, celeste, aaron, nia, tap, count } = armed('pistol', 2)
  Object.assign(nia, { reserve: 4 })
  put(aaron, { x: 7, z: 5 + pistol.shoulder })
  tap({ aim: north })
  surrender(world, celeste, nia, 'leave')
  tap({ aim: north, attack: true })
  expect([count('shot'), celeste.health]).toEqual([0, 100])
  expect(celeste.surrender).toBeDefined()
  expect(nia.reloadingUntil).toBeUndefined()
  tap({ aim: { x: 1, z: 0 }, attack: true })
  expect([count('shot'), aaron.health]).toEqual([1, 100 - pistol.damage])
})

test('a shot pressed in the same moment as raising the pistol is fired', () => {
  const { nia, tap, count } = armed('pistol')
  // One button raises the pistol and counts as a heavy attack too.
  tap({ aim: north, heavy: true, attack: true })
  expect([count('shot'), nia.loaded]).toEqual([1, 1])
})

test('a shot pressed while Nia reels from a heavy blow is fired as soon as the pistol is up', () => {
  const { world, nia, celeste, run, tap, count } = armed('pistol', 1.2)
  strike(world, celeste, true)
  while (!nia.lastHit) run(tickSeconds)
  tap({ aim: north, heavy: true, attack: true })
  expect(count('shot')).toBe(0)
  run(combatRules.heavy.staggers + 0.1, { aim: north })
  expect(count('shot')).toBe(1)
})

test('nobody shoots somebody who has just put their hands up for another person', () => {
  const { world, state, nia, celeste, aaron, tap, count } = armed('pistol', 3)
  put(aaron, { x: celeste.position.x, z: celeste.position.z + 1.5 })
  surrender(world, celeste, aaron, 'leave')
  tap({ aim: north, attack: true })
  expect([count('shot'), nia.loaded, nia.lastMiss?.why]).toEqual([0, 2, 'hands up'])
  state.now += combatRules.surrender.grace
  tap({ aim: north, attack: true })
  expect(count('shot')).toBe(1)
})

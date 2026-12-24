import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { movementRules } from '../interns/movement.ts'
import { stepLockout } from '../lockout/schedule.ts'
import { stepPlayer } from '../player/player.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type InternId, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { vaultables } from '../vault/vault.ts'
import { beginFinisher, combatRules, evade, finishingOf, isBusy, stepCombat, strike } from './combat.ts'

const { light, heavy, evade: dodge, knockout, finishers, chain } = combatRules
const east: Point = { x: 1, z: 0 }

/**
 * Nia and Celeste stand face to face in the open part of the lobby. Everyone else is far away.
 * Rivals never decide anything here, so these tests watch combat alone.
 */
function faceOff(gap = 1.2) {
  const random = seededRandom(7)
  const state = startState(7, 'normal', random)
  const events = mitt<GameEvents>()
  const world: World = { state, events, random }
  const { nia, celeste, aaron, marisol } = state.interns
  const put = (intern: typeof nia, position: Point, facing: number) =>
    Object.assign(intern, { position, facing, room: roomOf(position) })
  put(nia, { x: 4, z: 9 }, 0)
  put(celeste, { x: 4, z: 9 + gap }, Math.PI)
  const log: [keyof GameEvents, unknown][] = []
  events.on('*', (kind, event) => log.push([kind, event]))
  const tap = (input: Partial<Input>) => {
    for (const step of [stepPlayer, stepCombat, stepLockout]) step(world, { ...idleInput, ...input }, tickSeconds)
  }
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++) tap(input)
  }
  const knockOut = (id: InternId, seconds: number = knockout.seconds) => {
    state.interns[id].knockedOutUntil = state.now + seconds
  }
  const count = (kind: keyof GameEvents) => log.filter(([each]) => each === kind).length
  const said = (text: RegExp) => state.notices.some(notice => text.test(notice.text))
  return { state, world, log, run, tap, knockOut, count, said, put, nia, celeste, aaron, marisol }
}

test('a light attack hurts a rival in reach once and costs no stamina', () => {
  const { tap, run, nia, celeste, count } = faceOff()
  tap({ attack: true })
  expect(celeste.health).toBe(100)
  run(1)
  expect(celeste.health).toBe(100 - light.damage)
  expect(nia.stamina).toBe(100)
  expect([count('swing'), count('hit')]).toEqual([1, 1])
})

test('the third light attack in a quick row recovers slowly, and a short pause ends the row', () => {
  const { world, state, run, nia } = faceOff(6)
  const recovers = () => {
    const from = state.now
    strike(world, nia, false)
    expect(nia.attack!.landsAt - from).toBeCloseTo(light.landsAfter)
    while (isBusy(world, nia)) run(tickSeconds)
    return state.now - from
  }
  expect([recovers(), recovers(), recovers(), recovers()].map(seconds => seconds > light.seconds * 1.4)).toEqual([false, false, true, true])
  run(chain.endsAfter + 0.1)
  expect(recovers()).toBeLessThan(light.seconds * 1.1)
})

test('an empty stamina bar does not stop or slow a light attack', () => {
  const { tap, run, nia, celeste, said } = faceOff()
  nia.stamina = 0
  tap({ attack: true })
  run(light.landsAfter + 0.05)
  expect(celeste.health).toBe(100 - light.damage)
  expect(said(/too tired/i)).toBe(false)
})

test('the player learns why a swing hit nobody, and only when somebody was near', () => {
  const missAt = (gap: number, facing = 0) => {
    const { nia, run, world } = faceOff(gap)
    nia.facing = facing
    strike(world, nia, false)
    run(light.seconds)
    return nia.lastMiss?.why
  }
  expect(missAt(light.reach + 0.6)).toBe('out of reach')
  expect(missAt(1.2, Math.PI)).toBe('missed')
  expect(missAt(1.2)).toBeUndefined()
  expect(missAt(7)).toBeUndefined()
})

test('a heavy attack pressed a little early in a stagger still starts', () => {
  const { world, run, tap, celeste, count } = faceOff()
  strike(world, celeste, false)
  run(light.landsAfter + 0.03)
  tap({ heavy: true })
  run(light.staggers + 0.1)
  expect(count('swing')).toBe(2)
})

test('a second light hit soon after the first hurts but does not stop the answer', () => {
  const { world, run, nia, celeste } = faceOff()
  strike(world, nia, false)
  run(light.landsAfter + light.staggers + 0.05)
  expect(strike(world, celeste, true)).toBe(true)
  run(light.seconds - light.landsAfter - light.staggers)
  strike(world, nia, false)
  run(heavy.landsAfter)
  expect(celeste.health).toBe(100 - 2 * light.damage)
  expect(nia.health).toBe(100 - heavy.damage)
})

test('a heavy hit stops an answer that a light hit would not', () => {
  const { world, run, put, nia, celeste, aaron } = faceOff()
  put(aaron, { x: 4, z: 11.4 }, Math.PI)
  strike(world, nia, false)
  strike(world, aaron, true)
  run(light.landsAfter + light.staggers + 0.05)
  strike(world, celeste, true)
  run(1)
  expect(celeste.health).toBe(100 - light.damage - heavy.damage)
  expect(nia.health).toBe(100)
})

test('a light hit always stops a heal, even right after another', () => {
  const { world, run, nia, celeste } = faceOff()
  nia.carrying = ['heal']
  strike(world, celeste, false)
  run(light.seconds)
  run(0.1, { heal: true })
  expect(nia.healProgress).toBeDefined()
  strike(world, celeste, false)
  run(light.landsAfter + 0.05)
  expect(nia.healProgress).toBeUndefined()
})

test('a heavy attack hits harder, lands later and spends stamina even on a miss', () => {
  const { tap, run, nia, celeste } = faceOff(6)
  tap({ heavy: true })
  expect(nia.stamina).toBe(100 - heavy.stamina)
  run(2)
  expect(celeste.health).toBe(100)
  expect(heavy.damage).toBeGreaterThan(light.damage)
  expect(heavy.landsAfter).toBeGreaterThan(light.landsAfter)
})

test.each(['heavy', 'evade'] as const)('without enough stamina %s does not start, and the player is told', action => {
  const { tap, nia, state, said } = faceOff()
  nia.stamina = 5
  tap({ [action]: true })
  expect(isBusy({ state } as World, nia)).toBe(false)
  expect(nia.stamina).toBeGreaterThanOrEqual(5)
  expect(said(/too tired/i)).toBe(true)
})

test('an attack misses someone behind you or behind a wall', () => {
  const behind = faceOff()
  behind.nia.facing = Math.PI
  behind.tap({ attack: true })
  behind.run(1)
  expect(behind.celeste.health).toBe(100)

  const walled = faceOff()
  const door = roomOf({ x: 14.6, z: 1 })
  walled.put(walled.nia, { x: 13.4, z: 1 }, Math.PI / 2)
  walled.put(walled.celeste, { x: 14.6, z: 1 }, -Math.PI / 2)
  expect(door).not.toBe(walled.nia.room)
  walled.tap({ attack: true })
  walled.run(1)
  expect(walled.celeste.health).toBe(100)
})

test('an attack turns to a rival who stands a little to the side', () => {
  const { tap, run, put, celeste } = faceOff()
  put(celeste, { x: 5, z: 9.4 }, 0)
  tap({ attack: true })
  run(1)
  expect(celeste.health).toBe(100 - light.damage)
})

test('nobody walks during their own attack, and a tap during it follows on', () => {
  const { tap, run, nia, count } = faceOff(6)
  tap({ heavy: true })
  const { z } = nia.position
  run(heavy.seconds - 0.1, { move: east })
  expect(nia.position).toEqual({ x: 4, z })
  tap({ attack: true })
  run(0.2)
  expect(count('swing')).toBe(2)
})

test('an evade during the wind-up leaves reach before the blow lands', () => {
  const { world, tap, run, nia, celeste } = faceOff()
  expect(strike(world, celeste, true)).toBe(true)
  run(0.1)
  tap({ evade: true })
  run(1)
  expect(nia.health).toBe(100)
  expect(nia.position.z).toBeLessThan(9 - dodge.metres + 0.2)
  expect(nia.stamina).toBeLessThan(100)
})

test('an evade follows the stick and stops at walls', () => {
  const { world, run, put, nia } = faceOff(6)
  evade(world, nia, east)
  run(1)
  expect(nia.position.x).toBeCloseTo(4 + dodge.metres, 0)
  put(nia, { x: 0.6, z: 9 }, 0)
  nia.stamina = 100
  evade(world, nia, { x: -1, z: 0 })
  run(1)
  expect(nia.position.x).toBeGreaterThan(0.3)
})

test('stamina waits before it returns after a heavy attack', () => {
  const { tap, run, nia } = faceOff(6)
  tap({ heavy: true })
  run(heavy.seconds + movementRules.recoveryDelay - 0.2)
  expect(nia.stamina).toBe(100 - heavy.stamina)
  run(1)
  expect(nia.stamina).toBeGreaterThan(100 - heavy.stamina)
})

test('a hit stops the attack or the heal of the person it lands on', () => {
  const { world, run, nia, celeste, tap, log } = faceOff()
  strike(world, celeste, true)
  tap({ attack: true })
  run(1.5)
  expect(nia.health).toBe(100)

  nia.health = 60
  nia.carrying = ['heal']
  strike(world, celeste, false)
  run(light.landsAfter + 0.05, { heal: true })
  expect(log.filter(([kind]) => kind === 'heal').map(([, event]) => event)).toEqual([
    { intern: 'nia', stage: 'started' }, { intern: 'nia', stage: 'stopped' },
  ])
  expect(nia.healProgress).toBeUndefined()
  expect(nia.carrying).toEqual(['heal'])
})

test('melee knocks a rival out for a while and never ends their round', () => {
  const { tap, run, state, celeste, count, said } = faceOff()
  celeste.health = 5
  tap({ attack: true })
  run(0.5)
  expect(celeste.knockedOutUntil).toBeGreaterThan(state.now)
  expect(celeste.outcome).toBeUndefined()
  expect(count('knockout')).toBe(1)
  expect(said(/Celeste is knocked out/)).toBe(true)
  run(knockout.seconds)
  expect(celeste.knockedOutUntil).toBeUndefined()
  expect(celeste.health).toBe(knockout.wakesWith)
  expect(count('wake')).toBe(1)
})

test('the player is told when they are knocked out and when they wake', () => {
  const { world, run, nia, celeste, said } = faceOff()
  nia.health = 5
  strike(world, celeste, false)
  run(0.5)
  expect(nia.knockedOutUntil).toBeDefined()
  expect(said(/Celeste knocked you out/)).toBe(true)
  run(knockout.seconds)
  expect(said(/You are awake/)).toBe(true)
  expect(nia.outcome).toBeUndefined()
})

test('someone who is knocked out cannot act and is not hit again', () => {
  const { world, knockOut, tap, run, celeste, nia } = faceOff()
  knockOut('celeste')
  expect(strike(world, celeste, false)).toBe(false)
  expect(evade(world, celeste, east)).toBe(false)
  tap({ attack: true })
  run(1)
  expect(celeste.health).toBe(100)
  expect(beginFinisher(world, celeste, nia, 'kill')).toBe(false)
})

test('the prompt over a knocked-out rival names both choices with their time and noise', () => {
  const { knockOut, run, state, celeste, put } = faceOff()
  run(0.1)
  expect(state.prompt).toBeUndefined()
  knockOut('celeste')
  run(0.1)
  expect(state.prompt?.action).toBe('incapacitate')
  expect(state.prompt?.text).toMatch(/Hold.*Celeste.*quiet.*Heavy.*kill.*loud/i)
  put(celeste, { x: 4, z: 14 }, 0)
  run(0.1)
  expect(state.prompt).toBeUndefined()
})

test('holding the action takes a rival out alive, and it takes longer than killing', () => {
  const { knockOut, run, celeste, count, state } = faceOff()
  knockOut('celeste')
  run(0.1)
  run(finishers.kill.seconds + 0.2, { action: true })
  expect(celeste.outcome).toBeUndefined()
  expect(state.prompt?.text).toMatch(/Keep holding/)
  run(finishers.incapacitate.seconds, { action: true })
  expect(celeste.outcome).toBe('incapacitated')
  expect(count('finisher')).toBe(2)
})

test('a prompt from another system keeps the action button', () => {
  const { world, knockOut, nia, state } = faceOff()
  knockOut('celeste')
  state.prompt = { action: 'exit', text: 'Leave' }
  stepCombat(world, { ...idleInput, action: true }, tickSeconds)
  expect(finishingOf(nia)).toBeUndefined()
  expect(state.prompt.action).toBe('exit')
})

test('letting go cancels it and leaves the knockout and its clock as they were', () => {
  const { knockOut, run, celeste, nia } = faceOff()
  knockOut('celeste')
  const wakesAt = celeste.knockedOutUntil
  run(0.1)
  run(finishers.incapacitate.seconds - 0.5, { action: true })
  expect(finishingOf(nia)).toBeDefined()
  run(0.1)
  expect(finishingOf(nia)).toBeUndefined()
  run(1, { action: true })
  expect(celeste.outcome).toBeUndefined()
  expect(celeste.knockedOutUntil).toBe(wakesAt!)
})

test('a heavy attack over a knocked-out rival kills them', () => {
  const { knockOut, tap, run, celeste, log, nia } = faceOff()
  knockOut('celeste')
  tap({ heavy: true })
  expect(nia.stamina).toBe(100)
  run(finishers.kill.seconds + 0.1)
  expect(celeste.outcome).toBe('dead')
  expect(log.filter(([kind]) => kind === 'finisher').map(([, event]) => event)).toEqual([
    { intern: 'celeste', by: 'nia', kind: 'kill', done: false },
    { intern: 'celeste', by: 'nia', kind: 'kill', done: true },
  ])
  expect(finishers.kill.heardWithin).toBeGreaterThan(finishers.incapacitate.heardWithin)
})

test('a heavy attack goes to a standing rival before a knocked-out one', () => {
  const { knockOut, tap, run, put, celeste, aaron } = faceOff()
  knockOut('celeste')
  put(aaron, { x: 4.6, z: 10 }, 0)
  tap({ heavy: true })
  run(finishers.kill.seconds + 1)
  expect(celeste.outcome).toBeUndefined()
  expect(aaron.health).toBe(100 - heavy.damage)
})

test('moving, being hit or the target waking each stop a kill', () => {
  const moved = faceOff()
  moved.knockOut('celeste')
  moved.tap({ heavy: true })
  moved.run(0.1, { move: east })
  moved.run(3)
  expect(moved.celeste.outcome).toBeUndefined()

  const hit = faceOff()
  hit.knockOut('celeste')
  hit.put(hit.aaron, { x: 5.2, z: 9 }, -Math.PI / 2)
  hit.tap({ heavy: true })
  strike(hit.world, hit.aaron, false)
  hit.run(3)
  expect(hit.nia.health).toBe(100 - light.damage)
  expect(hit.celeste.outcome).toBeUndefined()

  const woke = faceOff()
  woke.knockOut('celeste', 0.5)
  woke.tap({ heavy: true })
  woke.run(3)
  expect(woke.celeste.outcome).toBeUndefined()
  expect(woke.said(/Celeste woke up/)).toBe(true)
})

test('a rival can kill the player', () => {
  const { world, knockOut, run, celeste, nia } = faceOff()
  knockOut('nia')
  expect(beginFinisher(world, celeste, nia, 'kill')).toBe(true)
  expect(finishingOf(celeste)).toMatchObject({ target: 'nia', kind: 'kill' })
  run(finishers.kill.seconds + 0.1)
  expect(nia.outcome).toBe('dead')
})

test('the player hears a fight they cannot see, once in a while, without names', () => {
  const { world, run, put, celeste, aaron, nia, state } = faceOff()
  put(nia, { x: 13, z: 1 }, 0)
  put(celeste, { x: 15, z: 1 }, 0)
  put(aaron, { x: 15, z: 2.2 }, Math.PI)
  for (let blow = 0; blow < 3; blow++) {
    strike(world, celeste, false)
    run(light.seconds + 0.1)
  }
  expect(aaron.health).toBe(100 - light.damage * 3)
  const heard = state.notices.filter(notice => notice.kind === 'sound')
  expect(heard).toHaveLength(1)
  expect(heard[0]!.text).not.toMatch(/Celeste|Aaron/)
  expect(heard[0]!.position).toBeDefined()
})

test('a fight replays the same way', () => {
  const [first, second] = [1, 2].map(() => {
    const { world, tap, run, celeste, state } = faceOff()
    strike(world, celeste, true)
    tap({ evade: true, move: east })
    run(1)
    tap({ heavy: true })
    run(3, { move: { x: 0, z: 1 } })
    return JSON.stringify(state)
  })
  expect(first).toBe(second!)
})

/** Seconds from now until somebody can act again. */
function secondsBusy({ world, tap }: ReturnType<typeof faceOff>, intern: Parameters<typeof isBusy>[1]) {
  const from = world.state.now
  while (isBusy(world, intern)) tap({})
  return world.state.now - from
}

test('being hit after a missed heavy attack never ends the recovery sooner', () => {
  const scene = faceOff(6)
  const { world, run, put, nia, aaron } = scene
  strike(world, nia, true)
  run(0.45)
  put(aaron, { x: 4, z: 8 }, 0)
  strike(world, aaron, false)
  run(light.landsAfter + 0.05)
  expect(nia.health).toBe(100 - light.damage)
  expect(world.state.now + secondsBusy(scene, nia)).toBeCloseTo(heavy.seconds, 1)
})

test('a second hit never shortens a stagger', () => {
  const scene = faceOff()
  const { world, run, put, nia, celeste, aaron } = scene
  put(aaron, { x: 4, z: 8 }, 0)
  strike(world, celeste, true)
  run(heavy.landsAfter - light.landsAfter + 0.05)
  strike(world, aaron, false)
  run(light.landsAfter + 0.05)
  expect(nia.health).toBe(100 - heavy.damage - light.damage)
  expect(world.state.now + secondsBusy(scene, nia)).toBeCloseTo(heavy.landsAfter + heavy.staggers, 1)
})

test('two blows that land together both count', () => {
  const { world, run, nia, celeste } = faceOff()
  nia.health = celeste.health = 5
  strike(world, celeste, false)
  strike(world, nia, false)
  run(0.5)
  expect([nia.knockedOutUntil, celeste.knockedOutUntil].every(until => until !== undefined)).toBe(true)
})

test('pressing heavy attack again and again does not restart a kill', () => {
  const { knockOut, tap, run, celeste, count } = faceOff()
  knockOut('celeste')
  for (let press = 0; press < finishers.kill.seconds * 5 + 1; press++) {
    tap({ heavy: true })
    run(0.2 - tickSeconds)
  }
  expect(celeste.outcome).toBe('dead')
  expect(count('finisher')).toBe(2)
})

test('a heal and a finisher never run together', () => {
  const { world, knockOut, run, tap, nia, celeste, aaron, put } = faceOff()
  nia.health = 50
  nia.carrying = ['heal']
  knockOut('celeste')
  run(0.5, { heal: true })
  expect(nia.healProgress).toBeGreaterThan(0)
  tap({ heavy: true, heal: true })
  while (nia.finishing) {
    expect(nia.healProgress).toBeUndefined()
    tap({ heal: true })
  }
  expect(celeste.outcome).toBe('dead')
  expect(nia.carrying).toEqual(['heal'])

  // A rival that starts to heal gives the finisher up.
  put(aaron, { x: 4, z: 8 }, 0)
  knockOut('nia')
  beginFinisher(world, aaron, nia, 'kill')
  aaron.healProgress = 0.1
  run(0.1)
  expect(aaron.finishing).toBeUndefined()
  expect(aaron.healProgress).toBe(0.1)
})

/** The whole game in its real order. Every rival is out cold, and Celeste lies beside Nia. */
function beside(position: Point) {
  const simulation = createSimulation(7, 'normal')
  const { state } = simulation
  const { nia, celeste } = state.interns
  const room = roomOf(position)
  Object.assign(nia, { position, room })
  Object.assign(celeste, { position: { x: position.x + 0.9, z: position.z - 0.5 }, room })
  for (const rival of Object.values(state.interns)) if (rival !== nia) rival.knockedOutUntil = 50
  const hold = (seconds: number, action: boolean) => {
    for (let tick = 0; tick < seconds / tickSeconds; tick++) simulation.step({ ...idleInput, action })
  }
  return { state, nia, celeste, hold }
}
const wholeHold = finishers.incapacitate.seconds + 0.2

test('one hold takes the heal and nobody out, and the next hold takes a rival out', () => {
  const { state, nia, celeste, hold } = beside({ x: 4, z: 9 })
  state.pickups[0]!.position = { x: 4, z: 9.5 }
  hold(0.1, false)
  expect(state.prompt?.action).toBe('take')
  hold(wholeHold, true)
  expect(nia.carrying).toEqual(['heal'])
  expect(celeste.outcome).toBeUndefined()
  hold(0.1, false)
  expect(state.prompt?.action).toBe('incapacitate')
  hold(wholeHold, true)
  expect(celeste.outcome).toBe('incapacitated')
})

test('one hold beside the copier runs it and takes nobody out', () => {
  const { state, celeste, hold } = beside({ x: 19.25, z: 22.5 })
  hold(0.1, false)
  expect(state.prompt?.action).toBe('diversion')
  hold(wholeHold, true)
  expect(state.copierRuns?.G4).toBeDefined()
  expect(celeste.outcome).toBeUndefined()
})

test('a hold that began before an exit was in reach does nothing there', () => {
  const at = { x: 24.6, z: 1.8 }
  const { state, nia, celeste, hold } = beside(at)
  state.exits = [{ position: { x: 25.3, z: 1.2 }, room: 'G2', state: 'live' }]
  hold(wholeHold, true)
  expect(state.prompt?.action).toBe('exit')
  expect([nia.outcome, celeste.outcome]).toEqual([undefined, undefined])
})

test('an exit does not take the button over from a hold that is putting somebody out', () => {
  const { state, celeste, hold } = beside({ x: 24.6, z: 1.8 })
  hold(0.1, false)
  hold(1, true)
  state.exits = [{ position: { x: 25.3, z: 1.2 }, room: 'G2', state: 'live' }]
  hold(0.1, true)
  expect(state.prompt?.text).toMatch(/Keep holding/)
  hold(wholeHold - 1, true)
  expect(celeste.outcome).toBe('incapacitated')
})

test('the prompt offers a kill only when heavy attack would do that', () => {
  const { knockOut, run, state, put, aaron } = faceOff()
  knockOut('celeste')
  put(aaron, { x: 4, z: 7.8 }, 0)
  run(0.1)
  expect(state.prompt?.text).toMatch(/Hold/)
  expect(state.prompt?.text).not.toMatch(/kill/i)
})

test.each([['kill', /Celeste is about to kill you/], ['incapacitate', /Celeste is putting you out of the round/]] as const)(
  'the player is told when a rival starts to %s them', (kind, text) => {
    const { world, knockOut, celeste, nia, said } = faceOff()
    knockOut('nia')
    beginFinisher(world, celeste, nia, kind)
    expect(said(text)).toBe(true)
  })

test('the shared state shows the attack and the finisher for the drawing', () => {
  const { world, knockOut, run, nia, celeste } = faceOff()
  strike(world, nia, true)
  expect(nia.attack).toEqual({ heavy: true, landsAt: heavy.landsAfter })
  run(heavy.landsAfter + 0.1)
  expect(nia.attack).toBeDefined()
  run(heavy.seconds)
  expect(nia.attack).toBeUndefined()
  knockOut('celeste')
  const { now } = world.state
  beginFinisher(world, nia, celeste, 'kill')
  expect(nia.finishing).toEqual({ target: 'celeste', kind: 'kill', endsAt: now + finishers.kill.seconds })
})

/** Evade straight back from Celeste and measure how long it takes until walking is possible again. */
function secondsToEvade(id: 'nia' | 'aaron', gap: number) {
  const scene = faceOff(gap)
  const { world, put, nia, aaron } = scene
  const intern = scene[id]
  if (id === 'aaron') {
    put(nia, { x: 24, z: 2 }, 0)
    put(aaron, { x: 4, z: 9 }, 0)
  }
  expect(evade(world, intern, { x: 0, z: -1 })).toBe(true)
  return secondsBusy(scene, intern)
}

test('Aaron recovers sooner than others after an evade out of close contact', () => {
  expect(secondsToEvade('nia', 1.2)).toBeCloseTo(dodge.seconds + dodge.recovery, 1)
  expect(secondsToEvade('aaron', 1.2)).toBeCloseTo(dodge.seconds + dodge.aaronsRecovery, 1)
  expect(dodge.aaronsRecovery).toBeLessThan(dodge.recovery - 0.1)
})

test('Aaron gains nothing from an evade with nobody close, and pays the same stamina', () => {
  expect(secondsToEvade('aaron', 6)).toBeCloseTo(dodge.seconds + dodge.recovery, 1)
  const { world, aaron } = faceOff()
  evade(world, aaron, east)
  expect(aaron.stamina).toBe(100 - dodge.stamina)
})

test('Aaron gains nothing when a wall keeps him in reach', () => {
  const scene = faceOff()
  const { world, put, nia, aaron, celeste } = scene
  put(nia, { x: 24, z: 2 }, 0)
  put(aaron, { x: 0.4, z: 9 }, 0)
  put(celeste, { x: 1.6, z: 9 }, 0)
  evade(world, aaron, { x: -1, z: 0 })
  expect(secondsBusy(scene, aaron)).toBeCloseTo(dodge.seconds + dodge.recovery, 1)
})

test('the state says who hit, knocked out and finished somebody', () => {
  const { world, run, state, nia, celeste } = faceOff()
  nia.health = 5
  strike(world, celeste, true)
  run(heavy.seconds)
  expect(nia.lastHit).toMatchObject({ by: 'celeste', heavy: true })
  expect(nia.lastHit!.at).toBeCloseTo(heavy.landsAfter, 1)
  beginFinisher(world, celeste, nia, 'kill')
  expect(nia.endedBy).toBeUndefined()
  run(finishers.kill.seconds + 0.1)
  expect(state.interns.nia.endedBy).toEqual({ by: 'celeste', kind: 'kill' })
})

test('an attack reports either a hit or a miss', () => {
  const near = faceOff()
  near.tap({ attack: true })
  near.run(1)
  expect([near.count('hit'), near.count('miss')]).toEqual([1, 0])
  const far = faceOff(6)
  far.tap({ attack: true })
  far.run(1)
  expect([far.count('hit'), far.count('miss')]).toEqual([0, 1])
})

const secondsAfterYarasBlow = (gap: number, isHeavy: boolean) => {
  const scene = faceOff(gap)
  const { yara } = scene.state.interns
  scene.put(scene.celeste, { x: 24, z: 2 }, 0)
  scene.put(yara, { x: 4, z: 9 + gap }, Math.PI)
  strike(scene.world, yara, isHeavy)
  return secondsBusy(scene, yara)
}

test('Yara is free again sooner after a light attack that lands, but not after a miss or a heavy one', () => {
  expect(secondsAfterYarasBlow(1.2, false)).toBeCloseTo(light.landsAfter + light.yarasRecovery, 1)
  expect(secondsAfterYarasBlow(5, false)).toBeCloseTo(light.seconds, 1)
  expect(secondsAfterYarasBlow(1.2, true)).toBeCloseTo(combatRules.heavy.seconds, 1)
})

test('a swing meant for one person passes somebody the attacker spares, even when they stand nearer', () => {
  for (const heavySwing of [false, true]) {
    const { world, run, put, nia, celeste, aaron } = faceOff()
    put(celeste, { x: 4, z: 10.4 }, Math.PI)
    put(nia, { x: 4.4, z: 9.7 }, 0)
    put(aaron, { x: 4, z: 9 }, 0)
    expect(strike(world, celeste, heavySwing, { at: aaron, spares: ({ id }) => id === 'nia' })).toBe(true)
    run(1.2)
    expect(nia.health).toBe(100)
    expect(aaron.health).toBeLessThan(100)
  }
})

test('a swing whose target got away hits nobody who is spared, and still hits others', () => {
  for (const [spares, health] of [[['nia'], 100], [[], 100 - light.damage]] as const) {
    const { world, run, put, nia, celeste, aaron } = faceOff()
    put(aaron, { x: 4, z: 9.2 }, 0)
    put(nia, { x: 4.3, z: 9.2 }, 0)
    strike(world, celeste, false, { at: aaron, spares: ({ id }) => spares.some(each => each === id) })
    put(aaron, { x: 4, z: 4 }, 0)
    run(1)
    expect(nia.health).toBe(health)
  }
})

test('a promise made during the wind-up stops the blow', () => {
  const { world, run, nia, celeste } = faceOff()
  let isAtPeace = false
  strike(world, celeste, true, { at: nia, spares: () => isAtPeace })
  run(0.1)
  isAtPeace = true
  run(1)
  expect(nia.health).toBe(100)
})

/** Why Nia's swing at Celeste missed, with the reception counter between them and nobody else about. */
function missOverCounter(gait: 'quiet' | 'walk') {
  const { world, run, put, nia, celeste, aaron } = faceOff()
  const { minX, maxX, minZ, maxZ } = vaultables.find(({ id }) => id === 'counter')!.bounds
  const x = (minX + maxX) / 2
  put(aaron, { x: 4, z: 4 }, 0)
  put(nia, { x, z: minZ - 0.5 }, 0)
  put(celeste, { x, z: maxZ + 0.9 }, Math.PI)
  celeste.gait = gait
  strike(world, nia, false)
  run(light.seconds)
  return nia.lastMiss?.why
}

test('a miss never tells the player about somebody they cannot see', () => {
  expect(missOverCounter('walk')).toBe('out of reach')
  expect(missOverCounter('quiet')).toBeUndefined()
})

test('the player learns that an evade got them out of the way of a blow, and only then', () => {
  const { world, state, run, nia, celeste } = faceOff()
  run(tickSeconds, { evade: true })
  run(1)
  expect(nia.lastEvade).toBeUndefined()
  nia.position = { x: 4, z: 9 }
  strike(world, celeste, true, { at: nia })
  run(0.3)
  const startedAt = state.now
  run(tickSeconds, { evade: true })
  run(1)
  expect(nia.health).toBe(100)
  expect(nia.lastEvade!.at).toBeGreaterThan(startedAt)
})

test('a swing at somebody Nia can see further ahead says that they are out of reach', () => {
  const { world, run, nia } = faceOff(5)
  strike(world, nia, false)
  run(light.seconds)
  expect(nia.lastMiss?.why).toBe('out of reach')
})

test('a strike at somebody who touches the attacker lands on any side, and never turns from somebody in front', () => {
  for (const angle of [0, 1, 2, Math.PI]) {
    const { world, run, put, nia, celeste } = faceOff()
    put(nia, { x: 4, z: 9 }, 0)
    put(celeste, { x: 4 + Math.sin(angle) * 0.6, z: 9 + Math.cos(angle) * 0.6 }, 0)
    strike(world, nia, false)
    run(1)
    expect(celeste.health).toBe(100 - light.damage)
  }
  const { world, run, put, nia, celeste, aaron } = faceOff()
  put(aaron, { x: 4, z: 8.4 }, 0)
  strike(world, nia, false)
  run(1)
  expect([aaron.health, celeste.health]).toEqual([100, 100 - light.damage])
})

test('a target who shuffles aside at touching distance is still hit, but not one who evades', () => {
  for (const evades of [false, true]) {
    const { world, run, put, nia, celeste } = faceOff(0.6)
    strike(world, nia, false)
    run(light.landsAfter - 0.1)
    put(celeste, { x: 4.6, z: 9 }, 0)
    if (evades) celeste.evadingUntil = world.state.now + 0.3
    run(0.3)
    expect(celeste.health).toBe(evades ? 100 : 100 - light.damage)
  }
})

test('Nia strikes at whoever the camera looks at, whichever way she stands', () => {
  const { run, put, nia, celeste, aaron } = faceOff()
  put(nia, { x: 4, z: 9 }, 0)
  put(celeste, { x: 4.7, z: 9.7 }, 0)
  put(aaron, { x: 4, z: 7.8 }, 0)
  // The camera looks back at Aaron while the body faces Celeste.
  run(tickSeconds, { attack: true, look: { x: 0, z: -1 } })
  run(1, { look: { x: 0, z: -1 } })
  expect([aaron.health, celeste.health]).toEqual([100 - light.damage, 100])
  // With nobody in the middle of the view, the strike goes to whoever is in front of the body.
  put(nia, { x: 4, z: 9 }, 0)
  run(tickSeconds, { attack: true, look: { x: -1, z: 0 } })
  run(1)
  expect(celeste.health).toBe(100 - light.damage)
})

test('a strike stops at somebody who stands between, and never passes through them', () => {
  const { world, run, put, nia, celeste, aaron } = faceOff(1.4)
  put(aaron, { x: 4, z: 9.7 }, 0)
  strike(world, celeste, true, { at: nia })
  run(1.2)
  expect([nia.health, aaron.health]).toEqual([100, 100 - heavy.damage])
  aaron.health = 100
  strike(world, celeste, false, { at: nia, spares: ({ id }) => id === 'aaron' })
  run(1.2)
  expect([nia.health, aaron.health]).toEqual([100, 100])
})

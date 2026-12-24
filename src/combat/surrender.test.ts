import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepLockout } from '../lockout/schedule.ts'
import { stepPlayer } from '../player/player.ts'
import { roomOf } from '../simulation/geometry.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type Intern, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { acceptSurrender, combatRules, isBusy, stepCombat, strike, surrender, withdrawSurrender } from './combat.ts'

const { waits, within } = combatRules.surrender

const put = (intern: Intern, position: Point, facing: number) => Object.assign(intern, { position, facing, room: roomOf(position) })

/** Nia and Celeste stand face to face in the lobby, with nobody else near. Rivals decide nothing here. */
function faceOff(gap = 1.2) {
  const random = seededRandom(7)
  const state = startState(7, 'normal', random)
  const world: World = { state, random, events: mitt<GameEvents>() }
  const { nia, celeste, aaron } = state.interns
  state.pickups = []
  put(nia, { x: 4, z: 7 }, 0)
  put(celeste, { x: 4, z: 7 + gap }, Math.PI)
  const stages: string[] = []
  world.events.on('surrender', ({ intern, to, stage }) => stages.push(`${intern} to ${to}: ${stage}`))
  const run = (seconds: number, input: Partial<Input> = {}) => {
    for (let tick = 0; tick < Math.round(seconds / tickSeconds); tick++)
      for (const step of [stepPlayer, stepCombat, stepLockout]) step(world, { ...idleInput, ...input }, tickSeconds)
  }
  const press = (input: Partial<Input>) => {
    run(tickSeconds)
    run(tickSeconds, input)
    run(tickSeconds)
  }
  const said = (text: RegExp) => state.notices.some(notice => text.test(notice.text))
  return { world, state, nia, celeste, aaron, run, press, said, stages }
}

test('somebody who surrenders stays in the round, stands still and cannot strike', () => {
  const { world, nia, celeste, stages, said } = faceOff()
  celeste.carrying.push('heal')
  expect(surrender(world, celeste, nia, 'heal')).toBe(true)
  expect(celeste.outcome).toBeUndefined()
  expect(celeste.knockedOutUntil).toBeUndefined()
  expect(celeste.surrender).toMatchObject({ to: 'nia', offers: 'heal' })
  expect(isBusy(world, celeste)).toBe(true)
  expect(strike(world, celeste, false)).toBe(false)
  expect(stages).toEqual(['celeste to nia: offered'])
  expect(said(/Celeste surrenders/)).toBe(true)
})

test('nobody surrenders from far away, twice at once, while down or with something they lack', () => {
  const { world, nia, celeste, state } = faceOff()
  expect(surrender(world, celeste, nia, 'heal')).toBe(false)
  celeste.knockedOutUntil = state.now + 5
  expect(surrender(world, celeste, nia, 'leave')).toBe(false)
  celeste.knockedOutUntil = undefined
  expect(surrender(world, celeste, nia, 'leave')).toBe(true)
  expect(surrender(world, celeste, nia, 'leave')).toBe(false)
  const far = faceOff(within + 1)
  expect(surrender(far.world, far.celeste, far.nia, 'leave')).toBe(false)
})

test('one press accepts: Nia gets the item, and the other can act again', () => {
  const { world, state, nia, celeste, press, run, stages } = faceOff()
  celeste.carrying.push('heal')
  surrender(world, celeste, nia, 'heal')
  run(tickSeconds)
  expect(state.prompt).toMatchObject({ action: 'surrender', text: 'Accept the heal and let Celeste go' })
  press({ action: true })
  expect(nia.carrying).toEqual(['heal'])
  expect(celeste.carrying).toEqual([])
  expect(celeste.surrender).toBeUndefined()
  expect(isBusy(world, celeste)).toBe(false)
  expect(stages.at(-1)).toBe('celeste to nia: accepted')
})

test('only the person it was offered to can accept', () => {
  const { world, nia, celeste, aaron } = faceOff()
  put(aaron, { x: 5, z: 8 }, 0)
  surrender(world, celeste, nia, 'leave')
  expect(acceptSurrender(world, aaron, celeste)).toBe(false)
  expect(acceptSurrender(world, nia, celeste)).toBe(true)
})

test('a hit refuses the surrender and hurts as much as any other', () => {
  const { nia, celeste, world, run, stages } = faceOff()
  surrender(world, celeste, nia, 'leave')
  run(tickSeconds, { attack: true })
  run(combatRules.light.landsAfter + 0.1)
  expect(celeste.health).toBe(100 - combatRules.light.damage)
  expect(celeste.surrender).toBeUndefined()
  expect(stages.at(-1)).toBe('celeste to nia: refused')
})

test('a surrender that nobody answers ends, and so does one that the other walks away from', () => {
  const { world, nia, celeste, run, stages } = faceOff()
  surrender(world, celeste, nia, 'leave')
  run(waits - 0.2)
  expect(celeste.surrender).toBeDefined()
  run(0.4)
  expect(celeste.surrender).toBeUndefined()
  surrender(world, celeste, nia, 'leave')
  put(nia, { x: 4, z: 1 }, 0)
  run(tickSeconds * 2)
  expect(stages.filter(stage => stage.endsWith('withdrawn'))).toHaveLength(2)
})

test('a rival can break a surrender and act at once', () => {
  const { world, nia, celeste } = faceOff()
  surrender(world, celeste, nia, 'leave')
  withdrawSurrender(world, celeste)
  expect(strike(world, celeste, false)).toBe(true)
})

/** Celeste has just hurt Nia badly. */
function beaten() {
  const scene = faceOff()
  const { nia, state } = scene
  nia.health = 20
  nia.carrying.push('heal')
  nia.lastHit = { by: 'celeste', at: state.now, heavy: false }
  scene.run(tickSeconds)
  return scene
}

test('badly hurt beside whoever struck her, Nia can surrender with what is in her hand', () => {
  const { state, nia, celeste, press, world, said } = beaten()
  expect(state.prompt).toMatchObject({ action: 'surrender', text: 'Surrender your heal to Celeste' })
  press({ action: true })
  expect(nia.surrender).toMatchObject({ to: 'celeste', offers: 'heal' })
  acceptSurrender(world, celeste, nia)
  expect(celeste.carrying).toEqual(['heal'])
  expect(said(/Celeste accepts/)).toBe(true)
})

test('Nia is only asked when she is badly hurt, was struck lately and the striker is still close', () => {
  for (const change of [
    ({ nia }: ReturnType<typeof beaten>) => { nia.health = 80 },
    ({ nia }: ReturnType<typeof beaten>) => { nia.lastHit!.at -= 60 },
    ({ celeste }: ReturnType<typeof beaten>) => put(celeste, { x: 4, z: 1 }, 0),
    ({ celeste, state }: ReturnType<typeof beaten>) => { celeste.knockedOutUntil = state.now + 9 },
  ]) {
    const scene = beaten()
    change(scene)
    scene.run(tickSeconds * 2)
    expect(scene.state.prompt?.action).not.toBe('surrender')
  }
})

test('moving or striking takes the surrender back, and she cannot offer another at once', () => {
  for (const input of [{ move: { x: 1, z: 0 } }, { attack: true }]) {
    const { nia, press, run, state, stages } = beaten()
    press({ action: true })
    run(0.3, input)
    expect(nia.surrender).toBeUndefined()
    expect(stages.at(-1)).toBe('nia to celeste: withdrawn')
    run(1.5)
    expect(state.prompt?.action).not.toBe('surrender')
  }
})

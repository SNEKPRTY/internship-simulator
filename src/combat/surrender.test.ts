import { expect, test } from 'bun:test'
import mitt from 'mitt'
import { stepLockout } from '../lockout/schedule.ts'
import { stepPlayer } from '../player/player.ts'
import { doorCentre, doors, roomOf } from '../simulation/geometry.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { seededRandom } from '../simulation/random.ts'
import { startState } from '../simulation/starts.ts'
import { idleInput, tickSeconds, type GameEvents, type Input, type Intern, type Point } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import { acceptSurrender, beginFinisher, combatRules, isBusy, stepCombat, stepYield, strike, surrender, withdrawSurrender } from './combat.ts'

const { waits, within, readFor } = combatRules.surrender
const timeToRead = readFor + tickSeconds * 2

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
      for (const step of [stepPlayer, stepCombat, stepYield, stepLockout]) step(world, { ...idleInput, ...input }, tickSeconds)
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
  run(combatRules.surrender.stopsBlowsFor + 0.1)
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

/** The whole game, with Celeste close behind a badly hurt Nia and everybody else gone. */
function cornered(at: Point, facing: number, behind: Point) {
  const { state, step } = createSimulation(7, 'normal')
  const { nia, celeste, aaron, marisol } = state.interns
  state.pickups = []
  state.shelves = []
  aaron.outcome = marisol.outcome = 'incapacitated'
  put(nia, at, facing)
  put(celeste, behind, facing)
  nia.health = 20
  nia.lastHit = { by: 'celeste', at: state.now, heavy: false }
  const press = () => {
    step(idleInput)
    const shown = state.prompt?.action
    step({ ...idleInput, action: true })
    return shown
  }
  return { state, nia, press }
}

test('a shut door keeps the action button, even with whoever struck Nia behind her', () => {
  const door = doors.find(({ a, b }) => a.x === b.x)!
  const { x, z } = doorCentre(door)
  const { state, nia, press } = cornered({ x: x - 0.8, z }, Math.PI / 2, { x: x - 2.4, z })
  state.shutDoors = [door.id]
  expect(press()).toBe('door')
  expect(nia.surrender).toBeUndefined()
  expect(state.shutDoors).not.toContain(door.id)
})

test('something to vault keeps the action button too', () => {
  const { nia, press } = cornered({ x: 6, z: 18 }, Math.PI, { x: 6, z: 19.6 })
  expect(press()).toBe('vault')
  expect(nia.surrender).toBeUndefined()
  expect(nia.vault).toBeDefined()
})

test('in the open the whole game still offers the surrender', () => {
  const { nia, press } = cornered({ x: 4, z: 7 }, 0, { x: 4, z: 5.4 })
  expect(press()).toBe('surrender')
  expect(nia.surrender).toBeDefined()
})

test('a surrender pressed while running lasts until Nia lets go and moves again', () => {
  const { nia, run, stages } = beaten()
  const running = { move: { x: 0, z: -1 }, sprint: true }
  run(tickSeconds, running)
  run(tickSeconds, { ...running, action: true })
  run(1, running)
  expect(nia.surrender).toBeDefined()
  run(0.2)
  expect(nia.surrender).toBeDefined()
  run(tickSeconds, running)
  expect(nia.surrender).toBeUndefined()
  expect(stages.at(-1)).toBe('nia to celeste: withdrawn')
})

test('striking or evading takes a surrender back even while movement is still held', () => {
  for (const input of [{ attack: true }, { evade: true }]) {
    const { nia, run } = beaten()
    const move = { x: 0, z: -1 }
    run(tickSeconds, { move })
    run(tickSeconds, { move, action: true })
    expect(nia.surrender).toBeDefined()
    run(tickSeconds, { move, ...input })
    expect(nia.surrender).toBeUndefined()
  }
})

test('a heal does nothing with her hands up, and the player is told why once a press', () => {
  const { nia, run, press, state } = beaten()
  press({ action: true })
  run(1, { heal: true })
  expect(nia.healProgress).toBeUndefined()
  expect(nia.surrender).toBeDefined()
  expect(state.notices.filter(({ text }) => /hands are up/.test(text))).toHaveLength(1)
})

test('accepting an item with full pockets says that it lies on the floor', () => {
  const { world, state, nia, celeste, said } = faceOff()
  nia.carrying.push('radio', 'radio')
  celeste.carrying.push('heal')
  surrender(world, celeste, nia, 'heal')
  acceptSurrender(world, nia, celeste)
  expect(state.pickups.map(({ item }) => item)).toEqual(['heal'])
  expect(said(/pockets are full.*heal.*floor/i)).toBe(true)
})

test('a strike already under way or pressed in the same moment does not refuse a surrender', () => {
  const { world, nia, celeste, run, stages } = faceOff()
  strike(world, nia, false)
  run(tickSeconds)
  surrender(world, celeste, nia, 'leave')
  run(0.3, { attack: true })
  run(1)
  expect(celeste.health).toBe(100)
  expect(celeste.surrender).toBeDefined()
  expect(stages).toEqual(['celeste to nia: offered'])
})

test('a surrender protects only whoever yields: a blow or a new strike at somebody beside them still lands', () => {
  for (const isEarly of [true, false]) {
    const { world, nia, celeste, aaron, run, stages } = faceOff()
    put(aaron, { x: 4.8, z: 8.2 }, Math.PI)
    if (isEarly) run(tickSeconds, { heavy: true })
    surrender(world, celeste, nia, 'leave')
    if (!isEarly) run(tickSeconds, { heavy: true })
    run(1)
    expect(nia.stamina).toBeLessThan(100)
    expect(aaron.health).toBe(100 - combatRules.heavy.damage)
    expect(celeste.health).toBe(100)
    expect(stages).toEqual(['celeste to nia: offered'])
  }
})

test('with nobody else near, a strike pressed as somebody yields costs nothing', () => {
  const { world, nia, celeste, run } = faceOff()
  surrender(world, celeste, nia, 'leave')
  run(tickSeconds, { heavy: true })
  run(1)
  expect(nia.stamina).toBe(100)
  expect(celeste.surrender).toBeDefined()
})

test('a quick tap while Nia still reels from the blow surrenders as soon as she can', () => {
  const { world, state, nia, celeste, run } = faceOff()
  nia.health = 40
  strike(world, celeste, true)
  while (!nia.lastHit) run(tickSeconds)
  run(timeToRead)
  expect(isBusy(world, nia)).toBe(true)
  expect(state.prompt).toMatchObject({ action: 'surrender' })
  run(tickSeconds, { action: true })
  expect(nia.surrender).toBeUndefined()
  run(combatRules.heavy.staggers)
  expect(nia.surrender).toMatchObject({ to: 'celeste' })
})

test('a fresh attack takes back a tap that has not surrendered yet', () => {
  const { world, nia, celeste, run } = faceOff()
  nia.health = 40
  strike(world, celeste, true)
  while (!nia.lastHit) run(tickSeconds)
  run(timeToRead)
  run(tickSeconds, { action: true })
  run(tickSeconds, { evade: true })
  run(1)
  expect(nia.surrender).toBeUndefined()
})

test('the game never offers a surrender to somebody Nia made peace with, until they strike again', () => {
  const { world, state, nia, celeste, run } = beaten()
  surrender(world, celeste, nia, 'leave')
  acceptSurrender(world, nia, celeste)
  run(tickSeconds)
  expect(state.prompt?.action).not.toBe('surrender')
  run(0.5)
  strike(world, celeste, false)
  run(1)
  expect(state.prompt).toMatchObject({ action: 'surrender' })
})

/** Celeste has hit a hurt Nia, who carries both items and taps to yield her heal while she still reels. */
function tapped() {
  const stage = faceOff()
  const { world, state, nia, celeste, run } = stage
  Object.assign(nia, { health: 45, carrying: ['heal', 'radio'], inHand: 'heal' })
  strike(world, celeste, true)
  while (!nia.lastHit) run(tickSeconds)
  run(timeToRead)
  expect(state.prompt?.text).toBe('Surrender your heal to Celeste')
  run(tickSeconds, { action: true })
  expect(nia.surrender).toBeUndefined()
  return stage
}

test('a tap to yield never goes to somebody else or gives another item', () => {
  const hitByAnother = tapped()
  put(hitByAnother.aaron, { x: 5, z: 7 }, -Math.PI / 2)
  hitByAnother.nia.lastHit = { by: 'aaron', at: hitByAnother.state.now, heavy: false }
  hitByAnother.run(1)
  expect(hitByAnother.nia.surrender).toBeUndefined()
  const changedHands = tapped()
  changedHands.nia.inHand = 'radio'
  changedHands.run(1)
  expect(changedHands.nia.surrender).toBeUndefined()
  const untouched = tapped()
  untouched.run(1)
  expect(untouched.nia.surrender).toMatchObject({ to: 'celeste', offers: 'heal' })
})

/** Celeste hits a badly hurt Nia beside a door. The door has the button until then, and again once she can act. */
function hitBesideDoor() {
  const { state, step, events } = createSimulation(7, 'normal')
  const world: World = { state, random: () => 0.5, events }
  const { nia, celeste, aaron, marisol } = state.interns
  const door = doors.find(({ a, b }) => a.x === b.x)!
  const { x, z } = doorCentre(door)
  Object.assign(state, { pickups: [], shelves: [], shutDoors: [door.id] })
  aaron.outcome = marisol.outcome = 'incapacitated'
  put(nia, { x: x - 0.8, z }, Math.PI / 2)
  put(celeste, { x: x - 2, z }, Math.PI / 2)
  nia.health = 45
  step(idleInput)
  expect(state.prompt?.action).toBe('door')
  strike(world, celeste, true)
  while (!nia.lastHit) step(idleInput)
  while (state.prompt?.action !== 'surrender') step(idleInput)
  const wait = (seconds: number, isDone = () => false) => {
    for (let time = 0; time < seconds && !isDone(); time += tickSeconds) step(idleInput)
  }
  return { nia, celeste, state, door, wait, press: () => step({ ...idleInput, action: true }) }
}

test('a press just after the button did something else was meant for that', () => {
  const { nia, wait, press } = hitBesideDoor()
  press()
  wait(1)
  expect(nia.surrender).toBeUndefined()
})

test('a surrender pressed beside a door still counts when Nia can act again', () => {
  const { nia, wait, press, state, door } = hitBesideDoor()
  wait(readFor)
  expect(state.prompt?.action).toBe('surrender')
  press()
  wait(1, () => nia.surrender !== undefined)
  expect(nia.surrender).toMatchObject({ to: 'celeste' })
  expect(state.shutDoors).toContain(door.id)
})

test('in the open a press counts as soon as the words are there', () => {
  const { nia, press } = beaten()
  press({ action: true })
  expect(nia.surrender).toBeDefined()
})

test('peace between two rivals does not stop Nia yielding to one of them', () => {
  const { world, state, nia, celeste, aaron, run } = faceOff()
  nia.health = 30
  nia.lastHit = { by: 'celeste', at: state.now, heavy: false }
  put(aaron, { x: 5, z: 8 }, -Math.PI / 2)
  run(tickSeconds)
  expect(surrender(world, aaron, celeste, 'leave')).toBe(true)
  acceptSurrender(world, celeste, aaron)
  run(tickSeconds)
  expect(state.prompt).toMatchObject({ action: 'surrender', text: 'Surrender to Celeste' })
})

test('a press just after the person or the item changes does nothing', () => {
  for (const wait of [tickSeconds, timeToRead]) {
    const { nia, aaron, state, run } = beaten()
    put(aaron, { x: 5, z: 7 }, -Math.PI / 2)
    nia.lastHit = { by: 'aaron', at: state.now, heavy: false }
    run(wait)
    expect(state.prompt?.text).toContain('to Aaron')
    run(tickSeconds, { action: true })
    expect(nia.surrender?.to).toBe(wait === timeToRead ? 'aaron' : undefined)
  }
  for (const wait of [tickSeconds, timeToRead]) {
    const { nia, state, run } = beaten()
    nia.carrying.push('radio')
    nia.inHand = 'radio'
    run(wait)
    expect(state.prompt?.text).toContain('your radio')
    run(tickSeconds, { action: true })
    expect(nia.surrender?.offers).toBe(wait === timeToRead ? 'radio' : undefined)
  }
})

test('for a moment, hands up holds back everybody nearby and not only the person they yield to', () => {
  const { grace } = combatRules.surrender
  for (const [wait, isHurt] of [[0, false], [grace - 0.5, false], [grace + 0.1, true]] as const) {
    const { world, nia, celeste, aaron, run } = faceOff()
    put(aaron, { x: 5.2, z: 7 }, -Math.PI / 2)
    surrender(world, nia, celeste, 'leave')
    run(wait)
    strike(world, aaron, false, { at: nia })
    run(0.6)
    expect(nia.health < 100).toBe(isHurt)
  }
})

test('a blow that is already on its way also stops at raised hands, whoever strikes', () => {
  const { world, nia, celeste, aaron, run } = faceOff()
  put(aaron, { x: 5.2, z: 8.2 }, -Math.PI / 2)
  put(nia, { x: 4, z: 7 }, 0)
  run(tickSeconds, { attack: true })
  surrender(world, celeste, aaron, 'leave')
  run(1)
  expect(celeste.health).toBe(100)
  expect(celeste.surrender).toBeDefined()
  expect(nia.lastMiss?.why).toBe('hands up')
})

test('somebody who was let go keeps that moment to leave, until they strike', () => {
  for (const strikesBack of [false, true]) {
    const { world, nia, celeste, aaron, run } = faceOff()
    put(aaron, { x: 5.2, z: 7 }, -Math.PI / 2)
    surrender(world, nia, celeste, 'leave')
    run(1)
    acceptSurrender(world, celeste, nia)
    if (strikesBack) strike(world, nia, false)
    run(tickSeconds)
    strike(world, aaron, false, { at: nia })
    run(1)
    expect(nia.health < 100).toBe(strikesBack)
  }
})

test('somebody who was let go loses that moment when they go for somebody who is down', () => {
  const { world, nia, celeste, aaron, run } = faceOff()
  put(aaron, { x: 5.2, z: 7 }, -Math.PI / 2)
  surrender(world, nia, celeste, 'leave')
  run(1)
  acceptSurrender(world, celeste, nia)
  Object.assign(celeste, { health: 0, knockedOutUntil: world.state.now + 20 })
  expect(beginFinisher(world, nia, celeste, 'incapacitate')).toBe(true)
  strike(world, aaron, false, { at: nia })
  run(1)
  expect(nia.health).toBeLessThan(100)
})

import { expect, test } from 'bun:test'
import { issueWarning } from '../lockout/lockout.ts'
import type { RoomId } from '../office/office.ts'
import { advance, isRoundOver, settle, startRound, type Round } from './round.ts'

const ground: RoomId[] = ['G1', 'G2', 'G3', 'G4']
const outcomes = (round: Round) => Object.fromEntries(round.contenders.map(({ id, outcome }) => [id, outcome]))

/** G2 is announced while everyone is in G3. */
function warned() {
  const round = startRound({ nia: 'G3', rival: 'G3', third: 'G3' }, ground)
  round.warning = issueWarning(round.open, ['G3', 'G3', 'G3'], 3, 0, 30)
  expect(round.warning.closing).toEqual(['G2'])
  return round
}

test('the last two are released together', () => {
  const round = startRound({ nia: 'G1', rival: 'G2', third: 'G3' })
  settle(round, 'third', 'incapacitated')
  expect(outcomes(round)).toEqual({ nia: 'released', rival: 'released', third: 'incapacitated' })
  expect(isRoundOver(round)).toBe(true)
})

test('one hidden exit leaves one place for the last intern inside', () => {
  const round = startRound({ nia: 'G1', rival: 'G2', third: 'G3' })
  settle(round, 'rival', 'escaped')
  expect(round.slots).toBe(1)
  expect(outcomes(round).nia).toBeUndefined()
  settle(round, 'third', 'dead')
  expect(outcomes(round)).toEqual({ nia: 'released', rival: 'escaped', third: 'dead' })
})

test('two hidden exits end the round and an ending counts once', () => {
  const round = startRound({ nia: 'G1', a: 'G2', b: 'G3', c: 'G4' })
  settle(round, 'a', 'escaped')
  expect(settle(round, 'a', 'escaped')).toBe(false)
  settle(round, 'b', 'escaped')
  expect(isRoundOver(round)).toBe(true)
  expect(settle(round, 'nia', 'escaped')).toBe(false)
})

test('gas only reaches the announced room, after the cutoff', () => {
  const round = warned()
  round.contenders[0]!.room = 'G2'
  advance(round, 29)
  expect(round.contenders[0]!.health).toBe(100)
  advance(round, 2)
  expect(round.contenders.map(each => each.health)).toEqual([80, 100, 100])
  advance(round, 4)
  expect(outcomes(round)).toEqual({ nia: 'dead', rival: 'released', third: 'released' })
})

test.each([[29, undefined], [30, 'dead'], [31, 'dead']] as const)('waking at %p with gas at 30', (wakesAt, outcome) => {
  const round = warned()
  Object.assign(round.contenders[0]!, { room: 'G2', wakesAt })
  advance(round, 30)
  expect(outcomes(round).nia).toBe(outcome)
})

function healthAfterCutoff(step: number) {
  const round = warned()
  round.contenders[0]!.room = 'G2'
  for (let time = 0; time < 32; time += step) advance(round, step)
  return round.contenders.map(each => each.health)
}

test('the result does not depend on the step length across a cutoff', () => {
  expect(healthAfterCutoff(0.5)).toEqual(healthAfterCutoff(4))
})

test('two who die at the same moment both die, and only then is anyone released', () => {
  for (const wakesAt of [undefined, 60]) {
    const round = warned()
    for (const contender of round.contenders.slice(0, 2)) Object.assign(contender, { room: 'G2', wakesAt })
    for (let time = 0; time < 40; time++) advance(round, 1)
    expect(outcomes(round)).toEqual({ nia: 'dead', rival: 'dead', third: 'released' })
  }
})

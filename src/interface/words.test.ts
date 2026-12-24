import { expect, test } from 'bun:test'
import type { InternId } from '../simulation/types.ts'
import { lastFightOf } from './last-fight.ts'
import { lossWords } from './words.ts'

test('each way to lose names its own cause', () => {
  const causes = ['gas', 'fight', 'no places left'].map(cause => lossWords({ cause }).cause)
  expect(new Set(causes).size).toBe(3)
  expect(causes[0]).toMatch(/gas/)
})

test('gas in the last open room does not send the player to a room that stays open', () => {
  const { cause, advice } = lossWords({ cause: 'gas', wasInLastRoom: true })
  expect(cause).toContain('last open room')
  expect(advice).not.toContain('stays open')
})

test('a defeat names who did it and how', () => {
  const kill = lossWords({ cause: 'fight', endedBy: { by: 'aaron', kind: 'kill' } }).cause
  const down = lossWords({ cause: 'fight', endedBy: { by: 'aaron', kind: 'incapacitate' } }).cause
  expect(kill).toContain('Aaron Park')
  expect(down).toContain('Aaron Park')
  expect(kill).not.toBe(down)
  expect(lossWords({ cause: 'no places left', placesWentTo: ['celeste', 'marisol'] }).cause).toContain('Celeste Desai and Marisol Vega')
})

const blow = (by: InternId, at: number, stamina = 90) => ({ by, at, stamina })

test('the advice after a lost fight fits what happened in it', () => {
  const adviceFor = (...blows: ReturnType<typeof blow>[]) =>
    lossWords({ cause: 'fight', endedBy: { by: 'aaron', kind: 'kill' }, fight: lastFightOf(blows) }).advice
  expect(adviceFor(blow('celeste', 30), blow('aaron', 34))).toContain('Celeste and Aaron were on you together')
  // An old fight with somebody else has nothing to do with this one.
  expect(adviceFor(blow('celeste', 30), blow('aaron', 90))).not.toContain('Celeste')
  expect(adviceFor(blow('aaron', 34, 5))).toContain('too tired to evade')
  expect(adviceFor(blow('aaron', 34))).not.toMatch(/tired|stamina/)
})

test('somebody who was shot is not told that they were knocked out', () => {
  const { cause, advice } = lossWords({ cause: 'fight', endedBy: { by: 'nolan', kind: 'shot' } })
  expect(cause).toBe('Nolan Yazzie shot you.')
  expect(advice).toContain('wall')
})

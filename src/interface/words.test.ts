import { expect, test } from 'bun:test'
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

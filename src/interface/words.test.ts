import { expect, test } from 'bun:test'
import { lossWords } from './words.ts'

test('each way to lose names its own cause', () => {
  const causes = ['gas', 'fight', 'no places left'].map(cause => lossWords(cause).cause)
  expect(new Set(causes).size).toBe(3)
  expect(causes[0]).toMatch(/gas/)
})

import { expect, test } from 'bun:test'
import { readSettings } from './settings.ts'

test('saved settings come back, and anything else gives the defaults', () => {
  const saved = { volume: 0.2, captions: false, sensitivity: 2, lessMotion: true, gaitButtons: 'tap' }
  expect(readSettings(JSON.stringify(saved))).toEqual(saved as ReturnType<typeof readSettings>)
  for (const broken of ['', '{', 'null', '{"volume":9}', JSON.stringify({ ...saved, volume: 'loud' })])
    expect(readSettings(broken)).toMatchObject({ volume: 0.7, captions: true })
})

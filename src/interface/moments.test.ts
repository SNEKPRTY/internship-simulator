import { expect, test } from 'bun:test'
import { createSimulation } from '../simulation/simulation.ts'
import { handoffScene, missingFile, saturdayScene } from '../story/missing-file.ts'
import { addCaption, hasLostGrip, mostUseful, soundSceneOf, type Caption } from './moments.ts'

const line = (id: number, kind: Caption['kind']): Caption => ({ id, kind, text: `line ${id}`, until: 9 })

test('hidden sounds never push out a status line', () => {
  const lines = [line(1, 'status'), line(2, 'sound'), line(3, 'sound'), line(4, 'sound')]
  const after = (hasCaptions: boolean) => lines.reduce<Caption[]>((all, each) => addCaption(all, each, hasCaptions), []).map(({ id }) => id)
  expect(after(false)).toEqual([1])
  expect(after(true)).toEqual([2, 3, 4])
})

test('every remembered scene has the sound of a memory, and a live one keeps the round', () => {
  for (const scene of [missingFile, handoffScene, saturdayScene]) expect(soundSceneOf('memory', scene)).toBe('memory')
  expect(soundSceneOf('memory', 'something in the lobby')).toBe('playing')
  expect(soundSceneOf('ending')).toBe('ending')
})

test('a sound gives way first when there is little room for words', () => {
  const said = { id: 1, kind: 'pa' as const, text: 'Now closing', until: 9 }
  const sound = { id: 2, kind: 'sound' as const, text: 'A door shuts', until: 9 }
  const newer = { ...said, id: 3, text: 'Closed' }
  expect(mostUseful([said, sound], 1)).toEqual([said])
  expect(mostUseful([said, sound, newer], 2)).toEqual([said, newer])
  expect(mostUseful([sound], 1)).toEqual([sound])
})

test('only a blow that undoes the work on an exit says so', () => {
  const { nia } = createSimulation(7, 'normal').state.interns
  const hit = { by: 'aaron' as const, at: 10, heavy: false }
  expect(hasLostGrip(0.5, { ...nia, lastHit: hit }, 10)).toBe(true)
  expect(hasLostGrip(0.5, { ...nia, exitProgress: 0.01, lastHit: hit }, 10)).toBe(true)
  // Letting go by choice, and a blow without any work.
  expect(hasLostGrip(0.5, { ...nia, lastHit: hit }, 14)).toBe(false)
  expect(hasLostGrip(undefined, { ...nia, lastHit: hit }, 10)).toBe(false)
})

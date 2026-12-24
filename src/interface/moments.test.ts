import { expect, test } from 'bun:test'
import { handoffScene, missingFile, saturdayScene } from '../story/missing-file.ts'
import { addCaption, soundSceneOf, type Caption } from './moments.ts'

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

import { expect, test } from 'bun:test'
import { handoffScene, missingFile, saturdayScene } from '../story/missing-file.ts'
import { addCaption, mostUseful, soundSceneOf, splitSpeaker, type Caption } from './moments.ts'
import { internNames } from './words.ts'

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

test('a line by anybody in the cast shows who says it', () => {
  for (const name of Object.values(internNames)) {
    const speaker = name.split(' ')[0]!
    expect(splitSpeaker(`${speaker}: I'll check that myself.`)).toEqual({ speaker, line: "I'll check that myself." })
    expect(splitSpeaker(`${name}: Wait.`)).toEqual({ speaker, line: 'Wait.' })
  }
  expect(splitSpeaker('PA: Now closing: Lobby.')).toEqual({ speaker: 'PA', line: 'Now closing: Lobby.' })
  expect(splitSpeaker('Note: nobody speaks.')).toEqual({ line: 'Note: nobody speaks.' })
})

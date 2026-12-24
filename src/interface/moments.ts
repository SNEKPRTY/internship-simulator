import type { Notice } from '../simulation/types.ts'
import { handoffScene, missingFile, saturdayScene } from '../story/missing-file.ts'
import type { Phase } from './session.svelte.ts'
import { internNames } from './words.ts'

export type Caption = { id: number; kind: Notice['kind']; speaker?: string; text: string; until: number }

const firstNames = Object.values(internNames).map(name => name.split(' ')[0])
const speakers = new RegExp(`^(PA|HR|${firstNames.join('|')})(?: \\w+)?: (.*)$`, 's')

/** Who says a line, when the line starts with a name. */
export function splitSpeaker(text: string): { speaker?: string; line: string } {
  const [, speaker, line] = speakers.exec(text) ?? []
  return { speaker, line: line ?? text }
}

/** Status and story lines show even when captions of sounds and voices are off. */
export const isShown = ({ kind }: Pick<Caption, 'kind'>, hasCaptions: boolean) => hasCaptions || kind === 'status' || kind === 'story'

/** The newest lines. A line that will not show never pushes out one that does. */
export const addCaption = (before: readonly Caption[], caption: Caption, hasCaptions: boolean): Caption[] =>
  [...before.filter(({ text }) => text !== caption.text), caption].filter(each => isShown(each, hasCaptions)).slice(-3)

/** The lines there is room for. Sounds give way first, because a direction cue shows them too. */
export function mostUseful(captions: readonly Caption[], room: number): Caption[] {
  const kept = new Set(captions.toReversed().toSorted((a, b) => Number(a.kind === 'sound') - Number(b.kind === 'sound')).slice(0, room))
  return captions.filter(caption => kept.has(caption))
}

const memories = new Set<string | undefined>([missingFile, handoffScene, saturdayScene])

/** What the music follows. A scene in the live rooms keeps the sound of the round. */
export const soundSceneOf = (phase: Phase, scene?: string): Phase =>
  phase === 'memory' && !memories.has(scene) ? 'playing' : phase

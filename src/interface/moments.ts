import type { Intern, Notice } from '../simulation/types.ts'
import { handoffScene, missingFile, saturdayScene } from '../story/missing-file.ts'
import type { Phase } from './session.svelte.ts'

export type Caption = { id: number; kind: Notice['kind']; speaker?: string; text: string; until: number }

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

/** Whether a blow has just undone Nia's work on a hidden exit. */
export const hasLostGrip = (before: number | undefined, { exitProgress = 0, lastHit }: Intern, now: number) =>
  before !== undefined && exitProgress < before && lastHit !== undefined && now - lastHit.at < 0.1

const memories = new Set<string | undefined>([missingFile, handoffScene, saturdayScene])

/** What the music follows. A scene in the live rooms keeps the sound of the round. */
export const soundSceneOf = (phase: Phase, scene?: string): Phase =>
  phase === 'memory' && !memories.has(scene) ? 'playing' : phase

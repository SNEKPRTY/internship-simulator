import type { RoomId } from '../office/office.ts'
import { LOOPS, type LoopName } from './manifest.ts'

/** The screens the soundtrack tells apart. They match the session's phases. */
export type Scene = 'title' | 'opening' | 'playing' | 'paused' | 'memory' | 'ending' | 'result'

/** The little the soundtrack needs to know about the moment. */
export interface Moment {
  readonly scene: Scene
  readonly room: RoomId
  /** Somebody sees Nia, as the screen says. */
  readonly isHunted: boolean
  /** A warning is counting down, or Nia notices a rival who is searching. */
  readonly isUneasy: boolean
  /** How strongly gas can be heard, from 0 to 1. */
  readonly gas: number
}

const roomTones: Partial<Record<RoomId, LoopName>> = { G1: 'lobby', G2: 'meeting', G3: 'admin', G4: 'mail' }
const silent = Object.fromEntries(Object.keys(LOOPS).map(name => [name, 0])) as Record<LoopName, number>

/** How loud every loop should be. The run layers stack, so tension adds to the calm bed. */
export function loopLevels({ scene, room, isHunted, isUneasy, gas }: Moment): Record<LoopName, number> {
  if (scene === 'title') return { ...silent, lobby: 0.6, calm: 0.8 }
  if (scene === 'memory') return { ...silent, memory: 1, meeting: 1 }
  if (scene === 'ending') return { ...silent, hr: 1, meeting: 0.7 }
  if (scene === 'result') return { ...silent, lobby: 0.5 }
  if (scene === 'paused') return { ...silent, calm: 0.3 }
  const tone = roomTones[room]
  return {
    ...silent,
    calm: isHunted ? 0.5 : 1,
    tense: isUneasy || isHunted ? 1 : 0,
    danger: isHunted ? 1 : 0,
    gas,
    ...(tone && { [tone]: 1 }),
  }
}

/** Seconds a loop takes to change. Danger arrives fast and leaves slowly. */
export function fadeSeconds(name: LoopName, isRising: boolean): number {
  if (name === 'danger') return isRising ? 0.6 : 6
  if (name === 'gas') return isRising ? 0.4 : 1.5
  return isRising ? 1.5 : 3
}

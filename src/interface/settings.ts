import { persistentAtom } from '@nanostores/persistent'
import { z } from 'zod'

const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches

const settingsShape = z.object({
  volume: z.number().min(0).max(1),
  captions: z.boolean(),
  sensitivity: z.number().min(0.3).max(2.5),
  lessMotion: z.boolean(),
  gaitButtons: z.enum(['hold', 'tap']),
})
export type Settings = z.infer<typeof settingsShape>

/** Holding a gait button takes the thumb that looks around, so touch starts with taps. */
const defaults: Settings = {
  volume: 0.7,
  captions: true,
  sensitivity: 1,
  lessMotion: matches('(prefers-reduced-motion: reduce)'),
  gaitButtons: matches('(pointer: coarse)') ? 'tap' : 'hold',
}

/** Saved settings, or the defaults when storage holds something else. */
export function readSettings(saved: string): Settings {
  try {
    const result = settingsShape.safeParse(JSON.parse(saved))
    return result.success ? result.data : defaults
  } catch {
    return defaults
  }
}

export const settingsStore = persistentAtom<Settings>('internship-simulator.settings', defaults, {
  encode: JSON.stringify, decode: readSettings,
})

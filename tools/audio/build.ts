/**
 * Renders every placeholder sound from code and encodes it with ffmpeg.
 *   bun tools/audio/build.ts [output directory] [name filter]
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { normalize, wav, type Signal } from './dsp.ts'
import { effects, renderEffect } from './effects.ts'
import { loops } from './loops.ts'

const output = resolve(process.argv[2] ?? 'public/audio')
const only = process.argv[3] ?? ''
mkdirSync(output, { recursive: true })

function encode(name: string, channels: readonly Signal[], bitrate: string): void {
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-map_metadata',
      '-1',
      '-fflags',
      '+bitexact',
      '-flags:a',
      '+bitexact',
      '-c:a',
      'libmp3lame',
      '-b:a',
      bitrate,
      join(output, `${name}.mp3`),
    ],
    { input: wav(channels), stdio: ['pipe', 'inherit', 'inherit'] },
  )
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`ffmpeg could not encode ${name}`)
}

for (const name of Object.keys(effects)) {
  if (name.includes(only)) encode(name, normalize([renderEffect(name)], 0.89), '80k')
}

for (const [name, loop] of Object.entries(loops)) {
  if (!name.includes(only)) continue
  const once = normalize(loop.make(), 0.8)
  // A spare half second lets the game loop inside the file, clear of the encoder's padding.
  const padded = once.map(channel => {
    const out = new Float32Array(channel.length + 22_050)
    out.set(channel)
    out.set(channel.subarray(0, 22_050), channel.length)
    return out
  })
  encode(name, padded, '96k')
}

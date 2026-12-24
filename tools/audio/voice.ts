/**
 * Prepares the PA's recordings. See say.mjs for the whole sequence.
 *   bun tools/audio/voice.ts lines            prints the words to read, by file name
 *   bun tools/audio/voice.ts finish <folder>  puts raw recordings through a ceiling speaker, into public/audio
 */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { recordings } from '../../src/audio/announcements.ts'

/** A small speaker in a big concrete room: a narrow band, light grit, then two early echoes. */
const speaker = [
  'silenceremove=start_periods=1:start_threshold=-45dB',
  'highpass=f=320', 'highpass=f=320', 'lowpass=f=4600',
  'acompressor=threshold=-20dB:ratio=4:attack=5:release=80:makeup=3',
  'aecho=0.9:0.7:38|91|160:0.22|0.14|0.08',
  'loudnorm=I=-17:TP=-2:LRA=7',
  'aresample=44100',
].join(',')

const [command, folder] = process.argv.slice(2)
if (command === 'lines')
  // Voices stumble over the ampersand in room names.
  console.log(JSON.stringify(Object.fromEntries(Object.entries(recordings).map(([name, words]) => [name, words.replaceAll('&', 'and')])), null, 2))
else if (command === 'finish' && folder)
  for (const name of Object.keys(recordings)) {
    const { status } = spawnSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', join(folder, `${name}.wav`), '-af', speaker, '-ac', '1', '-map_metadata', '-1',
      '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '64k', `public/audio/voice-${name}.mp3`,
    ], { stdio: 'inherit' })
    if (status !== 0) throw new Error(`ffmpeg could not finish ${name}`)
  }
else throw new Error('Usage: bun tools/audio/voice.ts lines | finish <folder>')

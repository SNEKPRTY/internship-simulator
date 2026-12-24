/**
 * Records the PA's lines with Piper and its `ljspeech` voice. The voice learned only from LibriVox recordings in the
 * public domain, and is in the public domain itself. Neither is part of the game, so keep both outside the repository:
 *   python3 -m venv piper && piper/bin/pip install piper-tts==1.9.2
 *   Download en_US-ljspeech-high.onnx and .onnx.json from huggingface.co/rhasspy/piper-voices (en/en_US/ljspeech/high)
 *   bun tools/audio/voice.ts say <piper program> <model.onnx> <new folder> [part of a name]
 *   bun tools/audio/voice.ts finish <folder>   puts what is in the folder through a ceiling speaker, into public/audio
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { recordings } from '../../src/audio/announcements.ts'

/** A small speaker in a big concrete room: a narrow band, light grit, then two early echoes. */
const speaker = [
  'highpass=f=320', 'highpass=f=320', 'lowpass=f=4600',
  'acompressor=threshold=-20dB:ratio=4:attack=5:release=80:makeup=3',
  'aecho=0.9:0.7:38|91|160:0.22|0.14|0.08',
  'loudnorm=I=-17:TP=-2:LRA=7',
  'aresample=44100',
].join(',')
// The first moment of a P or a B is faint, so a little is kept from before the voice.
const trimStart = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.04'
const trimBothEnds = [trimStart, 'areverse', trimStart, 'areverse', 'aresample=44100'].join(',')

function runTool(program: string, options: readonly string[], input: string | Buffer = '') {
  const { status, error, stdout } = spawnSync(program, options, { input, stdio: ['pipe', 'pipe', 'inherit'], maxBuffer: 2 ** 30 })
  if (error) throw error
  if (status !== 0) throw new Error(`${program} failed`)
  return stdout
}

const ffmpeg = (options: readonly string[], input?: Buffer) => runTool('ffmpeg', ['-y', '-loglevel', 'error', ...options], input)
const plain = ['-f', 's16le', '-ar', '44100', '-ac', '1']
const bytesIn = (seconds: number) => Math.round(seconds * 44_100) * 2

const encode = (name: string, input: readonly string[], sound?: Buffer) =>
  ffmpeg([
    ...input, '-ac', '1', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '64k',
    `public/audio/voice-${name}.mp3`,
  ], sound)

/** The pause at the end of a part, which holds its echo. */
const tail = 0.14

/** Parts go through the speaker as one long tape, so that they match in loudness wherever the PA joins them. */
function finishParts(folder: string, names: readonly string[]) {
  const blank = Buffer.alloc(bytesIn(0.5))
  const clips = names.map(name => ffmpeg(['-i', join(folder, `${name}.wav`), '-af', trimBothEnds, ...plain, '-']))
  const tape = ffmpeg([...plain, '-i', '-', '-af', speaker, ...plain, '-'], Buffer.concat(clips.flatMap(clip => [clip, blank])))
  let at = 0
  for (const [index, name] of names.entries()) {
    const { length } = clips[index]!
    encode(name, [...plain, '-i', '-', '-af', `afade=t=out:st=${length / bytesIn(1) + tail - 0.04}:d=0.04`],
      tape.subarray(at, at + length + bytesIn(tail)))
    at += length + blank.length
  }
}

/** The voice stumbles over the ampersand and slurs `Boardroom` as one word. A comma keeps the voice up, because more of the line follows. */
const toRead = (name: string, words: string) => words.replaceAll('&', 'and').replace('Boardroom', 'Board room') + (/^part-(room|and)-/.test(name) ? ',' : '')

const isPart = (name: string) => name.startsWith('part-')

const [command, ...places] = process.argv.slice(2)
if (command === 'say' && places.length >= 3) {
  const [piper, model, folder, only = ''] = places as [string, string, string, string?]
  mkdirSync(folder, { recursive: true })
  for (const [name, words] of Object.entries(recordings))
    if (name.includes(only))
      runTool(piper, ['-m', model, '-f', join(folder, `${name}.wav`), '--sentence-silence', '0.35'], toRead(name, words))
} else if (command === 'finish' && places.length === 1) {
  const folder = places[0]!
  const names = Object.keys(recordings).filter(name => existsSync(join(folder, `${name}.wav`)))
  for (const name of names) if (!isPart(name)) encode(name, ['-i', join(folder, `${name}.wav`), '-af', `${trimStart},${speaker}`])
  if (names.some(isPart)) finishParts(folder, names.filter(isPart))
} else throw new Error('Usage: bun tools/audio/voice.ts say <piper> <model.onnx> <folder> [part of a name] | finish <folder>')

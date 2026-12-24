/**
 * Records the PA's lines with Piper and its `ljspeech` voice. The voice learned only from LibriVox recordings in the
 * public domain, and is in the public domain itself. Neither is part of the game, so keep both outside the repository:
 *   python3 -m venv piper && piper/bin/pip install piper-tts==1.9.2
 *   Download en_US-ljspeech-high.onnx and .onnx.json from huggingface.co/rhasspy/piper-voices (en/en_US/ljspeech/high)
 *   bun tools/audio/voice.ts say <piper program> <model.onnx> <new folder>
 *   bun tools/audio/voice.ts finish <folder>   puts raw recordings through a ceiling speaker, into public/audio
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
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

function runTool(program: string, options: readonly string[], input = '') {
  const { status, error } = spawnSync(program, options, { input, stdio: ['pipe', 'inherit', 'inherit'] })
  if (error) throw error
  if (status !== 0) throw new Error(`${program} failed`)
}

const [command, ...places] = process.argv.slice(2)
if (command === 'say' && places.length === 3) {
  const [piper, model, folder] = places as [string, string, string]
  mkdirSync(folder, { recursive: true })
  // Voices stumble over the ampersand in room names.
  for (const [name, words] of Object.entries(recordings))
    runTool(piper, ['-m', model, '-f', join(folder, `${name}.wav`), '--sentence-silence', '0.35'], words.replaceAll('&', 'and'))
} else if (command === 'finish' && places.length === 1)
  for (const name of Object.keys(recordings))
    runTool('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', join(places[0]!, `${name}.wav`), '-af', speaker, '-ac', '1', '-map_metadata', '-1',
      '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '64k', `public/audio/voice-${name}.mp3`,
    ])
else throw new Error('Usage: bun tools/audio/voice.ts say <piper> <model.onnx> <folder> | finish <folder>')

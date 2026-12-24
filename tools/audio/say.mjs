// Reads the PA's lines with Kokoro, an open voice model that runs on this computer. The model, its voices and
// kokoro-js are under the Apache 2.0 licence. It is not a dependency of the game, so install it in an empty folder:
//
//   npm install kokoro-js@1.2.1
//   bun <repository>/tools/audio/voice.ts lines > lines.json
//   node <repository>/tools/audio/say.mjs lines.json raw
//   bun <repository>/tools/audio/voice.ts finish raw
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [lines, folder] = process.argv.slice(2)
if (!lines || !folder) throw new Error('Usage: node say.mjs <lines.json> <new folder>')
const found = createRequire(join(process.cwd(), 'package.json')).resolve('kokoro-js')
const { KokoroTTS } = await import(pathToFileURL(found).href)

const voice = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' })
mkdirSync(folder, { recursive: true })
/* oxlint-disable no-await-in-loop -- one voice model reads one line at a time */
for (const [name, words] of Object.entries(JSON.parse(readFileSync(lines, 'utf8')))) {
  const audio = await voice.generate(words, { voice: 'af_heart', speed: 0.96 })
  await audio.save(resolve(folder, `${name}.wav`))
}

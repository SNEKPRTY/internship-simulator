// Puts a finished build into one HTML file that opens with a double click, offline and without a server.
//
//   bun tools/package.ts <build folder> <new file.html> [extra folder=address ...]
//
// An extra folder is served at that address, for files that must stay out of this repository.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'

const types: Record<string, string> = {
  '.json': 'application/json', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
}

const encode = (path: string) => readFileSync(path).toString('base64')
const typeOf = (path: string) => types[extname(path)] ?? 'application/octet-stream'

function filesIn(folder: string, below = ''): string[] {
  return readdirSync(join(folder, below)).flatMap(name => {
    const path = join(below, name)
    return statSync(join(folder, path)).isDirectory() ? filesIn(folder, path) : [path]
  })
}

/** Runs before the game. Reads the embedded files first and leaves every other address alone. */
function serveEmbedded() {
  const realFetch = window.fetch.bind(window)
  const folder = new URL('.', location.href).href
  const serve = async (input: RequestInfo | URL, init?: RequestInit) => {
    const address = new URL(input instanceof Request ? input.url : input, location.href).href
    const name = address.startsWith(folder) ? address.slice(folder.length) : address
    const file = document.getElementById(`file:${name}`)
    if (!file) return location.protocol === 'file:' ? new Response(null, { status: 404 }) : realFetch(input, init)
    const text = atob(file.textContent ?? '')
    const bytes = new Uint8Array(text.length)
    for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index)
    return new Response(bytes, { headers: { 'content-type': file.dataset.type ?? '' } })
  }
  window.fetch = Object.assign(serve, { preconnect: realFetch.preconnect })
}

export function packageBuild(build: string, extras: Readonly<Record<string, string>> = {}): string {
  let page = readFileSync(join(build, 'index.html'), 'utf8')

  const embedded = [
    ...filesIn(build).filter(path => path !== 'index.html' && !path.startsWith('assets/')).map(path => [path, join(build, path)]),
    ...Object.entries(extras).flatMap(([address, folder]) => filesIn(folder).map(path => [`${address}/${path}`, join(folder, path)])),
  ].map(([address = '', path = '']) =>
    `<script type="text/plain" id="file:${address}" data-type="${typeOf(path)}">${encode(path)}</script>`)

  let game = ''
  page = page
    .replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, path: string) => {
      game = readFileSync(join(build, path), 'utf8').replaceAll('</script', String.raw`<\/script`)
      return ''
    })
    .replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, path: string) => {
      const css = readFileSync(join(build, path), 'utf8').replaceAll(/url\((?:\.\/)?([^)"':]+\.woff2)\)/g, (_match, font: string) =>
        `url(data:font/woff2;base64,${encode(join(build, 'assets', font))})`)
      return `<style>${css}</style>`
    })
  if (!game) throw new Error('The build has no game script.')
  // A function keeps the $ signs in the game from being read as replacement patterns.
  return page.replace('</body>', () =>
    `${embedded.join('\n')}\n<script>(${serveEmbedded.toString()})()</script>\n<script type="module">${game}</script>\n</body>`)
}

if (import.meta.main) {
  const [build, output, ...extras] = process.argv.slice(2)
  if (!build || !output) throw new Error('Usage: bun tools/package.ts <build folder> <new file.html> [folder=address ...]')
  const folders = Object.fromEntries(extras.map(extra => {
    const [folder = '', address = ''] = extra.split('=')
    return [address, folder]
  }))
  writeFileSync(output, packageBuild(build, folders))
}

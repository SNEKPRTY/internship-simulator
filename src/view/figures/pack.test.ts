import { expect, test } from 'bun:test'
import { decodeCloud, FLOATS_PER_SPLAT, openPack, type Resource } from './pack.ts'

const resource: Resource = { id: 'one', file: 'one.bin', count: 1, layout: 'skin4', jointCount: 2 }

function splat(joint = 1) {
  const bytes = new ArrayBuffer(57)
  new Float32Array(bytes, 0, 7).set([1, 2, 3, 0, 1, 0, 0.5])
  new Uint8Array(bytes, 28, 4).set([255, 128, 1, 255])
  new Uint16Array(bytes, 32, 4).set([joint, 0, 0, 0])
  new Float32Array(bytes, 40, 4).set([1, 0, 0, 0])
  return bytes
}
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
const served = (files: Record<string, () => Response>) => async (url: string) =>
  files[url.replace('characters/', '')]?.() ?? new Response('Not found', { status: 404 })
const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
const cast = { actors: [{ id: 'nia', resource: 'one', rig: { height: 1.7, joints: [{ name: 'root', parent: -1, position: [0, 0, 0] }] } }] }

test('a splat is unpacked in the order the shader reads', () => {
  const { data } = decodeCloud(splat(), resource)
  expect(data.length).toBe(FLOATS_PER_SPLAT)
  expect([...data]).toEqual([1, 2, 3, 0.5, 0, 1, 0, 255 * 65536 + 128 * 256 + 1, 1, 0, 0, 0, 1, 0, 0, 0])
})

test('damaged splats are refused', () => {
  expect(() => decodeCloud(new ArrayBuffer(56), resource)).toThrow('size')
  expect(() => decodeCloud(splat(2), resource)).toThrow('joint')
})

test('a build without the private pack has no pack, even when the host answers with a page', async () => {
  expect(await openPack('characters/', served({}))).toBeNull()
  expect(await openPack('characters/', served({ 'manifest.json': page, 'cast.json': page }))).toBeNull()
})

test('a character loads once and can be tried again after a failure', async () => {
  let requests = 0
  const pack = await openPack('characters/', served({
    'manifest.json': () => json({ resources: [resource] }), 'cast.json': () => json(cast),
    'one.bin': () => ++requests === 1 ? new Response('', { status: 500 }) : new Response(splat()),
  }))
  await expect(pack!.load('nia')).rejects.toThrow('500')
  expect((await pack!.load('nia')).count).toBe(1)
  await pack!.load('nia')
  expect(requests).toBe(2)
})

import { expect, test } from 'bun:test'
import { decodeCloud, FLOATS_PER_SPLAT, openPack, type Resource } from './pack.ts'

const resource: Resource = { id: 'one', file: 'one.bin', count: 1, layout: 'skin4', jointCount: 2 }
const jointOf = (name: string, parent: number) => ({ name, parent, position: [0, 0, 0] })

function splat(joint = 1) {
  const bytes = new ArrayBuffer(57)
  new Float32Array(bytes, 0, 7).set([1, 2, 3, 0, 1, 0, 0.5])
  new Uint8Array(bytes, 28, 4).set([255, 128, 1, 255])
  new Uint16Array(bytes, 32, 4).set([joint, 0, 0, 0])
  new Float32Array(bytes, 40, 4).set([1, 0, 0, 0])
  new Uint8Array(bytes, 56, 1).set([4])
  return bytes
}
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
const served = (files: Record<string, () => Response>) => async (url: string) =>
  files[url.replace('characters/', '')]?.() ?? new Response('Not found', { status: 404 })
const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
const cast = { actors: [{ id: 'nia', resource: 'one', rig: { height: 1.7, joints: [jointOf('root', -1), jointOf('pelvis', 0)] } }] }

test('a splat is unpacked in the order the shader reads', () => {
  const { data, regions } = decodeCloud(splat(), resource)
  expect([...regions]).toEqual([4])
  expect(data.length).toBe(FLOATS_PER_SPLAT)
  expect([...data]).toEqual([1, 2, 3, 0.5, 0, 1, 0, 255 * 65536 + 128 * 256 + 1, 1, 0, 0, 0, 1, 0, 0, 0])
})

test('damaged splats are refused', () => {
  expect(() => decodeCloud(new ArrayBuffer(56), resource)).toThrow('size')
  expect(() => decodeCloud(splat(2), resource)).toThrow('joint')
  const [lost, loose] = [splat(), splat()]
  new Float32Array(lost, 0, 1).set([Number.NaN])
  new Float32Array(loose, 40, 1).set([0])
  expect(() => decodeCloud(lost, resource)).toThrow('not a number')
  expect(() => decodeCloud(loose, resource)).toThrow('weights')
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

test('a character that does not fit its rig is refused', async () => {
  const pack = await openPack('characters/', served({
    'manifest.json': () => json({ resources: [{ ...resource, jointCount: 3 }] }), 'cast.json': () => json(cast),
    'one.bin': () => new Response(splat()),
  }))
  await expect(pack!.load('nia')).rejects.toThrow('rig')
})

test('the first splats of a cloud are spread over the whole body', () => {
  const count = 4000
  const bytes = new ArrayBuffer(count * 57)
  // One tall column, listed from the floor up.
  new Float32Array(bytes, 0, count * 3).set(Array.from({ length: count * 3 }, (_, i) => i % 3 === 1 ? (i - 1) / 3 / count : 0))
  new Float32Array(bytes, count * 40, count * 4).set(Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : 1))
  const { data } = decodeCloud(bytes, { ...resource, count })
  const heights = Array.from({ length: count }, (_, i) => data[i * FLOATS_PER_SPLAT + 1]!)
  const tenths = Array.from({ length: 10 }, (_, tenth) => heights.slice(0, count * 0.15).filter(y => Math.floor(y * 10) === tenth).length)
  expect(Math.min(...tenths)).toBeGreaterThan(30)
  expect(new Set(heights).size).toBe(count)
})

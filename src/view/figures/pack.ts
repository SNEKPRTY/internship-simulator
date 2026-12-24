import { z } from 'zod'

// Reads the skinned splat pack that holds the finished interns.
// The pack is private, so a build without it must still run on stand-ins.

const jointShape = z.object({ name: z.string(), parent: z.number().int().min(-1), position: z.tuple([z.number(), z.number(), z.number()]) })
const rigShape = z.object({ height: z.number().positive(), joints: z.array(jointShape).min(1) })
  .refine(({ joints }) => joints.every(({ parent }, i) => parent < i), 'Parents must come before their joints')
const resourceShape = z.object({
  id: z.string(), file: z.string().regex(/^[\w-]+\.bin$/), count: z.number().int().positive(),
  layout: z.literal('skin4'), jointCount: z.number().int().positive(),
})
const manifestShape = z.object({ resources: z.array(resourceShape) })
const castShape = z.object({ actors: z.array(z.object({ id: z.string(), resource: z.string(), rig: rigShape })) })

export type Rig = z.infer<typeof rigShape>
export type Resource = z.infer<typeof resourceShape>
export type CastActor = z.infer<typeof castShape>['actors'][number]
/** Four vec4 per splat: position and radius, normal and colour, joints, weights. */
export type SplatCloud = {
  count: number
  data: Float32Array
  /** What each splat belongs to, such as hair, cloth or an eye, as numbered by the tool that made the pack. */
  regions: Uint8Array
}
export type CharacterPack = {
  actors: Map<string, CastActor>
  load(id: string): Promise<SplatCloud>
}

export const FLOATS_PER_SPLAT = 16
const BYTES_PER_SPLAT = 57

/** The same order every time, so a figure never flickers between visits. */
function shuffled(count: number): Uint32Array {
  const order = Uint32Array.from({ length: count }, (_, i) => i)
  let seed = 1
  for (let i = count - 1; i > 0; i--) {
    seed = Math.imul(seed, 1_664_525) + 1_013_904_223 >>> 0
    const other = Math.floor(seed / 2 ** 32 * (i + 1))
    const kept = order[i]!
    order[i] = order[other]!
    order[other] = kept
  }
  return order
}

export function decodeCloud(bytes: ArrayBuffer, resource: Resource): SplatCloud {
  const { count, jointCount } = resource
  if (bytes.byteLength !== count * BYTES_PER_SPLAT) {
    throw new Error(`Character ${resource.id} has an unexpected size`)
  }
  const positions = new Float32Array(bytes, 0, count * 3)
  const normals = new Float32Array(bytes, count * 12, count * 3)
  const radii = new Float32Array(bytes, count * 24, count)
  const colors = new Uint8Array(bytes, count * 28, count * 4)
  const joints = new Uint16Array(bytes, count * 32, count * 4)
  const weights = new Float32Array(bytes, count * 40, count * 4)
  const tags = new Uint8Array(bytes, count * 56, count)
  const regions = new Uint8Array(count)
  const damaged = (what: string) => new Error(`Character ${resource.id} has ${what}`)
  for (const values of [positions, normals, radii, weights])
    if (!values.every(Number.isFinite)) throw damaged('a value that is not a number')
  const data = new Float32Array(count * FLOATS_PER_SPLAT)
  const order = shuffled(count)
  for (let i = 0; i < count; i++) {
    // Any first part of the shuffled splats covers the whole body, so a distant figure can draw fewer.
    const o = order[i]! * FLOATS_PER_SPLAT
    data.set(positions.subarray(i * 3, i * 3 + 3), o)
    regions[order[i]!] = tags[i]!
    data[o + 3] = radii[i]!
    data.set(normals.subarray(i * 3, i * 3 + 3), o + 4)
    // 24-bit integers are exact in a 32-bit float.
    data[o + 7] = colors[i * 4]! * 65536 + colors[i * 4 + 1]! * 256 + colors[i * 4 + 2]!
    let total = 0
    for (let k = 0; k < 4; k++) {
      const joint = joints[i * 4 + k]!
      if (joint >= jointCount) throw new Error(`Character ${resource.id} uses a missing joint`)
      data[o + 8 + k] = joint
      data[o + 12 + k] = weights[i * 4 + k]!
      total += weights[i * 4 + k]!
    }
    if (Math.abs(total - 1) > 0.01) throw damaged('weights that do not add up')
  }
  return { count, data, regions }
}

/** Resolves to null when no pack is served, which is the normal public build. */
export async function openPack(baseUrl: string, fetcher: (url: string) => Promise<Response> = url => fetch(url)): Promise<CharacterPack | null> {
  const json = async (file: string): Promise<unknown> => {
    const response = await fetcher(baseUrl + file)
    // A single-page host answers missing files with its HTML page.
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null
    return response.json()
  }
  // One after the other, so a build without the pack asks for only one missing file.
  const manifest = await json('manifest.json')
  const cast = manifest && await json('cast.json')
  if (!manifest || !cast) return null
  const resources = new Map(manifestShape.parse(manifest).resources.map(resource => [resource.id, resource]))
  const actors = new Map(castShape.parse(cast).actors.map(actor => [actor.id, actor]))
  const clouds = new Map<string, Promise<SplatCloud>>()
  async function read(id: string) {
    const actor = actors.get(id)
    const resource = resources.get(actor?.resource ?? '')
    if (!actor || !resource) throw new Error(`Unknown character ${id}`)
    if (resource.jointCount !== actor.rig.joints.length) throw new Error(`Character ${id} does not fit its rig`)
    const response = await fetcher(baseUrl + resource.file)
    if (!response.ok) throw new Error(`Character ${id} failed to load (${response.status})`)
    return decodeCloud(await response.arrayBuffer(), resource)
  }
  return {
    actors,
    load(id) {
      let cloud = clouds.get(id)
      if (!cloud) {
        cloud = read(id)
        clouds.set(id, cloud)
        cloud.catch(() => clouds.delete(id))
      }
      return cloud
    },
  }
}

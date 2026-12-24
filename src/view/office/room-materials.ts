import * as THREE from 'three/webgpu'
import {
  abs, attribute, cameraPosition, clamp, dot, float, max, mix, normalize, positionWorld, pow, reflect, select, texture,
  uniform, vec2, vec3,
} from 'three/tsl'
import type { RoomId } from '../../office/office.ts'
import type { GameState } from '../../simulation/types.ts'
import type { Lamp, RoomsHeader } from './rooms-file.ts'
import { makePatches, makeSurfaceTexture, type SurfaceKind } from './textures.ts'

const floorSize = { x: 26, z: 24 }
const mirrorPixels = 8
/** How strongly each surface returns the ceiling lights at a shallow angle. */
const shine: Partial<Record<string, number>> = { tile: 0.5, screed: 0.32, steel: 0.3, brushed: 0.55, wood: 0.12, paint: 0.1 }

/** A soft picture of every lamp seen from below. Shiny floors look themselves up in it. */
function makeLampPicture(lamps: readonly Lamp[]) {
  const [width, height] = [floorSize.x * mirrorPixels, floorSize.z * mirrorPixels]
  const data = new Uint8Array(width * height * 4)
  const softness = 0.32
  const spill = (metres: number) => Math.exp(-((Math.max(0, metres) / softness) ** 2))
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const [x, z] = [(column + 0.5) / mirrorPixels, (row + 0.5) / mirrorPixels]
      const tone = [0, 0, 0]
      for (const lamp of lamps) {
        const away = Math.hypot(
          Math.max(0, Math.abs(x - lamp.x) - lamp.width / 2), Math.max(0, Math.abs(z - lamp.z) - lamp.depth / 2))
        if (away > 1.2) continue
        const level = spill(away) * Math.min(1, lamp.power / 10)
        for (const channel of [0, 1, 2]) tone[channel]! += (lamp.colour >> (16 - channel * 8) & 255) * level
      }
      data.set([...tone.map(value => Math.min(255, value)), 255], (row * width + column) * 4)
    }
  const picture = new THREE.DataTexture(data, width, height)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.magFilter = THREE.LinearFilter
  picture.minFilter = THREE.LinearFilter
  picture.needsUpdate = true
  return picture
}

type Colour = THREE.Node<'vec3'>
const linear = (colour: Colour) => pow(colour, vec3(2.2))
/** Bright spots roll off gently instead of clipping to flat white. */
const settle = (colour: Colour) => colour.div(colour.mul(0.6).add(0.44))

/**
 * One material per surface texture. Light is already in the mesh, so these ignore the scene's lamps, which only
 * light the interns.
 */
export function makeRoomMaterials({ groups, lamps, brightest }: RoomsHeader) {
  const [patches, lampPicture] = [makePatches(), makeLampPicture(lamps)]
  const made: THREE.Texture[] = [patches, lampPicture]
  const tint = attribute<'vec4'>('tint', 'vec4')
  const normal = normalize(attribute<'vec4'>('normal', 'vec4').xyz)
  const stored = attribute<'vec4'>('light', 'vec4').xyz
  const light = stored.mul(stored).mul(brightest)
  // One number for each room, in reading order: how strongly its amber warning light is on.
  const alarm = uniform(new THREE.Vector4())
  const inside = positionWorld.add(normal.mul(0.05))
  // The corridor beyond the glass takes no part in any warning.
  const alarmHere = select(inside.z.lessThan(0), float(0), select(inside.z.lessThan(12), select(inside.x.lessThan(14), alarm.x, alarm.y),
    select(inside.x.lessThan(14), alarm.z, alarm.w)))
  const own = linear(tint.xyz)
  const view = normalize(positionWorld.sub(cameraPosition))

  const makeMaterial = (look: string) => {
    const material = new THREE.MeshBasicNodeMaterial()
    if (look === 'glow') {
      material.colorNode = own.mul(tint.w.mul(1.1))
      return material
    }
    if (look === 'glass') {
      const edge = float(1).sub(abs(dot(view, normal)))
      material.colorNode = settle(own.mul(light.mul(0.8).add(0.05)).add(pow(edge, 3).mul(0.12)))
      material.opacityNode = clamp(tint.w.add(pow(edge, 3).mul(0.2)), 0, 0.95)
      material.transparent = true
      material.depthWrite = false
      material.side = THREE.DoubleSide
      return material
    }
    const { colour: picture, metres } = makeSurfaceTexture(look as SurfaceKind)
    made.push(picture)
    // Project the texture along whichever way the surface mostly faces.
    const place = positionWorld
    const faces = abs(normal)
    const flat = select(faces.y.greaterThan(0.6), place.xz, select(faces.x.greaterThan(faces.z), place.zy, place.xy))
    const grain = texture(picture, flat.div(metres))
    const patch = texture(patches, flat.div(7.3)).r
    const base = own.mul(pow(grain.rgb.mul(1.28), vec3(1.5))).mul(patch.mul(0.36).add(0.82))
    let lit = base.mul(light)
    const strength = shine[look]
    if (strength) {
      // Follow the mirrored view up to lamp height and see which lamp is there.
      const bounce = reflect(view, normal)
      const ceiling = select(place.x.lessThan(14).and(place.z.lessThan(12)), float(4.95), float(3.75))
      const rise = max(bounce.y, 0.02)
      const met = place.add(bounce.mul(max(ceiling.sub(place.y), 0).div(rise)))
      const found = texture(lampPicture, vec2(met.x.div(floorSize.x), met.z.div(floorSize.z))).rgb
      const glancing = pow(float(1).sub(clamp(dot(view.negate(), normal), 0, 1)), 4)
      const amount = mix(float(0.12), float(1), glancing).mul(strength).mul(float(1.15).sub(grain.a))
      // A lamp only shows where some light arrives, so furniture still shades the reflection.
      lit = lit.add(found.mul(amount).mul(clamp(light.g.mul(1.6), 0, 1)).mul(select(bounce.y.greaterThan(0.02), float(1), float(0))))
    }
    material.colorNode = settle(mix(lit, lit.mul(vec3(1.5, 0.72, 0.26)), alarmHere))
    return material
  }
  // Rooms share materials, so each kind is only compiled once.
  const byLook = new Map([...new Set(groups.map(({ look }) => look))].map(look => [look, makeMaterial(look)]))
  return {
    /** In the order of the file's groups. */
    materials: groups.map(({ look }) => byLook.get(look)!),
    /** Turn a room's light amber while it is closing. */
    warn({ warning, now }: GameState, lessMotion: boolean) {
      const pulse = lessMotion ? 0.55 : 0.5 + 0.3 * Math.sin(now * Math.PI * 1.2)
      const level = (room: RoomId) => (warning?.closing.includes(room) ? pulse : 0)
      alarm.value.set(level('G1'), level('G2'), level('G3'), level('G4'))
    },
    dispose() {
      for (const each of [...made, ...byLook.values()]) each.dispose()
    },
  }
}

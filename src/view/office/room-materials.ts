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
const floors = 3
/** Heights that part the floors: the basement from the ground, and the ground from the upper floor. */
const [underGround, underUpper] = [-0.6, 4.2]
const galleryEdge = 5
/** 0 in the basement, 1 on the ground and 2 upstairs. The space over the lobby counts as the ground. */
export const floorAt = (x: number, y: number, z: number) => (y < underGround ? 0 : y < underUpper || (x < 14 && z < galleryEdge) ? 1 : 2)
const mirrorPixels = 8
/** How strongly each surface returns the ceiling lights at a shallow angle. */
const shine: Partial<Record<string, number>> = { tile: 0.5, screed: 0.32, steel: 0.3, brushed: 0.55, wood: 0.12, paint: 0.1 }

/** A soft picture of every lamp seen from below. Shiny floors look themselves up in it. The floors lie one after another. */
function makeLampPicture(lamps: readonly Lamp[]) {
  const [width, height] = [floorSize.x * mirrorPixels, floorSize.z * mirrorPixels * floors]
  const data = new Uint8Array(width * height * 4)
  const softness = 0.32
  const spill = (metres: number) => Math.exp(-((Math.max(0, metres) / softness) ** 2))
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const [x, along] = [(column + 0.5) / mirrorPixels, (row + 0.5) / mirrorPixels]
      const floor = Math.floor(along / floorSize.z), z = along - floor * floorSize.z
      const tone = [0, 0, 0]
      for (const lamp of lamps) {
        if (floorAt(lamp.x, lamp.y, lamp.z) !== floor) continue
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

const alarmRooms = [['B1', 'B2', 'B3', 'B4'], ['G1', 'G2', 'G3', 'G4'], ['U1', 'U2', 'U4', 'U3']] as const

type Colour = THREE.Node<'vec3'>
const linear = (colour: Colour) => pow(colour, vec3(2.2))
/** Bright spots roll off gently instead of clipping to flat white. */
const settle = (colour: Colour) => colour.div(colour.mul(0.6).add(0.44))

/** Where a point of the building lies, and how strongly the amber warning light of its room is on. */
export function readPlaces(normal: Colour) {
  const inside = positionWorld.add(normal.mul(0.05))
  const isWest = inside.x.lessThan(14)
  const isOverLobby = isWest.and(inside.z.lessThan(galleryEdge))
  const byFloor = <Kind extends 'float' | 'vec4'>(basement: THREE.Node<Kind>, ground: THREE.Node<Kind>, upper: THREE.Node<Kind>) =>
    select(inside.y.lessThan(underGround), basement, select(inside.y.lessThan(underUpper).or(isOverLobby), ground, upper))
  // One number for each room, floor by floor and in reading order: how strongly its amber warning light is on.
  const alarms = alarmRooms.map(() => uniform(new THREE.Vector4()))
  const alarm = byFloor<'vec4'>(alarms[0]!, alarms[1]!, alarms[2]!)
  // The places beyond the glass take no part in any warning.
  const alarmHere = select(inside.z.lessThan(0).or(inside.z.greaterThan(floorSize.z)), float(0),
    select(inside.z.lessThan(12), select(isWest, alarm.x, alarm.y), select(isWest, alarm.z, alarm.w)))
  return {
    byFloor, isWest, isOverLobby, inside, alarmHere,
    /** Turn a room's light amber while it is closing. */
    warn({ warning, now }: GameState, lessMotion: boolean) {
      const pulse = lessMotion ? 0.55 : 0.5 + 0.3 * Math.sin(now * Math.PI * 1.2)
      const level = (room: RoomId) => (warning?.closing.includes(room) ? pulse : 0)
      for (const [index, [one, two, three, four]] of alarmRooms.entries())
        alarms[index]!.value.set(level(one), level(two), level(three), level(four))
    },
  }
}

/**
 * One material per surface texture. Light is already in the mesh, so these ignore the scene's lamps, which only
 * light the interns.
 */
export function makeRoomMaterials({ lamps, brightest }: Pick<RoomsHeader, 'lamps' | 'brightest'>) {
  const [patches, lampPicture] = [makePatches(), makeLampPicture(lamps)]
  const made: THREE.Texture[] = [patches, lampPicture]
  const tint = attribute<'vec4'>('tint', 'vec4')
  const normal = normalize(attribute<'vec4'>('normal', 'vec4').xyz)
  const stored = attribute<'vec4'>('light', 'vec4').xyz
  const light = stored.mul(stored).mul(brightest)
  const { byFloor, isOverLobby, alarmHere, warn } = readPlaces(normal)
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
      const ceiling = byFloor<'float'>(float(-1.45), select(isOverLobby, float(5.5), float(3.75)), float(7.3))
      const rise = max(bounce.y, 0.02)
      const met = place.add(bounce.mul(max(ceiling.sub(place.y), 0).div(rise)))
      const found = texture(lampPicture, vec2(met.x.div(floorSize.x), clamp(met.z.div(floorSize.z), 0, 1).add(byFloor<'float'>(float(0), float(1), float(2))).div(floors))).rgb
      const glancing = pow(float(1).sub(clamp(dot(view.negate(), normal), 0, 1)), 4)
      const amount = mix(float(0.12), float(1), glancing).mul(strength).mul(float(1.15).sub(grain.a))
      // A lamp only shows where some light arrives, so furniture still shades the reflection.
      lit = lit.add(found.mul(amount).mul(clamp(light.g.mul(1.6), 0, 1)).mul(select(bounce.y.greaterThan(0.02), float(1), float(0))))
    }
    material.colorNode = settle(mix(lit, lit.mul(vec3(1.5, 0.72, 0.26)), alarmHere))
    return material
  }
  // Every room and floor shares its materials, so each kind is only compiled once.
  const byLook = new Map<string, THREE.Material>()
  return {
    /** In the order of a file's groups. */
    materialsFor: ({ groups }: Pick<RoomsHeader, 'groups'>) => groups.map(({ look }) => {
      const material = byLook.get(look) ?? makeMaterial(look)
      byLook.set(look, material)
      return material
    }),
    warn,
    dispose() {
      for (const each of [...made, ...byLook.values()]) each.dispose()
    },
  }
}

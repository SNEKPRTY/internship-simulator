import * as THREE from 'three/webgpu'
import { cameraPosition, color, float, positionWorld, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl'
import type { RoomId } from '../../office/office.ts'
import { placeInBuilding, rooms } from '../../simulation/geometry.ts'
import type { Bounds } from '../../simulation/points.ts'
import type { Point } from '../../simulation/types.ts'
import { standAt } from '../place.ts'
import type { ViewPart } from '../view.ts'
import { makePatches } from './textures.ts'

const manyLayers = 9
/** See-through sheets are the dearest thing to draw on a phone, so it gets fewer, thicker ones. */
const fewLayers = 5
const top = 2.7
const fillSeconds = 3.5
const edgeWidth = 0.07

/** The last open room's safe circle. Outside it, the gas is let in. */
export type Pocket = { centre: Point; radius: number }
type Gassed = { open: readonly RoomId[]; pocket?: Pocket }

/** How the gas stands in one room: whether it is let in, and the circle it leaves clear. */
export function gasIn(id: RoomId, { open, pocket }: Gassed): { isLetIn: boolean; clear?: Pocket } {
  if (!open.includes(id)) return { isLetIn: true }
  return pocket ? { isLetIn: true, clear: pocket } : { isLetIn: false }
}

const middleOf = ({ minX, maxX, minZ, maxZ }: Bounds): Point => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })

/** Low, drifting sheets of gas that rise through a sealed room. */
export function openGas(): ViewPart {
  const isPhone = matchMedia('(pointer: coarse)').matches
  const layers = isPhone ? fewLayers : manyLayers
  const group = new THREE.Group()
  const patches = makePatches()
  const drift = uniform(0)
  const fills = new Map<RoomId, {
    sheets: THREE.Group; level: { value: number }; materials: THREE.Material[]; edge: THREE.Mesh
    centre: { value: THREE.Vector2 }; radius: { value: number }; full?: number }>()

  for (const { id, bounds } of rooms) {
    const [width, depth] = [bounds.maxX - bounds.minX - 0.04, bounds.maxZ - bounds.minZ - 0.04]
    const floor = placeInBuilding(middleOf(bounds)).y
    const level = uniform(0), radius = uniform(0), centre = uniform(new THREE.Vector2())
    const fromEdge = positionWorld.xz.sub(centre).length().sub(radius)
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const at = positionWorld.xz.div(9)
    const swirl = texture(patches, at.add(vec2(drift, drift.mul(0.6)))).r
      .mul(texture(patches, at.mul(1.9).sub(vec2(drift.mul(0.8), positionWorld.y.sub(floor).mul(0.4)))).g).mul(2.4)
    material.colorNode = color(0xa9b85a).mul(swirl.mul(0.4).add(0.6))
    // A sheet is thinnest at the walls and when seen along its edge, or it would draw hard lines across the room.
    const toWall = uv().sub(0.5).abs().oneMinus().sub(0.5).mul(vec2(width, depth))
    const soft = smoothstep(0, 1.8, toWall.x.min(toWall.y)).mul(0.9).add(0.1)
    const slant = smoothstep(0, 0.13, cameraPosition.sub(positionWorld).normalize().y.abs()).mul(0.7).add(0.3)
    material.opacityNode = swirl.mul(isPhone ? 0.52 : 0.34).add(isPhone ? 0.17 : 0.1).mul(float(level)).mul(smoothstep(-0.05, 0.3, fromEdge)).mul(soft).mul(slant)
    const sheets = new THREE.Group()
    for (let layer = 0; layer < layers; layer++) {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material)
      sheet.rotation.x = -Math.PI / 2
      sheet.position.y = (layer + 0.4) / layers
      sheet.renderOrder = layer
      sheets.add(sheet)
    }
    standAt(sheets, middleOf(bounds))
    const edgeMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    edgeMaterial.colorNode = color(0xfff0a8)
    edgeMaterial.opacityNode = smoothstep(edgeWidth, edgeWidth * 0.6, fromEdge.abs())
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), edgeMaterial)
    edge.rotation.x = -Math.PI / 2
    standAt(edge, middleOf(bounds), 0.02)
    // Over the gas, so it can be found from outside the circle too.
    edge.renderOrder = layers
    group.add(sheets, edge)
    fills.set(id, { sheets, level, radius, centre, edge, materials: [material, edgeMaterial] })
  }

  return {
    group,
    update(state, seconds, { lessMotion }) {
      if (!lessMotion) drift.value = (drift.value + seconds * 0.012) % 1
      for (const [id, fill] of fills) {
        const { isLetIn, clear } = gasIn(id, state)
        // Rooms that this round never opened are only shut.
        const goal = isLetIn && state.roundRooms.includes(id) ? 1 : 0
        // Below zero, the circle is gone and the gas reaches everywhere.
        fill.radius.value = clear && clear.radius > 0 ? clear.radius : -1
        if (clear) fill.centre.value.set(placeInBuilding(clear.centre).x, clear.centre.z)
        fill.edge.visible = fill.radius.value > 0
        fill.full = fill.full === undefined ? goal : goal ? Math.min(1, fill.full + seconds / fillSeconds) : 0
        fill.sheets.visible = fill.full > 0
        fill.sheets.scale.y = 0.3 + (top - 0.3) * fill.full
        fill.level.value = Math.min(1, fill.full * 1.6)
      }
    },
    dispose() {
      patches.dispose()
      for (const { sheets, edge, materials } of fills.values()) {
        for (const material of materials) material.dispose()
        edge.geometry.dispose()
        for (const sheet of sheets.children) if (sheet instanceof THREE.Mesh) sheet.geometry.dispose()
      }
    },
  }
}

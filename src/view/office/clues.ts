import * as THREE from 'three/webgpu'
import { copiers, exitSockets, rooms } from '../../simulation/geometry.ts'
import type { RoomId } from '../../office/office.ts'
import type { HiddenExit, Point } from '../../simulation/types.ts'
import { standAt } from '../place.ts'
import type { ViewPart } from '../view.ts'
import { makePouch } from './pouch.ts'

/** The wall a hidden exit opens in, and the way its panel faces. */
export function nearestWall({ x, z }: Point): { position: Point; turn: number } {
  const room = rooms.find(({ bounds }) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ)
  if (!room) throw new Error('A hidden exit has to be inside a room.')
  const { minX, minZ, maxX, maxZ } = room.bounds
  const walls = [
    { away: maxZ - z, position: { x, z: maxZ }, turn: Math.PI }, { away: x - minX, position: { x: minX, z }, turn: Math.PI / 2 },
    { away: maxX - x, position: { x: maxX, z }, turn: -Math.PI / 2 }, { away: z - minZ, position: { x, z: minZ }, turn: 0 },
  ]
  // A corner is as close to two walls. The first in the list wins, so the choice never flickers.
  return walls.reduce((best, wall) => (wall.away < best.away - 1e-6 ? wall : best))
}

function makeHeal() {
  const pouch = makePouch()
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.34, 32),
    new THREE.MeshBasicMaterial({ color: 0xf3e2b8, transparent: true, opacity: 0.55, depthWrite: false }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.016
  pouch.add(ring)
  return pouch
}

/** What hides each exit: a service door, or the low air grille in visitor administration. The light fits round it. */
const doorway = { height: 2.02, middle: 1.07, side: 0.525, bar: 1.25 }
const grille = { height: 0.78, middle: 0.54, side: 0.425, bar: 0.54 }
export const coverOf = (room: RoomId) => (room === 'G3' ? grille : doorway)

function makeTell(room: RoomId) {
  const { height, middle, side, bar: barHeight } = coverOf(room)
  const panel = new THREE.Group()
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe7b0 })
  const crack = new THREE.Mesh(new THREE.BoxGeometry(0.022, height, 0.012), glow)
  crack.position.set(side, middle, 0.056)
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.8),
    new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.22, depthWrite: false }))
  spill.rotation.x = -Math.PI / 2
  spill.position.set(side, 0.018, 0.46)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(side * 2.3, 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a3d3c, roughness: 0.6 }))
  bar.position.set(0, barHeight, 0.085)
  panel.add(crack, spill, bar)
  return { panel, live: [crack, spill], bar }
}

/** One exit or several, whichever the rules keep. */
const exitsIn = ({ exit, exits }: { exit?: HiddenExit; exits?: HiddenExit[] }) => exits ?? (exit ? [exit] : [])

const copierSeconds = 6
const passSeconds = 1.5
/** How far the copier's light is along the glass, from 0 to 1, or nothing while it rests. */
export function copierPass(now: number, ranAt: number | undefined): number | undefined {
  const ran = ranAt === undefined ? -1 : now - ranAt
  return ran >= 0 && ran < copierSeconds ? ran % passSeconds / passSeconds : undefined
}

/** What an intern could notice lying about: the heal, and the light behind a hidden exit while it is live. */
export function openClues(): ViewPart {
  const group = new THREE.Group()
  const heals = new Map<string, THREE.Group>()
  const tells = new Map<string, ReturnType<typeof makeTell>>()
  const scans = copiers.map(({ room, position: place, turn }) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.02), new THREE.MeshBasicMaterial({ color: 0xd8ffe6 }))
    const copier = new THREE.Group()
    standAt(copier, place)
    copier.rotation.y = -turn * Math.PI / 2
    copier.add(bar)
    group.add(copier)
    return { room, bar }
  })

  const tellFor = ({ room, position }: Pick<HiddenExit, 'room' | 'position'>) => {
    const key = `${position.x},${position.z}`
    let tell = tells.get(key)
    if (!tell) {
      tell = makeTell(room)
      const wall = nearestWall(position)
      standAt(tell.panel, wall.position)
      tell.panel.rotation.y = wall.turn
      tells.set(key, tell)
      group.add(tell.panel)
    }
    return tell
  }
  // Made now, so that an exit does not hold up the frame it opens in.
  for (const [room, position] of Object.entries(exitSockets)) tellFor({ room: room as RoomId, position })

  const showExit = (exit: HiddenExit) => {
    const tell = tellFor(exit)
    const { state } = exit
    tell.panel.visible = true
    for (const part of tell.live) part.visible = state === 'live'
    tell.bar.visible = state === 'spent'
  }

  return {
    group,
    update(state) {
      for (const heal of heals.values()) heal.visible = false
      for (const { id, item, position, takenBy } of state.pickups) {
        if (takenBy || item !== 'heal') continue
        const heal = heals.get(id) ?? makeHeal()
        if (!heals.has(id)) {
          heals.set(id, heal)
          group.add(heal)
        }
        standAt(heal, position)
        heal.visible = true
      }
      for (const { room, bar } of scans) {
        const pass = copierPass(state.now, state.copierRuns?.[room]?.at)
        bar.visible = pass !== undefined
        // Under the front edge of the lid.
        bar.position.set(-0.36 + (pass ?? 0) * 0.46, 0.96, -0.21)
      }
      for (const { panel } of tells.values()) panel.visible = false
      for (const exit of exitsIn(state)) showExit(exit)
    },
    dispose() {
      group.traverse(each => {
        if (!(each instanceof THREE.Mesh)) return
        each.geometry.dispose()
        each.material.dispose()
      })
    },
  }
}

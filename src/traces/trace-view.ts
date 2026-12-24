import * as THREE from 'three/webgpu'
import { doors } from '../simulation/geometry.ts'
import { direction, distance } from '../simulation/points.ts'
import type { Point } from '../simulation/types.ts'
import { standAt } from '../view/place.ts'
import type { ViewPart } from '../view/view.ts'
import { doorThing, things, traceRules } from './traces.ts'

const seenWithin = 7
const stride = 0.42

/** From 0 to 1. Fresh signs near Nia are the clearest, and nobody else's eyes would catch them. */
export function printStrength(age: number | undefined, metres: number): number {
  if (age === undefined || age > traceRules.fadesAfter || metres > seenWithin) return 0
  const fresh = 1 - 0.8 * (age / traceRules.fadesAfter)
  return fresh * Math.min(1, (seenWithin - metres) / 3)
}

/** Which way people walk past a thing. Prints lie both ways along it, so they never give a direction away. */
function wayPast(id: string): Point {
  const door = doors.find(each => doorThing(each).id === id)
  if (!door) return { x: 1, z: 0 }
  const along = direction(door.a, door.b)
  return { x: along.z, z: -along.x }
}

function makePrints(at: Point, way: Point, material: THREE.Material, sole: THREE.BufferGeometry) {
  const prints = new THREE.Group()
  for (let step = -3; step <= 3; step++) {
    const print = new THREE.Mesh(sole, material)
    const side = step % 2 ? 0.13 : -0.13
    standAt(print, { x: at.x + way.x * step * stride + way.z * side, z: at.z + way.z * step * stride - way.x * side }, 0.018)
    print.rotation.y = Math.atan2(way.x, way.z) + (step % 2 ? 0.12 : -0.12)
    prints.add(print)
  }
  return prints
}

/** Scuffed prints on the floor where somebody else has just been. */
export function openTraces(): ViewPart {
  const group = new THREE.Group()
  const sole = new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2).scale(0.11, 1, 0.29)
  const all = things.map(({ id, kind, position }) => {
    const material = new THREE.MeshBasicMaterial({ color: 0xe4efe2, transparent: true, opacity: 0, depthWrite: false })
    // People stand in front of a machine or a shelf, not inside it.
    const at = kind === 'copier' ? { x: position.x, z: position.z - 0.85 } : position
    const prints = makePrints(at, wayPast(id), material, sole)
    group.add(prints)
    return { id, at, prints, material }
  })
  return {
    group,
    update({ traces, now, interns: { nia } }) {
      for (const { id, at, prints, material } of all) {
        const usedAt = traces?.[id]
        const strength = printStrength(usedAt === undefined ? undefined : now - usedAt, distance(nia.position, at))
        prints.visible = strength > 0
        material.opacity = strength * 0.55
      }
    },
    dispose() {
      sole.dispose()
      for (const { material } of all) material.dispose()
    },
  }
}

import { amber, glow, L } from './fittings.ts'
import type { Kit } from './kit.ts'
import { flights } from './shell.ts'

const steps = 25
const slab = 0.1
const skin = 0.002

/** One flight, the edges of the slab it passes, and what keeps people off its open side. The kit stands on the lower floor. */
function drawFlight(k: Kit, { x0, x1, z0, z1, walled, lower, higher, opensAt, isFirst, isLast, floorEndsAt }: (typeof flights)[number]) {
  const [rise, run] = [(higher.floor - lower.floor) / steps, (x1 - x0) / steps]
  const [up, ceiling, middle] = [higher.floor - lower.floor, lower.ceiling - lower.floor, (x0 + x1) / 2]
  const [near, far] = [z0 + (walled ? skin : 0.04), z1 - skin]
  k.at(0, 0, 0)
  for (let step = 0; step < steps; step++) {
    const [from, to, y] = [x0 + step * run, x0 + (step + 1) * run, (step + 1) * rise]
    k.box(L.concrete, from, Math.max(0.001, y - rise - 0.2), near, to + (step < steps - 1 ? 0.02 : 0), y - (step === steps - 1 ? 0.001 : 0), far)
    k.box(L.frame, from + 0.01, y, near + 0.05, from + 0.05, y + 0.005, far - 0.05)
    // The space under the first steps is filled, so nobody expects to walk there.
    if (to <= floorEndsAt && y > 0.4) k.box(L.concreteDark, from, 0.001, near + 0.02, to, y - rise - 0.201, far - 0.02)
  }
  // The cut edges of the slab.
  k.box(L.concreteDark, opensAt, ceiling, z0 - slab, x1, up - 0.001, z0 - skin)
  k.box(L.concreteDark, opensAt, ceiling, z1 + skin, x1, up - 0.001, z1 + slab)
  k.box(L.concreteDark, opensAt - slab, ceiling, z0, opensAt - skin, up - 0.001, z1)

  const rail = (v: number) => {
    k.tube(L.chrome, 0.026, [[x0 + 0.1, 0.2, v], [x0 + 0.1, 1.08, v], [x1 - 0.1, up + 0.98, v], [x1 - 0.1, up + 0.1, v]])
    for (let step = 4; step < steps - 1; step += 4)
      k.tube(L.chrome, 0.014, [[x0 + (step + 0.5) * run, (step + 1) * rise, v], [x0 + (step + 0.5) * run, (step + 1) * rise + 0.93, v]], 6)
  }
  rail(z1 - 0.08)
  if (!walled) rail(z0 + 0.09)

  // On the first floor of the stair, its half without steps is behind a wall.
  if (walled || isFirst) {
    k.box(L.concrete, x0, 0.001, z0 - 0.1, x1, ceiling - skin, z0 - skin)
    k.box(L.concrete, x1 + skin, isFirst ? 0.001 : up * 0.99, z0 - 0.1, x1 + 0.1, ceiling - skin, z1 - skin)
  }
  if (!isFirst && walled) k.box(L.frame, x0, 0.001, z0 - 0.106, x1, 0.11, z0 - 0.101)
  // Halfway up stands the frame of the shutter that parts the two floors.
  const half = up / 2
  for (const v of [near, far - 0.05]) k.box(L.frame, middle - 0.05, half - 0.2, v, middle + 0.05, half + 2.6, v + 0.05)
  k.box(L.frame, middle - 0.07, half + 2.5, near + 0.051, middle + 0.07, half + 2.72, far - 0.051)
  // A light at the foot, and one at the head.
  glow(k, middle - 1.6, Math.min(ceiling, 3.3) - 0.25, z1 - 0.12, amber, walled ? 5 : 3)
  k.at(middle - 1.6, Math.min(ceiling, 3.3) - 0.3, z1 - skin).box(L.black, -0.3, 0, -0.08, 0.3, 0.16, 0).box(L.amber, -0.22, 0.04, -0.09, 0.22, 0.12, -0.0805)

  if (!isLast) return
  // The top floor: the opening is fenced, or walled in like the rest of the service stair.
  const roof = higher.ceiling - lower.floor
  k.at(0, 0, 0)
  k.box(L.concreteDark, opensAt, ceiling + 0.02, z0, middle - 0.4, up - 0.001, z1)
  if (walled) {
    k.box(L.concrete, x0, up + 0.001, z0 - 0.1, x1, roof - skin, z0 - skin)
    k.box(L.concrete, x0 - 0.1, up + 0.001, z0 - 0.1, x0 - skin, roof - skin, z1 - skin)
    k.box(L.concrete, middle - 0.5, up + 0.001, z0 + skin, middle - 0.4, roof - skin, z1 - skin)
    k.box(L.frame, x0, up + 0.001, z0 - 0.106, x1, up + 0.11, z0 - 0.101)
    glow(k, x1 - 1.4, roof - 0.4, z1 - 0.12, amber, 5)
    return
  }
  // A long planter stands over the closed half.
  k.box(L.concrete, x0, up + 0.001, z0 - 0.1, middle - 0.42, up + 0.62, z1 - skin, 0.02).box(L.soil, x0 + 0.08, up + 0.621, z0 - 0.02, middle - 0.5, up + 0.64, z1 - 0.08)
  for (let i = 0; i < 26; i++) {
    const [x, z, tall] = [x0 + 0.25 + (i * 0.618 % 1) * (middle - x0 - 0.95), z0 + 0.1 + (i * 0.381 % 1) * 1.35, 0.35 + (i * 0.27 % 1) * 0.4]
    k.box(i % 3 ? L.leaf : L.leafLight, x - 0.11, up + 0.641, z - 0.02, x + 0.11, up + 0.64 + tall, z + 0.02)
    k.box(i % 2 ? L.leaf : L.leafLight, x - 0.02, up + 0.641, z - 0.11, x + 0.02, up + 0.64 + tall * 0.8, z + 0.11)
  }
  fence(k, [middle - 0.42, z0 - 0.05], [x1 - 0.1, z0 - 0.05], up)
}

/** Glass under a steel handrail, a metre high. */
export function fence(k: Kit, [x0, z0]: readonly [number, number], [x1, z1]: readonly [number, number], y = 0) {
  k.at(0, y, 0)
  const isAcross = z0 === z1, length = Math.abs(x1 - x0) + Math.abs(z1 - z0), bays = Math.max(1, Math.round(length / 1.3))
  const strip = (look: typeof L.frame, half: number, low: number, high: number, from: number, to: number) => (isAcross
    ? k.box(look, x0 + from, low, z0 - half, x0 + to, high, z0 + half)
    : k.box(look, x0 - half, low, z0 + from, x0 + half, high, z0 + to))
  strip(L.frame, 0.035, 0.001, 0.09, 0, length)
  strip(L.chrome, 0.03, 1.02, 1.07, 0, length)
  strip(L.glass, 0.006, 0.1, 1, 0.02, length - 0.02)
  for (let bay = 0; bay <= bays; bay++) strip(L.steelDark, 0.022, 0.091, 1.019, bay * (length - 0.044) / bays, bay * (length - 0.044) / bays + 0.044)
}

/** Every flight, drawn by the room at its foot. */
export function drawStairs(kits: ReadonlyMap<string, Kit>) {
  for (const flight of flights) drawFlight(kits.get(flight.lower.id)!, flight)
  // Where nobody can take the main stair further down or up on its open floor.
  const main = flights.find(({ walled, isFirst }) => !walled && !isFirst)!
  const lobby = kits.get(main.lower.id)!
  fence(lobby, [flights.find(({ walled, isFirst }) => !walled && isFirst)!.opensAt, main.z0 - 0.05], [main.x1 - 0.1, main.z0 - 0.05])
}

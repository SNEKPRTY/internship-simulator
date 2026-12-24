import { barriersFor, levelAt, levels, onMapOf, rooms, solids, type SeenFloor } from './geometry.ts'
import { segmentTouches } from './points.ts'
import type { Point } from './types.ts'

const boundsOf = (id: string) => rooms.find(room => room.id === id)!.bounds
const [lobby, gallery] = [boundsOf('G1'), boundsOf('U1')]
const [ground, upper] = [levelAt({ x: lobby.minX, z: 0 }), levelAt({ x: gallery.minX, z: 0 })]
/** The gallery ends here, and the lobby below is open to its ceiling on the other side. */
const railAt = gallery.minZ
const rise = levels[upper]!.floor - levels[ground]!.floor
const eyes = 1.6
/** What somebody shows of themselves to a person on the other floor. */
const chest = 1.2

const mix = (from: Point, to: Point, share: number): Point => ({ x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share })
const isIn = ({ x, z }: Point, { minX, maxX, minZ, maxZ }: typeof lobby) => x >= minX && x <= maxX && z >= minZ && z <= maxZ

/**
 * Whether somebody on the gallery and somebody in the lobby below can see each other. The line has to pass over the
 * gallery's edge, so nobody sees through its floor. Whoever keeps quiet up there is hidden behind the rail.
 */
export function seesOverRail(from: Point, target: { position: Point; isQuiet: boolean }, floor: SeenFloor): boolean {
  const isAbove = levelAt(from) === upper
  const [above, below] = isAbove ? [from, target.position] : [target.position, from]
  if (levelAt(above) !== upper || levelAt(below) !== ground || !isIn(above, gallery) || !isIn(below, lobby)) return false
  if (below.z >= railAt || (!isAbove && target.isQuiet)) return false
  const [top, bottom] = isAbove ? [rise + eyes, chest] : [rise + chest, eyes]
  const start = onMapOf(below, above)
  const shareAtRail = (start.z - railAt) / (start.z - below.z)
  if (top + (bottom - top) * shareAtRail < rise) return false
  // Upstairs, only what stands on the gallery side of the rail is in the way.
  const { byLevel } = barriersFor(floor)
  const rail = mix(above, onMapOf(above, below), Math.max(0, shareAtRail - 0.001))
  if (byLevel[upper]!.tall.some(box => box.maxZ > railAt + 0.2 && segmentTouches(above, rail, box))) return false
  // Down in the lobby, a thing hides somebody only where the line is lower than its top.
  return !solids.some(({ bounds, height }) => {
    if (levelAt({ x: bounds.minX, z: 0 }) !== ground || height <= bottom) return false
    const lowEnough = mix(start, below, Math.max(shareAtRail, (top - height) / (top - bottom)))
    return segmentTouches(lowEnough, below, bounds)
  })
}

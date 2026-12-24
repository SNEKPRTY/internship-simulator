import { barriersAlong, barriersFor, crossSeam, internRadius, levelAt, onMapOf, rooms, type Barriers } from './geometry.ts'
import { distance, segmentTouches } from './points.ts'
import type { Point } from './types.ts'
import { roomIds, type RoomId } from '../office/office.ts'

/** Fine enough to find every gap that a body fits through. */
const cellSize = 0.25
const columns = Math.round(Math.max(...rooms.map(room => room.bounds.maxX)) / cellSize)
const rows = Math.round(Math.max(...rooms.map(room => room.bounds.maxZ)) / cellSize)
const clearance = internRadius + 0.02
/** Whole-number costs, so that equal routes stay exactly equal. */
const straightCost = 10
const diagonalCost = 14
const steps = [
  [0, -1, straightCost], [1, 0, straightCost], [0, 1, straightCost], [-1, 0, straightCost],
  [1, -1, diagonalCost], [1, 1, diagonalCost], [-1, 1, diagonalCost], [-1, -1, diagonalCost],
] as const

const centreOf = (cell: number): Point => ({
  x: ((cell % columns) + 0.5) * cellSize, z: (Math.floor(cell / columns) + 0.5) * cellSize,
})

const everyCell = Array.from({ length: columns * rows }, (_, cell) => cell)
const levelOfCell = Int8Array.from(everyCell, cell => levelAt(centreOf(cell)))
/** Cells from which one step can lead to another floor's map. */
const isBySeam = Uint8Array.from(everyCell, cell => {
  const centre = centreOf(cell)
  return steps.some(([across, along]) => {
    const beside = { x: centre.x + across * cellSize, z: centre.z + along * cellSize }
    return crossSeam(centre, beside, roomIds) !== beside
  }) ? 1 : 0
})

function canWalkStraight(from: Point, to: Point, barriers: Barriers): boolean {
  const along = barriersAlong(from, to, barriers)
  return !!along && !along.standing.some(box => segmentTouches(from, to, box, clearance)) &&
    !along.seams.some(box => segmentTouches(from, to, box))
}

const gridsByBarriers = new Map<string, Uint8Array>()
function gridFor(barriers: Barriers): Uint8Array {
  const known = gridsByBarriers.get(barriers.key)
  if (known) return known
  const grid = new Uint8Array(columns * rows)
  for (let cell = 0; cell < grid.length; cell++) {
    const centre = centreOf(cell)
    const here = barriers.byLevel[levelOfCell[cell]!]
    // The gaps between the floors' maps belong to no floor, and nobody walks there.
    const isBlocked = !here || here.standing.some(box =>
      centre.x > box.minX - clearance && centre.x < box.maxX + clearance &&
      centre.z > box.minZ - clearance && centre.z < box.maxZ + clearance)
    grid[cell] = isBlocked ? 0 : 1
  }
  gridsByBarriers.set(barriers.key, grid)
  return grid
}

function nearestFreeCell(point: Point, grid: Uint8Array): number | undefined {
  const column = Math.floor(point.x / cellSize)
  const row = Math.floor(point.z / cellSize)
  let best: { cell: number; metres: number } | undefined
  for (let z = Math.max(0, row - 4); z <= Math.min(rows - 1, row + 4); z++)
    for (let x = Math.max(0, column - 4); x <= Math.min(columns - 1, column + 4); x++) {
      const cell = z * columns + x
      if (!grid[cell]) continue
      const centre = centreOf(cell)
      // Past the middle of a stair, the same place on this map belongs to another flight, and would send them back.
      if (isBySeam[cell] && crossSeam(point, centre, roomIds) !== centre) continue
      const metres = distance(point, centre)
      if (!best || metres < best.metres) best = { cell, metres }
    }
  return best?.cell
}

const cellOf = ({ x, z }: Point) => Math.floor(z / cellSize) * columns + Math.floor(x / cellSize)

type Entry = { cell: number; total: number; order: number }
const isBefore = (left: Entry, right: Entry) =>
  left.total < right.total || (left.total === right.total && left.order < right.order)

function push(heap: Entry[], entry: Entry) {
  let index = heap.push(entry) - 1
  while (index > 0) {
    const parent = (index - 1) >> 1
    if (!isBefore(entry, heap[parent]!)) break
    heap[index] = heap[parent]!
    index = parent
  }
  heap[index] = entry
}

function popFirst(heap: Entry[]): Entry | undefined {
  const first = heap[0]
  const last = heap.pop()
  if (!last || heap.length === 0) return first
  let index = 0
  for (;;) {
    let child = index * 2 + 1
    if (child >= heap.length) break
    if (child + 1 < heap.length && isBefore(heap[child + 1]!, heap[child]!)) child += 1
    if (!isBefore(heap[child]!, last)) break
    heap[index] = heap[child]!
    index = child
  }
  heap[index] = last
  return first
}

// One search runs at a time, so every search can use the same notes.
const costs = new Int32Array(columns * rows)
const cameFrom = new Int32Array(columns * rows)
const done = new Uint8Array(columns * rows)
/** The search that last wrote each cell's notes. Older notes are out of date, which saves clearing every floor. */
const writtenBy = new Uint32Array(columns * rows)
let search = 0

function cellRoute(start: number, goal: number, grid: Uint8Array, open: readonly RoomId[]): number[] | undefined {
  const goalColumn = goal % columns
  const goalRow = Math.floor(goal / columns)
  const goalLevel = levelOfCell[goal]
  const remaining = (cell: number) => {
    // The maps lie apart, so a distance across them would be a wrong guess.
    if (levelOfCell[cell] !== goalLevel) return 0
    const across = Math.abs((cell % columns) - goalColumn)
    const along = Math.abs(Math.floor(cell / columns) - goalRow)
    return straightCost * Math.max(across, along) + (diagonalCost - straightCost) * Math.min(across, along)
  }
  search += 1
  const heap: Entry[] = []
  let order = 0
  writtenBy[start] = search
  costs[start] = 0
  cameFrom[start] = -1
  done[start] = 0
  push(heap, { cell: start, total: remaining(start), order })
  for (let entry = popFirst(heap); entry; entry = popFirst(heap)) {
    const { cell } = entry
    if (cell === goal) {
      const route: number[] = []
      for (let step = goal; step !== -1; step = cameFrom[step]!) route.push(step)
      return route.toReversed()
    }
    if (done[cell]) continue
    done[cell] = 1
    const column = cell % columns
    const row = Math.floor(cell / columns)
    for (const [across, along, cost] of steps) {
      const nextColumn = column + across
      const nextRow = row + along
      if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) continue
      const beside = nextRow * columns + nextColumn
      const next = isBySeam[cell] ? cellOf(crossSeam(centreOf(cell), centreOf(beside), open)) : beside
      const isNew = writtenBy[next] !== search
      if (!grid[next] || (!isNew && done[next])) continue
      if (across && along && (!grid[row * columns + nextColumn] || !grid[nextRow * columns + column])) continue
      const total = costs[cell]! + cost
      if (!isNew && costs[next]! <= total) continue
      writtenBy[next] = search
      done[next] = 0
      costs[next] = total
      cameFrom[next] = cell
      push(heap, { cell: next, total: total + remaining(next), order: ++order })
    }
  }
  return undefined
}

/** Points to walk through, without the start. Undefined when no open way exists. */
export function findPath(from: Point, to: Point, open: readonly RoomId[]): Point[] | undefined {
  const barriers = barriersFor(open)
  if (canWalkStraight(from, to, barriers)) return [to]
  const grid = gridFor(barriers)
  const start = nearestFreeCell(from, grid)
  const goal = nearestFreeCell(to, grid)
  if (start === undefined || goal === undefined) return undefined
  const route = cellRoute(start, goal, grid, open)?.map(centreOf)
  if (!route) return undefined
  if (canWalkStraight(route.at(-1)!, to, barriers)) route.push(to)
  const path: Point[] = []
  let at = from
  let index = 0
  while (index < route.length) {
    let next = index
    while (next + 1 < route.length && canWalkStraight(at, route[next + 1]!, barriers)) next += 1
    at = route[next]!
    path.push(at)
    index = next + 1
  }
  return path
}

export function pathLength(from: Point, path: readonly Point[]): number {
  return path.reduce((sum, point, index) => {
    const before = index ? path[index - 1]! : from
    return sum + distance(before, onMapOf(before, point))
  }, 0)
}

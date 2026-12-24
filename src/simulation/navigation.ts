import { barriersFor, internRadius, rooms, type Barriers } from './geometry.ts'
import { distance, segmentTouches } from './points.ts'
import type { Point } from './types.ts'
import type { RoomId } from '../office/office.ts'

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

const canWalkStraight = (from: Point, to: Point, barriers: Barriers) =>
  !barriers.standing.some(box => segmentTouches(from, to, box, clearance))

const gridsByBarriers = new Map<string, Uint8Array>()
function gridFor(barriers: Barriers): Uint8Array {
  const known = gridsByBarriers.get(barriers.key)
  if (known) return known
  const grid = new Uint8Array(columns * rows)
  for (let cell = 0; cell < grid.length; cell++) {
    const centre = centreOf(cell)
    const isBlocked = barriers.standing.some(box =>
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
      const metres = distance(point, centreOf(cell))
      if (!best || metres < best.metres) best = { cell, metres }
    }
  return best?.cell
}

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

function cellRoute(start: number, goal: number, grid: Uint8Array): number[] | undefined {
  const goalColumn = goal % columns
  const goalRow = Math.floor(goal / columns)
  const remaining = (cell: number) => {
    const across = Math.abs((cell % columns) - goalColumn)
    const along = Math.abs(Math.floor(cell / columns) - goalRow)
    return straightCost * Math.max(across, along) + (diagonalCost - straightCost) * Math.min(across, along)
  }
  const costs = new Int32Array(grid.length).fill(-1)
  const cameFrom = new Int32Array(grid.length).fill(-1)
  const done = new Uint8Array(grid.length)
  const heap: Entry[] = []
  let order = 0
  costs[start] = 0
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
      const next = nextRow * columns + nextColumn
      if (!grid[next] || done[next]) continue
      if (across && along && (!grid[row * columns + nextColumn] || !grid[nextRow * columns + column])) continue
      const total = costs[cell]! + cost
      if (costs[next] !== -1 && costs[next]! <= total) continue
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
  const route = cellRoute(start, goal, grid)?.map(centreOf)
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
  return path.reduce((sum, point, index) => sum + distance(index ? path[index - 1]! : from, point), 0)
}

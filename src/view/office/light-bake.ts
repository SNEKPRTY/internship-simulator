import { enterBox, type Box, type Office, type Room, type Vector } from './office-data.ts'

export type Light = readonly [direct: number, bounced: number]
export type LightMap = {
  width: number
  height: number
  /** Direct and bounced light for each texel. */
  texels: Float32Array
  place(room: number, point: Vector, normal: Vector): [u: number, v: number]
}
export type LightBake = {
  map: LightMap
  at(room: number, point: Vector, normal: Vector): Light
  /** Light facing up, sideways and down at chest height on a grid over the whole floor. */
  probes: { width: number; height: number; texels: Float32Array; size: [number, number] }
}

type Chart = { room: number; axis: number; side: number; x: number; y: number; columns: number; rows: number }

const texelsPerMetre = 8
const coarsePerMetre = 1.5
const mapWidth = 512
const probesPerMetre = 2
const wallReflectance = 0.5
const bounces = 2

/** Even directions over a sphere. Every point uses the same set, so the result has no noise. */
const directions: Vector[] = Array.from({ length: 220 }, (_, index) => {
  const height = 1 - (2 * index + 1) / 220
  const ring = Math.sqrt(1 - height * height)
  const turn = index * Math.PI * (3 - Math.sqrt(5))
  return [ring * Math.cos(turn), height, ring * Math.sin(turn)]
})

const plane = (axis: number): [number, number] => (axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1])
const mainAxis = (normal: Vector) =>
  Math.abs(normal[1]) > 0.5 ? 1 : Math.abs(normal[0]) > Math.abs(normal[2]) ? 0 : 2

const near = (index: number, count: number) => 0.004 + 0.992 * index / (count - 1)

function tubePoints({ strips }: Room): Vector[] {
  const points: Vector[] = []
  const steps = Math.round((strips.to - strips.from) / 0.8)
  for (let row = 0; row < strips.count; row += 1)
    for (let step = 0; step < steps; step += 1) {
      const across = strips.first + row * strips.spacing
      const along = strips.from + (step + 0.5) / steps * (strips.to - strips.from)
      points.push(strips.along === 'z' ? [across, strips.height, along] : [along, strips.height, across])
    }
  return points
}

function isInside(point: Vector, box: Box) {
  return point.every((value, axis) => value > box[axis]! - 0.02 && value < box[axis + 3]! + 0.02)
}

function directLight(point: Vector, normal: Vector, tubes: Vector[], solids: Box[]) {
  let light = 0
  next: for (const tube of tubes) {
    const x = tube[0] - point[0]
    const y = tube[1] - point[1]
    const z = tube[2] - point[2]
    const squared = x * x + y * y + z * z
    const distance = Math.sqrt(squared)
    const facing = (x * normal[0] + y * normal[1] + z * normal[2]) / distance
    if (facing <= 0) continue
    for (const solid of solids) if (enterBox(point, tube, solid) !== undefined) continue next
    light += facing * (0.2 + 0.8 * Math.max(0, y / distance)) / (squared + 0.12)
  }
  return light * 0.8
}

export function bakeLight(office: Office): LightBake {
  const tubes = office.rooms.map(tubePoints)
  const charts: Chart[] = []
  for (const room of office.rooms)
    for (let axis = 0; axis < 3; axis += 1)
      for (const side of [0, 1]) {
        const [u, v] = plane(axis)
        const columns = Math.ceil((room.box[u + 3]! - room.box[u]!) * texelsPerMetre) + 1
        const rows = Math.ceil((room.box[v + 3]! - room.box[v]!) * texelsPerMetre) + 1
        charts.push({ room: room.index, axis, side, columns, rows, x: 0, y: 0 })
      }

  const lookUp = new Map(charts.map(chart => [chart.room * 6 + chart.axis * 2 + chart.side, chart]))
  let [x, y, shelf] = [0, 0, 0]
  for (const chart of charts.toSorted((left, right) => right.rows - left.rows)) {
    if (x + chart.columns > mapWidth) [x, y, shelf] = [0, y + shelf + 1, 0]
    chart.x = x
    chart.y = y
    x += chart.columns + 1
    shelf = Math.max(shelf, chart.rows)
  }
  const height = y + shelf + 1
  const texels = new Float32Array(mapWidth * height * 2)

  const pointOn = (chart: Chart, across: number, up: number): Vector => {
    const { box } = office.rooms[chart.room]!
    const [u, v] = plane(chart.axis)
    const point: [number, number, number] = [0, 0, 0]
    point[chart.axis] = box[chart.axis + chart.side * 3]! + (chart.side ? -0.01 : 0.01)
    point[u] = box[u]! + across * (box[u + 3]! - box[u]!)
    point[v] = box[v]! + up * (box[v + 3]! - box[v]!)
    return point
  }
  const normalOf = (chart: Chart): Vector => {
    const normal: [number, number, number] = [0, 0, 0]
    normal[chart.axis] = chart.side ? -1 : 1
    return normal
  }
  const solidsAt = (room: number, point: Vector) =>
    office.rooms[room]!.pieces.map(piece => piece.bounds).filter(bounds => !isInside(point, bounds))

  for (const chart of charts) {
    const normal = normalOf(chart)
    const solids = office.rooms[chart.room]!.pieces.map(piece => piece.bounds)
    for (let row = 0; row < chart.rows; row += 1)
      for (let column = 0; column < chart.columns; column += 1) {
        const point = pointOn(chart, column / (chart.columns - 1), row / (chart.rows - 1))
        texels[((chart.y + row) * mapWidth + chart.x + column) * 2] =
          directLight(point, normal, tubes[chart.room]!, solids)
      }
  }

  const averages = office.rooms.map(room => {
    const floor = lookUp.get(room.index * 6 + 2)!
    let sum = 0
    for (let row = 0; row < floor.rows; row += 1)
      for (let column = 0; column < floor.columns; column += 1)
        sum += texels[((floor.y + row) * mapWidth + floor.x + column) * 2]!
    return sum / (floor.rows * floor.columns)
  })

  const lightFrom = (room: number, point: Vector, ray: Vector) => {
    const { box } = office.rooms[room]!
    let distance = Infinity
    let axis = 0
    for (let each = 0; each < 3; each += 1) {
      if (Math.abs(ray[each]!) < 1e-6) continue
      const reach = (box[ray[each]! > 0 ? each + 3 : each]! - point[each]!) / ray[each]!
      if (reach < distance) [distance, axis] = [reach, each]
    }
    const end: Vector = [point[0] + ray[0] * distance, point[1] + ray[1] * distance, point[2] + ray[2] * distance]
    for (const solid of solidsAt(room, point))
      if (enterBox(point, end, solid) !== undefined) return averages[room]! * 0.16
    const chart = lookUp.get(room * 6 + axis * 2 + (ray[axis]! > 0 ? 1 : 0))!
    const [u, v] = plane(axis)
    const share = (each: number, count: number) =>
      Math.min(count - 1, Math.max(0, Math.round((end[each]! - box[each]!) / (box[each + 3]! - box[each]!) * (count - 1))))
    const texel = ((chart.y + share(v, chart.rows)) * mapWidth + chart.x + share(u, chart.columns)) * 2
    return (texels[texel]! + texels[texel + 1]!) * wallReflectance
  }
  const bouncedLight = (room: number, point: Vector, normal: Vector) => {
    let light = 0
    let weight = 0
    for (const ray of directions) {
      const facing = ray[0] * normal[0] + ray[1] * normal[1] + ray[2] * normal[2]
      if (facing <= 0.02) continue
      weight += facing
      light += facing * lightFrom(room, point, ray)
    }
    return light / weight
  }

  // Bounced light is smooth, so a coarse grid is enough. Filling it in between is far cheaper than tracing it.
  for (let bounce = 0; bounce < bounces; bounce += 1) {
    const results = charts.map(chart => {
      const columns = Math.ceil(chart.columns / texelsPerMetre * coarsePerMetre) + 1
      const rows = Math.ceil(chart.rows / texelsPerMetre * coarsePerMetre) + 1
      const normal = normalOf(chart)
      const values = new Float32Array(columns * rows)
      for (let row = 0; row < rows; row += 1)
        for (let column = 0; column < columns; column += 1) {
          values[row * columns + column] =
            bouncedLight(chart.room, pointOn(chart, near(column, columns), near(row, rows)), normal)
        }
      return { chart, columns, rows, values }
    })
    for (const { chart, columns, rows, values } of results)
      for (let row = 0; row < chart.rows; row += 1)
        for (let column = 0; column < chart.columns; column += 1) {
          const across = column / (chart.columns - 1) * (columns - 1)
          const up = row / (chart.rows - 1) * (rows - 1)
          const left = Math.min(columns - 2, Math.floor(across))
          const low = Math.min(rows - 2, Math.floor(up))
          const value = (right: number, above: number) => values[(low + above) * columns + left + right]!
          const [shareX, shareY] = [across - left, up - low]
          texels[((chart.y + row) * mapWidth + chart.x + column) * 2 + 1] =
            (value(0, 0) * (1 - shareX) + value(1, 0) * shareX) * (1 - shareY)
            + (value(0, 1) * (1 - shareX) + value(1, 1) * shareX) * shareY
        }
  }

  const at = (room: number, point: Vector, normal: Vector): Light => {
    const lifted: Vector = [point[0] + normal[0] * 0.015, point[1] + normal[1] * 0.015, point[2] + normal[2] * 0.015]
    return [directLight(lifted, normal, tubes[room]!, solidsAt(room, lifted)), bouncedLight(room, lifted, normal)]
  }

  const size: [number, number] = [
    Math.max(...office.rooms.map(room => room.box[3])), Math.max(...office.rooms.map(room => room.box[5])),
  ]
  const [columns, rows] = [size[0] * probesPerMetre, size[1] * probesPerMetre]
  const probes = new Float32Array(columns * rows * 4)
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const point: Vector = [(column + 0.5) / probesPerMetre, 1.25, (row + 0.5) / probesPerMetre]
      const room = office.rooms.find(each => point[0] > each.box[0] && point[0] < each.box[3]
        && point[2] > each.box[2] && point[2] < each.box[5])
      if (!room) continue
      const total = (normal: Vector) => {
        const [direct, bounced] = at(room.index, point, normal)
        return direct + bounced
      }
      const sides = total([1, 0, 0]) + total([-1, 0, 0]) + total([0, 0, 1]) + total([0, 0, -1])
      probes.set([total([0, 1, 0]), sides / 4, total([0, -1, 0]), 1], (row * columns + column) * 4)
    }

  return {
    at,
    probes: { width: columns, height: rows, texels: probes, size },
    map: {
      width: mapWidth, height, texels,
      place(room, point, normal) {
        const axis = mainAxis(normal)
        const chart = lookUp.get(room * 6 + axis * 2 + (normal[axis]! < 0 ? 1 : 0))!
        const { box } = office.rooms[room]!
        const [u, v] = plane(axis)
        const across = (point[u]! - box[u]!) / (box[u + 3]! - box[u]!)
        const up = (point[v]! - box[v]!) / (box[v + 3]! - box[v]!)
        return [
          (chart.x + 0.5 + across * (chart.columns - 1)) / mapWidth,
          (chart.y + 0.5 + up * (chart.rows - 1)) / height,
        ]
      },
    },
  }
}

import plan from './building.json' with { type: 'json' }
import { Kit, type Turn } from './kit.ts'
import * as prop from './props.ts'
import { levelOf, sectorOf } from './shell.ts'

/** A light people can see. The bake lights the rooms from these and nothing else. */
export type Lamp = { x: number, y: number, z: number, width: number, depth: number, colour: number, power: number }

export const L = prop.looks
export const daylight = 0xe2f1dc, warm = 0xffc27a, amber = 0xff8f2a
export const lamps: Lamp[] = []

/** Where a piece of the plan stands. Furniture is drawn exactly where the rules block people. */
export function footprint(id: string) {
  const piece = plan.pieces.find(each => each.id === id)
  if (!piece) throw new Error(`The plan has no piece called ${id}.`)
  const [x0, y0, z0, x1, y1, z1] = piece.bounds as [number, number, number, number, number, number]
  const aside = levelOf(piece.region).x
  return {
    x: (x0 + x1) / 2 - aside, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0, height: y1 - y0,
    x0: x0 - aside, z0, x1: x1 - aside, z1,
  }
}

export const put = (k: Kit, id: string, turn: Turn = 0) => k.at(footprint(id).x, 0, footprint(id).z, turn)

export function tube(k: Kit, x: number, z: number, ceiling: number, turn: Turn, power = 1, drop = 0.2) {
  prop.strip(k.at(x, ceiling, z, turn), 2.4, drop)
  const across = turn % 2 ? 0.22 : 2.3, along = turn % 2 ? 2.3 : 0.22
  lamps.push({ x, y: k.floor + ceiling - drop - 0.05, z, width: across, depth: along, colour: daylight, power: 21 * power })
}
export const glow = (k: Kit, x: number, y: number, z: number, colour: number, power: number, size = 0.25) =>
  lamps.push({ x, y: k.floor + y, z, width: size, depth: size, colour, power })

/** A window behind a lowered steel shutter. A little dusk leaks round the slats. */
export function shutteredWindow(k: Kit, width: number, height: number) {
  const h = width / 2
  k.box(L.dusk, -h, 0, -0.02, h, height, -0.004)
  for (let y = 0.02; y < height - 0.05; y += 0.16) k.box(L.shutter, -h, y, -0.05, h, y + 0.125, -0.022)
  const bays = Math.max(1, Math.round(width / 1.4))
  for (let i = 0; i <= bays; i++) k.box(L.frame, -h + i * width / bays - 0.035, -0.04, -0.1, -h + i * width / bays + 0.035, height + 0.04, -0.003)
  for (const y of [-0.06, height]) k.box(L.frame, -h - 0.035, y, -0.11, h + 0.035, y + 0.06, -0.003)
}

export function column(k: Kit, id: string, height: number) {
  const f = footprint(id)
  put(k, id).box(L.concrete, -f.width / 2, 0, -f.depth / 2, f.width / 2, height - 0.002, f.depth / 2, 0.03)
  k.box(L.frame, -f.width / 2 - 0.015, 0, -f.depth / 2 - 0.015, f.width / 2 + 0.015, 0.12, f.depth / 2 + 0.015)
}

export function counter(k: Kit, id: string, body: prop.Material, top: prop.Material) {
  const f = footprint(id), w = f.width / 2, d = f.depth / 2, y = f.height
  put(k, id).box(L.frame, -w + 0.06, 0, -d + 0.06, w - 0.06, 0.1, d - 0.06)
  k.box(body, -w + 0.03, 0.1, -d + 0.03, w - 0.03, y - 0.05, d - 0.03, 0.012).box(top, -w, y - 0.05, -d, w, y, d, 0.012)
  const bays = Math.round(f.width / 1.2)
  for (let i = 1; i < bays; i++) for (const s of [-1, 1]) k.box(L.frame, -w + i * f.width / bays - 0.006, 0.12, s * (d - 0.03), -w + i * f.width / bays + 0.006, y - 0.07, s * (d - 0.026))
}

export function partition(k: Kit, id: string) {
  const f = footprint(id), isAcross = f.width > f.depth, h = Math.max(f.width, f.depth) / 2, d = Math.min(f.width, f.depth) / 2
  put(k, id, isAcross ? 0 : 1)
  k.box(L.taupe, -h + 0.03, 0.06, -d + 0.05, h - 0.03, 1.05, d - 0.05).box(L.frosted, -h + 0.03, 1.09, -0.02, h - 0.03, f.height - 0.06, 0.02)
  for (const y of [0, 1.05, f.height - 0.06]) k.box(L.steel, -h, y, -d + 0.03, h, y + (y ? 0.04 : 0.06), d - 0.03)
  const bays = Math.round(h * 2 / 1.45)
  for (let i = 0; i <= bays; i++) k.box(L.steel, -h + i * (2 * h - 0.06) / bays, 0, -d, -h + 0.06 + i * (2 * h - 0.06) / bays, f.height, d)
}

export function atCopier(k: Kit, room: string): Kit {
  const { at: [x, z], turn = 0 } = plan.copiers.find(copier => copier.room === room)!
  return k.at(x! - levelOf(sectorOf(room).region).x, 0, z!, turn as Turn)
}

/** Seats round a table, pushed in far enough that the table still says where people can walk. */
export function seats(k: Kit, id: string, along: readonly number[], tuck = 0.2, tint = L.taupe) {
  const table = footprint(id)
  for (const u of along) {
    prop.chair(k.at(table.x + u, 0, table.z0 + tuck, 2), tint)
    prop.chair(k.at(table.x + u, 0, table.z1 - tuck), tint)
  }
}

import plan from './ground-floor.json' with { type: 'json' }
import { beyond } from './beyond.ts'
import { Kit, type Turn } from './kit.ts'
import * as prop from './props.ts'

/** A light people can see. The bake lights the rooms from these and nothing else. */
export type Lamp = { x: number, y: number, z: number, width: number, depth: number, colour: number, power: number }

const L = prop.looks
const daylight = 0xe2f1dc, warm = 0xffc27a, amber = 0xff8f2a
export const lamps: Lamp[] = []

/** Where a piece of the plan stands. Furniture is drawn exactly where the rules block people. */
export function footprint(id: string) {
  const piece = plan.pieces.find(each => each.id === id)
  if (!piece) throw new Error(`The plan has no piece called ${id}.`)
  const [x0, y0, z0, x1, y1, z1] = piece.bounds as [number, number, number, number, number, number]
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0, height: y1 - y0, x0, z0, x1, z1 }
}

const put = (k: Kit, id: string, turn: Turn = 0) => k.at(footprint(id).x, 0, footprint(id).z, turn)

function tube(k: Kit, x: number, z: number, ceiling: number, turn: Turn, power = 1, drop = 0.2) {
  prop.strip(k.at(x, ceiling, z, turn), 2.4, drop)
  const across = turn % 2 ? 0.22 : 2.3, along = turn % 2 ? 2.3 : 0.22
  lamps.push({ x, y: ceiling - drop - 0.05, z, width: across, depth: along, colour: daylight, power: 21 * power })
}
const glow = (x: number, y: number, z: number, colour: number, power: number, size = 0.25) =>
  lamps.push({ x, y, z, width: size, depth: size, colour, power })

/** A window behind a lowered steel shutter. A little dusk leaks round the slats. */
function shutteredWindow(k: Kit, width: number, height: number) {
  const h = width / 2
  k.box(L.dusk, -h, 0, -0.02, h, height, -0.004)
  for (let y = 0.02; y < height - 0.05; y += 0.16) k.box(L.shutter, -h, y, -0.05, h, y + 0.125, -0.022)
  const bays = Math.max(1, Math.round(width / 1.4))
  for (let i = 0; i <= bays; i++) k.box(L.frame, -h + i * width / bays - 0.035, -0.04, -0.1, -h + i * width / bays + 0.035, height + 0.04, -0.003)
  for (const y of [-0.06, height]) k.box(L.frame, -h - 0.035, y, -0.11, h + 0.035, y + 0.06, -0.003)
}

function column(k: Kit, id: string, height: number) {
  const f = footprint(id)
  put(k, id).box(L.concrete, -f.width / 2, 0, -f.depth / 2, f.width / 2, height - 0.002, f.depth / 2, 0.03)
  k.box(L.frame, -f.width / 2 - 0.015, 0, -f.depth / 2 - 0.015, f.width / 2 + 0.015, 0.12, f.depth / 2 + 0.015)
}

function counter(k: Kit, id: string, body: prop.Material, top: prop.Material) {
  const f = footprint(id), w = f.width / 2, d = f.depth / 2, y = f.height
  put(k, id).box(L.frame, -w + 0.06, 0, -d + 0.06, w - 0.06, 0.1, d - 0.06)
  k.box(body, -w + 0.03, 0.1, -d + 0.03, w - 0.03, y - 0.05, d - 0.03, 0.012).box(top, -w, y - 0.05, -d, w, y, d, 0.012)
  const bays = Math.round(f.width / 1.2)
  for (let i = 1; i < bays; i++) for (const s of [-1, 1]) k.box(L.frame, -w + i * f.width / bays - 0.006, 0.12, s * (d - 0.03), -w + i * f.width / bays + 0.006, y - 0.07, s * (d - 0.026))
}

function partition(k: Kit, id: string) {
  const f = footprint(id), isAcross = f.width > f.depth, h = Math.max(f.width, f.depth) / 2, d = Math.min(f.width, f.depth) / 2
  put(k, id, isAcross ? 0 : 1)
  k.box(L.taupe, -h + 0.03, 0.06, -d + 0.05, h - 0.03, 1.05, d - 0.05).box(L.frosted, -h + 0.03, 1.09, -0.02, h - 0.03, f.height - 0.06, 0.02)
  for (const y of [0, 1.05, f.height - 0.06]) k.box(L.steel, -h, y, -d + 0.03, h, y + (y ? 0.04 : 0.06), d - 0.03)
  const bays = Math.round(h * 2 / 1.45)
  for (let i = 0; i <= bays; i++) k.box(L.steel, -h + i * (2 * h - 0.06) / bays, 0, -d, -h + 0.06 + i * (2 * h - 0.06) / bays, f.height, d)
}

function lobby() {
  const k = new Kit('G1'), top = 6
  for (let x = 2; x < 14; x += 2) k.at(x, top, 0).box(L.concreteDark, -0.13, -0.5, 0.002, 0.13, -0.002, 11.998)
  for (let z = 2; z < 12; z += 2) for (let x = 0; x < 14; x += 2) k.at(x, top, z).box(L.concreteDark, x ? 0.13 : 0.002, -0.4, -0.11, x === 12 ? 1.998 : 1.87, -0.002, 0.11)
  for (const x of [3, 7, 11]) for (const z of [3, 7]) tube(k, x, z, top, 0, 1.35, 1)
  tube(k, 5, 11, top, 0, 0.8, 1)
  column(k, 'column-a', top); column(k, 'column-b', top)

  counter(k, 'reception', L.brushed, L.brushed)
  const desk = footprint('reception')
  prop.monitor(k.at(6.6, desk.height, 5, 2)); prop.monitor(k.at(8.2, desk.height, 5, 2))
  prop.deskLamp(k.at(9.6, desk.height, 5.1)); glow(9.6, desk.height + 0.25, 5.1, warm, 2.6)
  prop.binders(k.at(5.2, desk.height, 5), 6); prop.papers(k.at(7.4, desk.height, 5.35))
  prop.chair(put(k, 'reception-chair-a', 2), L.charcoal); prop.chair(put(k, 'reception-chair-b', 2), L.charcoal)
  put(k, 'gate-post').box(L.brushed, -0.15, 0, -0.32, 0.15, 0.97, 0.32, 0.02).box(L.black, -0.13, 0.971, -0.3, 0.13, 0.995, 0.3).box(L.amber, -0.05, 0.996, -0.24, 0.05, 1.003, -0.14)
  put(k, 'gate')
  for (const s of [-1, 1]) k.tube(L.chrome, 0.026, [[s * 0.72, 0.26, 0], [s * 0.72, 0.81, 0], [s * 0.04, 0.81, 0], [s * 0.04, 0.26, 0], [s * 0.72, 0.26, 0]])

  // The main stair climbs east to a landing whose door is shuttered.
  const stair = footprint('main-stair'), steps = 19, rise = 0.18, run = stair.width / steps, half = stair.depth / 2
  k.at(stair.x0, 0, stair.z)
  for (let i = 0; i < steps; i++) {
    k.box(L.concrete, i * run, i * rise, -half, (i + 1) * run + 0.03, (i + 1) * rise, half)
    k.box(L.frame, i * run + 0.01, (i + 1) * rise, -half + 0.02, i * run + 0.05, (i + 1) * rise + 0.006, half - 0.02)
    if (i) k.box(L.concreteDark, i * run, 0, -half + 0.02, (i + 1) * run, i * rise - 0.001, half - 0.02)
  }
  const land = footprint('main-landing'), high = land.height, far = stair.width + land.width
  k.box(L.concrete, stair.width + 0.031, high - 0.3, -half, far, high, half).box(L.concreteDark, stair.width + 0.001, 0, -half + 0.02, far, high - 0.301, half - 0.02)
  for (const v of [-half + 0.06, half - 0.06]) {
    k.tube(L.chrome, 0.028, [[0.1, 0.18, v], [0.1, 1.1, v], [stair.width, high + 0.95, v], [far - 0.05, high + 0.95, v]])
    k.tube(L.chrome, 0.014, [[0.1, 0.7, v], [stair.width, high + 0.55, v], [far - 0.05, high + 0.55, v]], 6)
    for (let i = 3; i < steps; i += 4) k.tube(L.chrome, 0.018, [[(i + 0.5) * run, (i + 1) * rise, v], [(i + 0.5) * run, (i + 1) * rise + 0.93, v]], 6)
  }
  k.at(13.985, high, stair.z, 3); shutteredWindow(k, 1.25, 2.1); glow(13.5, high + 2.3, stair.z, amber, 2.5)

  // The main doors and the high windows are shuttered too. Nobody leaves that way.
  k.at(9.4, 0, 0.012, 2); shutteredWindow(k, 3.4, 2.6)
  k.at(9.4, 2.72, 0.02, 2).box(L.black, -0.6, 0, -0.06, 0.6, 0.24, 0).box(L.amber, -0.5, 0.09, -0.065, 0.5, 0.15, -0.0605)
  glow(9.4, 2.8, 0.35, amber, 3)
  k.at(9.4, 0, 0).box(L.charcoal, -1.7, 0.001, 0.25, 1.7, 0.012, 2.2)
  k.at(7.5, 3.5, 0.012, 2); shutteredWindow(k, 11.2, 1.7)
  k.at(6.5, 0, 8.6).box(L.taupe, -2.6, 0.001, -1.2, 2.6, 0.012, 1.2)

  // Nia wakes beside this one.
  partition(k, 'wake-partition')
  prop.sofa(put(k, 'lobby-sofa', 1), 2.4)
  prop.plant(put(k, 'lobby-plant-a'), true); prop.plant(put(k, 'lobby-plant-b'), true)
  prop.print(k.at(0.012, 1.4, 6.6, 1), 2.6, 1.9, 0); prop.print(k.at(13.988, 1.3, 5.6, 3), 1.5, 1.6, 1); prop.clock(k.at(5.9, 2.4, 0.012, 2))
  prop.extinguisher(k.at(13.988, 0, 4.6, 3)); prop.binBag(put(k, 'lobby-bin'))
  return k
}

function meeting() {
  const k = new Kit('G2'), top = 4
  for (const x of [16, 24]) for (const z of [2.6, 9.9]) tube(k, x, z, top, 0, 0.75)
  tube(k, 23.2, 6, top, 1, 0.75)
  const table = footprint('meeting-table')
  prop.meetingTable(put(k, 'meeting-table'), table.width, table.depth, table.height)
  // Pushed right in, so the table that blocks people is all there is to walk into.
  for (const u of [-0.95, 0, 0.95]) { prop.chair(k.at(table.x + u, 0, table.z0 + 0.3, 2)); prop.chair(k.at(table.x + u, 0, table.z1 - 0.3)) }
  k.at(table.x, 0, table.z).box(L.charcoal, -3.1, 0.001, -2, 3.1, 0.012, 2)
  prop.papers(k.at(18.1, table.height, 5.2)); prop.papers(k.at(20.3, table.height, 6, 2)); prop.papers(k.at(19.4, table.height, 5.1, 1))
  for (const u of [-1.1, 1.1]) { prop.drumPendant(k.at(table.x + u, top, table.z), 1.45); glow(table.x + u, top - 1.75, table.z, warm, 9, 0.6) }
  partition(k, 'meeting-partition')
  const cabinet = footprint('cabinet')
  put(k, 'cabinet', 1).box(L.walnut, -cabinet.depth / 2, 0, -cabinet.width / 2 + 0.02, cabinet.depth / 2, cabinet.height, cabinet.width / 2, 0.015)
  for (let i = 0; i < 4; i++) k.box(L.oak, -1.48 + i * 0.745, 0.06, -cabinet.width / 2, -1.48 + i * 0.745 + 0.725, cabinet.height - 0.04, -cabinet.width / 2 + 0.019).box(L.chrome, -0.83 + i * 0.745, 0.85, -cabinet.width / 2 - 0.02, -0.815 + i * 0.745, 1.05, -cabinet.width / 2 - 0.001)
  prop.binders(k.at(25, cabinet.height, 5.4, 1), 7)
  const side = footprint('credenza')
  put(k, 'credenza', 2).box(L.walnut, -side.width / 2, 0, -side.depth / 2, side.width / 2, side.height, side.depth / 2, 0.015)
  for (let i = 1; i < 4; i++) k.box(L.frame, -side.width / 2 + i * side.width / 4 - 0.004, 0.05, -side.depth / 2 - 0.004, -side.width / 2 + i * side.width / 4 + 0.004, side.height - 0.04, -side.depth / 2 - 0.0005)
  prop.deskLamp(k.at(15.8, side.height, 0.5)); glow(15.8, side.height + 0.25, 0.5, warm, 2.2)
  k.at(16.7, 1.25, 0.012, 2).box(L.black, -0.8, 0, -0.06, 0.8, 0.95, 0).box(L.screen, -0.77, 0.03, -0.066, 0.77, 0.92, -0.061)
  lookBeyond(k)
  prop.sofa(put(k, 'meeting-sofa'), 2)
  prop.plant(put(k, 'meeting-plant-a')); prop.plant(put(k, 'meeting-plant-b'))
  prop.print(k.at(18.5, 1.3, 11.988), 1.9, 1.3, 1); prop.print(k.at(14.012, 1.3, 5.4, 1), 1.6, 1.4, 0); prop.clock(k.at(25.988, 2.5, 9.6, 3))
  prop.servicePanel(k.at(25.988, 0, 1.2, 3))
  return k
}

/** The window that should face the street, and the corridor it shows instead. */
function lookBeyond(k: Kit) {
  const { x0, x1, ceiling, length, window } = beyond, middle = (x0 + x1) / 2, half = (x1 - x0) / 2
  prop.glazing(k.at(middle, 0, 0), window.x1 - window.x0, window.sill, window.top, 0.16)
  // The same bay again and again, much further than the building goes. The lights give out one by one.
  const bay = 4.2
  for (let i = 0; i * bay + 3 < length; i++) {
    const z = -2.6 - i * bay, isLit = i !== 3 && i < 6
    k.at(middle, ceiling, z, 1).box(L.cream, -0.62, -0.05, -0.16, 0.62, -0.002, 0.16)
    k.box(isLit ? L.tube : L.dusk, -0.56, -0.06, -0.11, 0.56, -0.051, 0.11)
    if (isLit) lamps.push({ x: middle, y: ceiling - 0.09, z, width: 0.22, depth: 1.12, colour: daylight, power: 6.5 - i * 0.5 })
    for (const [x, turn] of [[x0, 1], [x1, 3]] as const) {
      k.at(x, 0, z - 1.6, turn).box(L.frame, -0.53, 0.001, -0.05, 0.53, 2.16, -0.002).box(i % 3 === 1 ? L.steelDark : L.oak, -0.47, 0.01, -0.07, 0.47, 2.1, -0.051).box(L.chrome, 0.34, 1, -0.1, 0.4, 1.05, -0.071)
      if (i % 2 === 0) prop.print(k.at(x + (turn === 1 ? 0.012 : -0.012), 1.25, z + 0.7, turn), 0.8, 1, i / 2)
    }
  }
  // At the far end, the light over a door is on.
  k.at(middle, 0, -length, 2).box(L.frame, -0.6, 0.001, -0.06, 0.6, 2.2, -0.002).box(L.steelDark, -0.53, 0.01, -0.08, 0.53, 2.13, -0.061)
  k.box(L.amber, -0.16, 2.34, -0.12, 0.16, 2.46, -0.002)
  glow(middle, 2.3, 0.45 - length, amber, 7)
  for (const x of [-1, 1]) k.at(middle + x * half, 0, -length / 2, x < 0 ? 1 : 3).box(L.frame, -length / 2, 0, -0.02, length / 2, 0.11, -0.002)
}

function admin() {
  const k = new Kit('G3'), top = 4
  for (const x of [3, 8]) for (const z of [14.6, 20.4]) tube(k, x, z, top, 0, 0.85)
  tube(k, 12.4, 16, top, 1, 0.7); tube(k, 12, 21.4, top, 0, 0.45)
  counter(k, 'counter', L.oak, L.walnut)
  const desk = footprint('counter'), y = desk.height
  prop.monitor(k.at(3.6, y, 17, 2)); prop.monitor(k.at(7.7, y, 17, 2)); prop.binders(k.at(4.4, y, 17), 5); prop.papers(k.at(6.3, y, 16.9)); prop.papers(k.at(8.5, y, 17.1, 1))
  prop.deskLamp(k.at(5.6, y, 17.1)); glow(5.6, y + 0.25, 17.1, warm, 2.8)
  prop.chair(put(k, 'admin-chair-a'), L.charcoal); prop.chair(put(k, 'admin-chair-b'), L.charcoal)
  partition(k, 'partition')
  prop.cabinet(put(k, 'files-south'), 7); prop.cabinet(put(k, 'files-west', 1), 5)
  prop.papers(k.at(5, 1.32, 23.5)); prop.binders(k.at(6.2, 1.32, 23.55), 8)
  for (const u of [-0.9, -0.3, 0.3, 0.9]) prop.chair(k.at(footprint('waiting-seats').x + u, 0, 12.6, 2))
  prop.plant(put(k, 'admin-plant-a')); prop.plant(put(k, 'admin-plant-b'), true)
  prop.noticeBoard(k.at(10.9, 1.2, 12.012, 2), 2.4); prop.noticeBoard(k.at(0.012, 1.2, 15.4, 1), 2)
  prop.print(k.at(10.2, 1.3, 23.988), 2, 1.4, 0); prop.clock(k.at(5.6, 2.5, 23.988)); prop.extinguisher(k.at(5.7, 0, 12.012, 2)); prop.binBag(put(k, 'admin-bin')); prop.grille(k.at(0.012, 0, 22.8, 1))
  k.at(7.8, 1.5, 12.012, 2).box(L.black, -0.9, 0, -0.03, 0.9, 0.5, 0)
  for (let i = 0; i < 4; i++) k.box(L.cream, -0.8, 0.09 + i * 0.09, -0.034, 0.3 + 0.12 * (i % 3), 0.12 + i * 0.09, -0.0305)
  return k
}

function mailroom() {
  const k = new Kit('G4'), top = 4
  for (const [x, z, power] of [[16, 13.7, 0.8], [23, 14.4, 0.85], [19.2, 18, 0.8], [24.4, 19.4, 0.9], [16.2, 21.6, 0.5]] as const) tube(k, x, z, top, x === 19.2 ? 1 : 0, power)
  for (const [i, id] of ['shelf-a', 'shelf-b'].entries()) { const f = footprint(id); prop.rack(put(k, id, 1), f.depth, 1 + i * 3, f.width, f.height) }
  const table = footprint('staging-table'), h = table.depth / 2, d = table.width / 2, y = table.height
  put(k, 'staging-table', 1).box(L.steel, -h, y - 0.06, -d, h, y, d, 0.01).box(L.steelDark, -h + 0.1, 0.3, -d + 0.08, h - 0.1, 0.34, d - 0.08)
  for (const u of [-h + 0.06, h - 0.06]) for (const v of [-d + 0.06, d - 0.06]) k.box(L.steelDark, u - 0.03, 0, v - 0.03, u + 0.03, y - 0.06, v + 0.03)
  k.within(-0.9, y, 0, () => prop.carton(k)).within(0.7, y, 0.2, () => prop.carton(k, 0.55, 0.22, 0.4, L.cream)).within(0, y, -0.3, () => prop.papers(k)).within(-0.85, y + 0.3, 0.02, () => prop.carton(k, 0.3, 0.18, 0.26, L.cream))
  for (const u of [-0.9, -0.1, 0.8]) k.within(u, 0.34, 0, () => prop.carton(k, 0.5, 0.34, 0.42))
  prop.pigeonholes(put(k, 'pigeonholes', 2), footprint('pigeonholes').width - 0.04)
  prop.handcart(put(k, 'handcart')); k.within(0, 0.2, -0.05, () => prop.carton(k, 0.6, 0.4, 0.8))
  prop.copier(k.at(19.25, 0, 23.4))
  // The service stair goes down behind a locked cage.
  const cage = footprint('service-stair'), w = cage.width / 2, v = cage.depth / 2
  put(k, 'service-stair').box(L.rubber, -w + 0.02, 0.001, -v + 0.04, w - 0.02, 0.012, v)
  for (let i = 0; i < 5; i++) k.box(L.concreteDark, -w + 0.3 + i * 0.45, 0.013, -v + 0.35, -w + 0.7 + i * 0.45, 0.8 - i * 0.16, v - 0.1)
  for (let i = 0; i <= 18; i++) k.box(L.frame, -w + i * (2 * w - 0.03) / 18, 0, -v, -w + 0.03 + i * (2 * w - 0.03) / 18, cage.height, -v + 0.03)
  for (let i = 1; i <= 10; i++) for (const s of [-1, 1]) k.box(L.frame, s > 0 ? w - 0.03 : -w, 0, -v + i * (2 * v - 0.03) / 10, s > 0 ? w : -w + 0.03, cage.height, -v + 0.03 + i * (2 * v - 0.03) / 10)
  for (const at of [0.08, 1.05, cage.height - 0.06]) k.box(L.steelDark, -w, at, -v - 0.012, w, at + 0.06, -v + 0.042).box(L.steelDark, -w - 0.01, at, -v + 0.043, -w + 0.04, at + 0.06, v).box(L.steelDark, w - 0.04, at, -v + 0.043, w + 0.01, at + 0.06, v)
  k.box(L.label, -0.35, 1.3, -v - 0.02, 0.35, 1.6, -v - 0.013).box(L.paper, -0.28, 1.43, -v - 0.024, 0.28, 1.47, -v - 0.0205)
  glow(cage.x, 2.7, 23.6, amber, 5); k.at(cage.x, 2.65, 23.988).box(L.black, -0.3, 0, -0.08, 0.3, 0.16, 0).box(L.amber, -0.22, 0.04, -0.09, 0.22, 0.12, -0.0805)
  // Receiving door
  k.at(25.988, 0, 14.6, 3); shutteredWindow(k, 3, 2.8)
  k.at(24.9, 0, 14.6).box(L.amberPaper, -0.05, 0.001, -1.5, 0.05, 0.005, 1.5)
  k.at(0, top, 0).tube(L.steelDark, 0.06, [[14.05, -0.35, 13.1], [25.95, -0.35, 13.1]]).tube(L.label, 0.045, [[14.05, -0.35, 13.35], [25.95, -0.35, 13.35]]).tube(L.steelDark, 0.09, [[14.05, -0.35, 22.9], [25.95, -0.35, 22.9]])
  prop.noticeBoard(k.at(20.3, 1.2, 12.012, 2), 1.8); prop.extinguisher(k.at(24.6, 0, 12.012, 2))
  prop.servicePanel(k.at(14.8, 0, 23.988))
  return k
}

const kits = [lobby(), meeting(), admin(), mailroom()]

/** One colour for each room, on its doors and in a line on its walls. None of them is a warning colour. */
const accents: Record<string, string> = { G1: '#3f7a84', G2: '#7d4a63', G3: '#5d8268', G4: '#a5674a' }
for (const { a, b, height, from, to } of plan.portals) {
  const isAcross = a[1] === b[1]
  const cornerOf = (room: string) => plan.sectors.find(({ id }) => id === room)!.loop[0]![isAcross ? 1 : 0]!
  const [low, high] = [from, to].toSorted((one, other) => cornerOf(one) - cornerOf(other)).map(room => accents[room]!) as [string, string]
  prop.doorway(kits[0]!.at((a[0]! + b[0]!) / 2, 0, (a[1]! + b[1]!) / 2, isAcross ? 0 : 1), 2, height, isAcross ? [high, low] : [low, high])
}
for (const { a, b, sill, height } of plan.windows) {
  const isAcross = a[1] === b[1]
  prop.glazing(kits[0]!.at((a[0]! + b[0]!) / 2, 0, (a[1]! + b[1]!) / 2, isAcross ? 0 : 1), Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!), sill, sill + height)
}
for (const [index, { id, loop }] of plan.sectors.entries()) {
  prop.skirtRoom(kits[index]!, loop as [number, number][], plan.portals)
  prop.paintLine(kits[index]!, loop as [number, number][], plan.portals, accents[id]!)
}

/** The blueprint catalogue EnvironmentBuilder compiles into detailed meshes. */
export const catalogue = {
  version: 1,
  groups: kits.map(k => ({
    op: 'group', id: `${k.room}-props`, sector: k.room, layer: 0, role: 'inside', finish: 'concrete', tint: '#8f8f88', body: k.nodes,
  })),
}

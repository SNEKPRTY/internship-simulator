import { footprint, glow, L, partition, put, seats, tube, warm, amber } from './fittings.ts'
import { Kit } from './kit.ts'
import * as prop from './props.ts'
import { sectorOf } from './shell.ts'

const floor = sectorOf('B1').floor, top = sectorOf('B1').ceiling - floor

/** Pipes and a duct along the ceiling, [from, to] in the building's x and z. */
function pipes(k: Kit, runs: readonly (readonly [number, number, number, number, 'water' | 'steam' | 'air'])[]) {
  for (const [x0, z0, x1, z1, kind] of runs) {
    k.at(0, 0, 0)
    if (kind === 'air') k.box(L.steel, Math.min(x0, x1) - (x0 === x1 ? 0.25 : 0), top - 0.42, Math.min(z0, z1) - (z0 === z1 ? 0.25 : 0), Math.max(x0, x1) + (x0 === x1 ? 0.25 : 0), top - 0.08, Math.max(z0, z1) + (z0 === z1 ? 0.25 : 0))
    else k.tube(kind === 'steam' ? L.label : L.steelDark, kind === 'steam' ? 0.055 : 0.07, [[x0, top - 0.24, z0], [x1, top - 0.24, z1]], 9)
  }
}

/** Yellow lines that keep a way clear. */
const line = (k: Kit, x0: number, z0: number, x1: number, z1: number) =>
  k.at(0, 0, 0).box(L.amberPaper, Math.min(x0, x1) - 0.04, 0.001, Math.min(z0, z1) - 0.04, Math.max(x0, x1) + 0.04, 0.005, Math.max(z0, z1) + 0.04)

export function records() {
  const k = new Kit('B1', floor)
  for (const [x, z, power] of [[8.2, 0.75, 0.6], [8.2, 3.1, 0.75], [8.4, 5.9, 0.75], [2.4, 5, 0.7], [9.4, 9, 0.7], [3, 10.8, 0.6]] as const) tube(k, x, z, top, 0, power, 0.15)
  for (const [i, id] of ['records-a', 'records-b', 'records-c'].entries()) { const f = footprint(id); prop.rack(put(k, id), f.width, i * 2 + 1, f.depth - 0.06, f.height) }
  const desk = footprint('records-desk')
  put(k, 'records-desk', 1).box(L.oak, -desk.depth / 2, desk.height - 0.05, -desk.width / 2, desk.depth / 2, desk.height, desk.width / 2, 0.01).box(L.steelDark, -desk.depth / 2 + 0.05, 0, -desk.width / 2 + 0.05, desk.depth / 2 - 0.05, desk.height - 0.051, desk.width / 2 - 0.1)
  prop.deskLamp(k.at(desk.x, desk.height, desk.z0 + 0.35)); glow(k, desk.x, desk.height + 0.25, desk.z0 + 0.35, warm, 2.8)
  prop.papers(k.at(desk.x, desk.height, desk.z + 0.1, 1)); prop.binders(k.at(desk.x, desk.height, desk.z1 - 0.55, 1), 5)
  prop.cabinet(put(k, 'records-files', 1), 4)
  pipes(k, [[0.05, 8.5, 13.95, 8.5, 'air'], [0.05, 9.4, 13.95, 9.4, 'water'], [0.05, 9.65, 13.95, 9.65, 'steam']])
  prop.noticeBoard(k.at(0.012, 1.1, 2, 1), 1.8); prop.extinguisher(k.at(13.988, 0, 8, 3)); prop.clock(k.at(13.988, 2.3, 3.4, 3)); prop.grille(k.at(6, 0, 0.012, 2))
  return k
}

export function utility() {
  const k = new Kit('B2', floor)
  for (const [x, z, power] of [[18.4, 3.4, 0.7], [23.6, 3.2, 0.7], [20.7, 7.2, 0.75], [20.4, 10.4, 0.6]] as const) tube(k, x, z, top, 0, power, 0.15)
  const heat = footprint('boiler'), gear = footprint('switchgear'), pump = footprint('pumps'), wall = footprint('duct-wall')
  prop.boiler(put(k, 'boiler'), heat.width, heat.height); glow(k, heat.x, 0.95, heat.z0 - 0.12, amber, 2)
  prop.switchgear(put(k, 'switchgear', 2), gear.width, gear.depth, gear.height)
  prop.pumps(put(k, 'pumps'), pump.width, pump.depth, pump.height)
  const w = wall.width / 2
  put(k, 'duct-wall').box(L.concrete, -w, 0, -0.15, w, wall.height, 0.15).box(L.steel, -w + 0.4, 0.3, -0.18, w - 0.4, 0.34, -0.151)
  for (let i = 0; i < 5; i++) k.box(L.steelDark, -w + 0.5 + i * 1.3, 1.5, 0.151, -w + 1.3 + i * 1.3, 2.1, 0.18).box(L.black, -w + 0.55 + i * 1.3, 1.55, 0.1805, -w + 1.25 + i * 1.3, 2.05, 0.184)
  pipes(k, [[14.05, 6.6, 25.95, 6.6, 'air'], [16.2, 1.8, 25.95, 1.8, 'steam'], [14.05, 3.6, 25.95, 3.6, 'water'], [24.9, 0.05, 24.9, 11.95, 'water'], [14.05, 10.9, 25.95, 10.9, 'steam']])
  line(k, 14.6, 4.3, 14.6, 9.6); line(k, 14.6, 9.6, 24.8, 9.6); line(k, 18.6, 3.8, 23.2, 3.8)
  prop.servicePanel(k.at(25.988, 0, 1.6, 3)); prop.extinguisher(k.at(14.012, 0, 8, 1)); prop.grille(k.at(25.988, 0, 8.8, 3))
  k.at(25.988, 1.3, 4.6, 3).box(L.amberPaper, -0.3, 0, -0.012, 0.3, 0.5, 0).box(L.black, -0.05, 0.12, -0.016, 0.05, 0.4, -0.0125)
  return k
}

export function lockerRoom() {
  const k = new Kit('B3', floor)
  for (const [x, z, power] of [[3, 13.6, 0.65], [9, 13.8, 0.65], [7.6, 17.8, 0.9], [2.4, 20, 0.8], [8.6, 21.8, 0.85]] as const) tube(k, x, z, top, 0, power, 0.15)
  for (const id of ['lockers-a', 'lockers-b']) { const f = footprint(id); prop.lockers(put(k, id), f.width, f.depth, f.height, L.cream) }
  const seat = footprint('locker-bench'), couch = footprint('aid-couch'), aid = footprint('aid-cabinet'), basins = footprint('sinks')
  prop.bench(put(k, 'locker-bench'), seat.width, seat.depth, seat.height)
  prop.couch(put(k, 'aid-couch'), couch.width, couch.depth, couch.height)
  prop.firstAidCabinet(put(k, 'aid-cabinet', 1), aid.depth, aid.width, aid.height)
  prop.sinks(put(k, 'sinks'), basins.width, basins.depth, basins.height)
  pipes(k, [[13.2, 12.05, 13.2, 23.95, 'water'], [0.05, 23.5, 13.95, 23.5, 'water']])
  k.at(0.012, 1.4, 19.4, 1).box(L.paper, -0.35, 0, -0.02, 0.35, 0.7, 0).box(L.label, -0.07, 0.12, -0.024, 0.07, 0.58, -0.0205).box(L.label, -0.23, 0.28, -0.0245, -0.071, 0.42, -0.0205).box(L.label, 0.071, 0.28, -0.0245, 0.23, 0.42, -0.0205)
  prop.noticeBoard(k.at(10.2, 1.1, 12.012, 2), 1.8); prop.clock(k.at(13.988, 2.3, 19, 3)); prop.extinguisher(k.at(13.988, 0, 20.6, 3))
  return k
}

export function stockroom() {
  const k = new Kit('B4', floor)
  for (const [x, z, power] of [[16.4, 13.4, 0.7], [22.8, 13.1, 0.65], [21.6, 16, 0.8], [21.2, 19, 0.8], [15.8, 18.6, 0.75], [16, 23, 0.5], [22.4, 21.6, 0.6]] as const) tube(k, x, z, top, 0, power, 0.15)
  for (const [i, id] of ['stock-a', 'stock-b', 'stock-c'].entries()) { const f = footprint(id); prop.rack(put(k, id), f.width, 3 + i * 2, f.depth - 0.06, f.height) }
  const load = footprint('stock-pallet')
  prop.pallet(put(k, 'stock-pallet'), load.width, load.height)
  pipes(k, [[14.05, 21.7, 25.95, 21.7, 'air'], [14.05, 12.5, 25.95, 12.5, 'steam'], [17.9, 12.05, 17.9, 21.4, 'water']])
  line(k, 14.4, 16.8, 14.4, 19.8); line(k, 16.6, 12.6, 16.6, 22); line(k, 19.4, 12.6, 19.4, 13.6)
  prop.servicePanel(k.at(25.988, 0, 19.2, 3)); prop.noticeBoard(k.at(14.012, 1.1, 18.4, 1), 1.8); prop.extinguisher(k.at(25.988, 0, 16.4, 3)); prop.grille(k.at(25.988, 0, 21.4, 3))
  return k
}

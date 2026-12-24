import { sameRoom } from './beyond.ts'
import { atCopier, column, daylight, footprint, glow, L, lamps, partition, put, seats, tube, warm } from './fittings.ts'
import { Kit } from './kit.ts'
import * as prop from './props.ts'
import { sectorOf, overLobby } from './shell.ts'
import { fence } from './stairs.ts'

const floor = sectorOf('U1').floor

/** The open office is a gallery. Its south side looks down into the lobby. */
export function openOffice() {
  const k = new Kit('U1', floor), top = overLobby.ceiling - floor, edge = overLobby.z1
  for (let x = 2; x < 14; x += 2) k.at(x, top, 0).box(L.concreteDark, -0.13, -0.5, edge + 0.002, 0.13, -0.002, 11.998)
  for (const x of [3, 7, 11]) tube(k, x, 7.4, top, 0, 0.95, 0.75)
  tube(k, 3, 10.6, top, 0, 0.75, 0.75); tube(k, 11, 10.9, top, 0, 0.8, 0.75)
  fence(k, [0.02, edge + 0.04], [13.98, edge + 0.04])
  for (const id of ['cubicle-a', 'cubicle-b', 'cubicle-c']) {
    const f = footprint(id)
    prop.cubicle(put(k, id), f.width, f.depth, f.height, f.width > 2.5)
  }
  prop.cabinet(put(k, 'office-files', 1), 4); prop.binders(k.at(0.5, 1.32, 9.3, 1), 6)
  prop.plant(put(k, 'office-plant'), true)
  prop.print(k.at(0.012, 1.3, 7.4, 1), 2.2, 1.4, 1); prop.clock(k.at(13.988, 2.6, 9.8, 3)); prop.noticeBoard(k.at(13.988, 1.2, 10.6, 3), 1.8)
  prop.extinguisher(k.at(5.1, 0, 11.988))
  return k
}

export function copyRoom() {
  const k = new Kit('U2', floor), top = 3
  for (const [x, z, power] of [[17, 8, 0.75], [20.7, 3.2, 0.9], [23.8, 8.6, 0.8], [19.6, 9.6, 0.6]] as const) tube(k, x, z, top, 0, power, 0.12)
  partition(k, 'copy-screen')
  const bench = footprint('copy-worktop'), island = footprint('copy-island'), shelf = footprint('copy-shelf'), paper = footprint('copy-paper')
  for (const [id, f] of [['copy-worktop', bench], ['copy-island', island]] as const) {
    const [w, d] = [f.width / 2, f.depth / 2]
    put(k, id).box(L.frame, -w + 0.05, 0, -d + 0.05, w - 0.05, 0.1, d - 0.05).box(L.oak, -w + 0.02, 0.1, -d + 0.02, w - 0.02, f.height - 0.05, d - 0.02).box(L.walnut, -w, f.height - 0.05, -d, w, f.height, d, 0.01)
  }
  // A guillotine, a stapler's worth of paper, and the job nobody came back for.
  k.at(island.x - 0.9, island.height, island.z).box(L.steelDark, -0.3, 0, -0.22, 0.3, 0.04, 0.22).box(L.cream, -0.28, 0.0405, -0.2, 0.28, 0.045, 0.2).tube(L.black, 0.018, [[-0.3, 0.06, 0.2], [-0.34, 0.16, -0.3]], 7)
  for (const [u, v] of [[0.2, -0.3], [0.75, 0.15], [1.3, -0.2]] as const) prop.papers(k.at(island.x + u, island.height, island.z + v))
  prop.binders(k.at(bench.x0 + 0.3, bench.height, bench.z, 2), 7); prop.papers(k.at(bench.x, bench.height, bench.z + 0.05)); prop.monitor(k.at(bench.x1 - 0.6, bench.height, bench.z, 2))
  prop.rack(put(k, 'copy-shelf', 1), shelf.depth, 2, shelf.width - 0.06, shelf.height)
  prop.pallet(put(k, 'copy-paper'), paper.width, paper.height)
  prop.plant(put(k, 'copy-plant'))
  prop.copier(atCopier(k, 'U2'))
  prop.noticeBoard(k.at(14.012, 1.2, 4, 1), 2.4); prop.print(k.at(21.4, 1.2, 11.988), 0.01 + 1.8, 1.2, 0)
  prop.servicePanel(k.at(25.988, 0, 2.4, 3)); prop.extinguisher(k.at(23.4, 0, 11.988)); prop.clock(k.at(16, 2.4, 0.012, 2))
  return k
}

export function breakRoom() {
  const k = new Kit('U3', floor), top = 3
  for (const [x, z, power] of [[16.4, 14.6, 0.55], [22.8, 14.4, 0.8], [23, 18.6, 0.7]] as const) tube(k, x, z, top, 1, power, 0.12)
  const units = footprint('kitchen'), cold = footprint('fridge'), machine = footprint('vending')
  prop.kitchen(put(k, 'kitchen', 3), units.depth, units.width, units.height)
  prop.fridge(put(k, 'fridge', 3), cold.depth, cold.width, cold.height)
  prop.vending(put(k, 'vending', 3), machine.depth, machine.width, machine.height); glow(k, machine.x0 - 0.35, 1.5, machine.z, daylight, 3)
  for (const id of ['cafe-a', 'cafe-b', 'cafe-c']) {
    const table = footprint(id)
    prop.cafeTable(put(k, id), table.width, table.height); seats(k, id, [0], 0.06, L.linen)
    prop.drumPendant(k.at(table.x, top, table.z), 0.75); glow(k, table.x, top - 1.05, table.z, warm, 5, 0.6)
  }
  prop.sofa(put(k, 'break-sofa'), 2); prop.plant(put(k, 'break-plant'))
  prop.noticeBoard(k.at(17.4, 1.15, 12.012, 2), 2.4); prop.print(k.at(22.4, 1.2, 22.29), 1.9, 1.2, 1); prop.clock(k.at(18.8, 2.4, 22.29)); prop.extinguisher(k.at(24.2, 0, 12.012, 2))
  return k
}

export function boardroom() {
  const k = new Kit('U4', floor), top = 3
  for (const [x, z, power] of [[2.6, 14, 0.6], [11.6, 14.4, 0.6], [2, 22, 0.45], [10.2, 21.6, 0.5]] as const) tube(k, x, z, top, 0, power, 0.12)
  boardTable(k, footprint('board-table').x, footprint('board-table').z)
  const table = footprint('board-table'), side = footprint('board-side')
  prop.papers(k.at(table.x - 2, table.height, table.z - 0.5)); prop.papers(k.at(table.x + 1, table.height, table.z + 0.4, 2))
  put(k, 'board-side').box(L.walnut, -side.width / 2, 0, -side.depth / 2, side.width / 2, side.height, side.depth / 2, 0.012)
  for (let i = 1; i < 6; i++) k.box(L.frame, -side.width / 2 + i * side.width / 6 - 0.004, 0.05, -side.depth / 2 - 0.004, -side.width / 2 + i * side.width / 6 + 0.004, side.height - 0.04, -side.depth / 2 - 0.0005)
  partition(k, 'board-screen'); column(k, 'board-column', top)
  prop.plant(put(k, 'board-plant-a')); prop.plant(put(k, 'board-plant-b'))
  k.at(0.012, 1.1, 16.6, 1).box(L.black, -1.1, 0, -0.06, 1.1, 1.25, 0).box(L.screen, -1.06, 0.04, -0.066, 1.06, 1.21, -0.061)
  prop.print(k.at(8.6, 1.2, 12.012, 2), 2, 1.3, 0); prop.servicePanel(k.at(0.012, 0, 21.6, 1)); prop.clock(k.at(13.988, 2.4, 17.6, 3))
  lookIntoItself(k)
  return k
}

function boardTable(k: Kit, x: number, z: number) {
  const { width, depth, height } = footprint('board-table')
  k.at(x, 0, z).box(L.charcoal, -width / 2 - 1.1, 0.001, -depth / 2 - 1.1, width / 2 + 1.1, 0.012, depth / 2 + 1.1)
  prop.meetingTable(k.at(x, 0, z), width, depth, height)
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const u = -1.8 + i * 0.9
    prop.chair(k.at(x + u, 0, z + s * (depth / 2 - 0.2), s < 0 ? 2 : 0), L.charcoal)
  }
  for (const u of [-1.9, 0, 1.9]) { prop.drumPendant(k.at(x + u, 3, z), 0.85); glow(k, x + u, 1.85, z, warm, 7, 0.6) }
}

/** Through the shutter, the boardroom goes on: the same table, the same lamps, further than the building does. */
function lookIntoItself(k: Kit) {
  const { x0, x1, ceiling, length, bay, window } = sameRoom, middle = (window.x0 + window.x1) / 2
  prop.glazing(k.at(middle, 0, 24), window.x1 - window.x0, window.sill, window.top, 0.16)
  for (let i = 0; i * bay < length; i++) {
    const z = 24 + 4.8 + i * bay
    boardTable(k, middle, z)
    if (i < 3) {
      k.at(x1 - 1.6, ceiling, z - 2, 1).box(L.cream, -0.9, -0.07, -0.16, 0.9, -0.002, 0.16).box(L.tube, -0.84, -0.08, -0.11, 0.84, -0.071, 0.11)
      lamps.push({ x: x1 - 1.6, y: k.floor + ceiling - 0.11, z: z - 2, width: 0.22, depth: 1.6, colour: daylight, power: 8 - i * 2 })
    }
    // A wall with the same window in it closes each bay but shows the next.
    if (i) for (const [from, to, low, high] of [[x0, window.x0, 0, ceiling], [window.x1, x1, 0, ceiling], [window.x0, window.x1, 0, window.sill], [window.x0, window.x1, window.top, ceiling]] as const)
      k.at(0, 0, 24 + i * bay).box(L.cream, from + 0.002, low + 0.002, -0.08, to - 0.002, high - 0.002, 0.08)
    prop.plant(k.at(x1 - 0.7, 0, z + 2.6))
  }
}

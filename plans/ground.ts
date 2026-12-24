import { corridor } from './beyond.ts'
import {
  amber, atCopier, column, counter, daylight, footprint, glow, L, lamps, partition, put, shutteredWindow, tube, warm,
} from './fittings.ts'
import { Kit } from './kit.ts'
import * as prop from './props.ts'
import { overLobby } from './shell.ts'

export function lobby() {
  const k = new Kit('G1'), top = 4, high = overLobby.ceiling, edge = overLobby.z1
  // Deep beams cross the open space, with the lights hanging between them.
  for (let x = 2; x < 14; x += 2) k.at(x, high, 0).box(L.concreteDark, -0.13, -0.5, 0.002, 0.13, -0.002, edge - 0.002)
  k.at(0, high, 2.5).box(L.concreteDark, 0.002, -0.38, -0.11, 13.998, -0.002, 0.11)
  for (const x of [3, 7, 11]) tube(k, x, 2.5, high, 0, 2.6, 2.3)
  for (const [x, z] of [[2.4, 7], [7, 7.2], [11.8, 6.6]] as const) tube(k, x, z, top, 0, 0.95)
  tube(k, 3.4, 10.6, top, 0, 0.8)
  column(k, 'column-a', high); column(k, 'column-b', top)

  counter(k, 'reception', L.brushed, L.brushed)
  const desk = footprint('reception')
  prop.monitor(k.at(6.6, desk.height, 5, 2)); prop.monitor(k.at(8.2, desk.height, 5, 2))
  prop.deskLamp(k.at(9.6, desk.height, 5.1)); glow(k, 9.6, desk.height + 0.25, 5.1, warm, 2.6)
  prop.binders(k.at(5.2, desk.height, 5), 6); prop.papers(k.at(7.4, desk.height, 5.35))
  prop.chair(put(k, 'reception-chair-a', 2), L.charcoal); prop.chair(put(k, 'reception-chair-b', 2), L.charcoal)
  put(k, 'gate-post').box(L.brushed, -0.15, 0, -0.32, 0.15, 0.97, 0.32, 0.02).box(L.black, -0.13, 0.971, -0.3, 0.13, 0.995, 0.3).box(L.amber, -0.05, 0.996, -0.24, 0.05, 1.003, -0.14)
  put(k, 'gate')
  for (const s of [-1, 1]) k.tube(L.chrome, 0.026, [[s * 0.72, 0.26, 0], [s * 0.72, 0.81, 0], [s * 0.04, 0.81, 0], [s * 0.04, 0.26, 0], [s * 0.72, 0.26, 0]])

  // The main doors and the high windows are shuttered too. Nobody leaves that way.
  k.at(9.4, 0, 0.012, 2); shutteredWindow(k, 3.4, 2.6)
  k.at(9.4, 2.72, 0.02, 2).box(L.black, -0.6, 0, -0.06, 0.6, 0.24, 0).box(L.amber, -0.5, 0.09, -0.065, 0.5, 0.15, -0.0605)
  glow(k, 9.4, 2.8, 0.35, amber, 3)
  k.at(9.4, 0, 0).box(L.charcoal, -1.7, 0.001, 0.25, 1.7, 0.012, 2.2)
  k.at(7.5, 4.5, 0.012, 2); shutteredWindow(k, 11.2, 2.4)
  k.at(6.5, 0, 8.6).box(L.taupe, -2.6, 0.001, -1.2, 2.6, 0.012, 1.2)

  // Nia wakes beside this one.
  partition(k, 'wake-partition')
  prop.sofa(put(k, 'lobby-sofa', 1), 2.4)
  prop.plant(put(k, 'lobby-plant-a'), true); prop.plant(put(k, 'lobby-plant-b'), true)
  prop.print(k.at(0.012, 1.4, 6.6, 1), 2.6, 1.9, 0); prop.print(k.at(13.988, 1.3, 5.6, 3), 1.5, 1.6, 1); prop.clock(k.at(5.9, 2.4, 0.012, 2))
  prop.extinguisher(k.at(13.988, 0, 4.6, 3)); prop.binBag(put(k, 'lobby-bin'))
  return k
}

export function meeting() {
  const k = new Kit('G2'), top = 4
  for (const x of [16, 24]) for (const z of [2.6, 9.9]) tube(k, x, z, top, 0, 0.75)
  tube(k, 23.2, 6, top, 1, 0.75)
  const table = footprint('meeting-table')
  prop.meetingTable(put(k, 'meeting-table'), table.width, table.depth, table.height)
  // Pushed right in, so the table that blocks people is all there is to walk into.
  for (const u of [-0.95, 0, 0.95]) { prop.chair(k.at(table.x + u, 0, table.z0 + 0.3, 2)); prop.chair(k.at(table.x + u, 0, table.z1 - 0.3)) }
  k.at(table.x, 0, table.z).box(L.charcoal, -3.1, 0.001, -2, 3.1, 0.012, 2)
  prop.papers(k.at(18.1, table.height, 5.2)); prop.papers(k.at(20.3, table.height, 6, 2)); prop.papers(k.at(19.4, table.height, 5.1, 1))
  for (const u of [-1.1, 1.1]) { prop.drumPendant(k.at(table.x + u, top, table.z), 1.45); glow(k, table.x + u, top - 1.75, table.z, warm, 9, 0.6) }
  partition(k, 'meeting-partition')
  const cabinet = footprint('cabinet')
  put(k, 'cabinet', 1).box(L.walnut, -cabinet.depth / 2, 0, -cabinet.width / 2 + 0.02, cabinet.depth / 2, cabinet.height, cabinet.width / 2, 0.015)
  for (let i = 0; i < 4; i++) k.box(L.oak, -1.48 + i * 0.745, 0.06, -cabinet.width / 2, -1.48 + i * 0.745 + 0.725, cabinet.height - 0.04, -cabinet.width / 2 + 0.019).box(L.chrome, -0.83 + i * 0.745, 0.85, -cabinet.width / 2 - 0.02, -0.815 + i * 0.745, 1.05, -cabinet.width / 2 - 0.001)
  prop.binders(k.at(25, cabinet.height, 5.4, 1), 7)
  const side = footprint('credenza')
  put(k, 'credenza', 2).box(L.walnut, -side.width / 2, 0, -side.depth / 2, side.width / 2, side.height, side.depth / 2, 0.015)
  for (let i = 1; i < 4; i++) k.box(L.frame, -side.width / 2 + i * side.width / 4 - 0.004, 0.05, -side.depth / 2 - 0.004, -side.width / 2 + i * side.width / 4 + 0.004, side.height - 0.04, -side.depth / 2 - 0.0005)
  prop.deskLamp(k.at(15.8, side.height, 0.5)); glow(k, 15.8, side.height + 0.25, 0.5, warm, 2.2)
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
  const { x0, x1, ceiling, length, window } = corridor, middle = (x0 + x1) / 2, half = (x1 - x0) / 2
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
  glow(k, middle, 2.3, 0.45 - length, amber, 7)
  for (const x of [-1, 1]) k.at(middle + x * half, 0, -length / 2, x < 0 ? 1 : 3).box(L.frame, -length / 2, 0, -0.02, length / 2, 0.11, -0.002)
}

export function admin() {
  const k = new Kit('G3'), top = 4
  for (const x of [3, 8]) for (const z of [14.6, 20.4]) tube(k, x, z, top, 0, 0.85)
  tube(k, 12.4, 16, top, 1, 0.7); tube(k, 12, 21.4, top, 0, 0.45)
  counter(k, 'counter', L.oak, L.walnut)
  const desk = footprint('counter'), y = desk.height
  prop.monitor(k.at(3.6, y, 17, 2)); prop.monitor(k.at(7.7, y, 17, 2)); prop.binders(k.at(4.4, y, 17), 5); prop.papers(k.at(6.3, y, 16.9)); prop.papers(k.at(8.5, y, 17.1, 1))
  prop.deskLamp(k.at(5.6, y, 17.1)); glow(k, 5.6, y + 0.25, 17.1, warm, 2.8)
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

export function mailroom() {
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
  prop.copier(atCopier(k, 'G4'))
  // Receiving door
  k.at(25.988, 0, 14.6, 3); shutteredWindow(k, 3, 2.8)
  k.at(24.9, 0, 14.6).box(L.amberPaper, -0.05, 0.001, -1.5, 0.05, 0.005, 1.5)
  k.at(0, top, 0).tube(L.steelDark, 0.06, [[14.05, -0.35, 13.1], [25.95, -0.35, 13.1]]).tube(L.label, 0.045, [[14.05, -0.35, 13.35], [25.95, -0.35, 13.35]]).tube(L.steelDark, 0.09, [[14.05, -0.35, 22.15], [25.95, -0.35, 22.15]])
  prop.noticeBoard(k.at(20.3, 1.2, 12.012, 2), 1.8); prop.extinguisher(k.at(24.6, 0, 12.012, 2))
  prop.servicePanel(k.at(14.8, 0, 23.988))
  return k
}

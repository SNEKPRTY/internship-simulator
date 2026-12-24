import plan from './building.json' with { type: 'json' }
import { lockerRoom, records, stockroom, utility } from './basement.ts'
import { L } from './fittings.ts'
import { admin, lobby, mailroom, meeting } from './ground.ts'
import * as prop from './props.ts'
import { flights, gapsOn, outlineOf, overLobby, sectorOf } from './shell.ts'
import { drawStairs } from './stairs.ts'
import { boardroom, breakRoom, copyRoom, openOffice } from './upper.ts'

export { lamps, type Lamp } from './fittings.ts'

const kits = new Map([
  lobby(), meeting(), admin(), mailroom(), openOffice(), copyRoom(), breakRoom(), boardroom(), records(), utility(), lockerRoom(), stockroom(),
].map(kit => [kit.room, kit]))

/** One colour for each room, on its doors and on its walls. None of them is a warning colour. */
const accents: Record<string, string> = {
  G1: '#3f7a84', G2: '#7d4a63', G3: '#5d8268', G4: '#a5674a',
  U1: '#4a6a94', U2: '#6d8a94', U3: '#b08a58', U4: '#6b4b45',
  B1: '#4f7560', B2: '#4a6b5c', B3: '#5c8a80', B4: '#62784f',
}
for (const { id: region } of plan.levels)
  for (const { from, to, kind, a, b, sill, height } of gapsOn(region)) {
    const isAcross = a[1] === b[1]
    const kit = kits.get(from)!.at((a[0]! + b[0]!) / 2, 0, (a[1]! + b[1]!) / 2, isAcross ? 0 : 1)
    if (kind === 'window') prop.glazing(kit, Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!), sill, sill + height)
    else {
      const cornerOf = (room: string) => outlineOf(sectorOf(room))[0]![isAcross ? 1 : 0]
      const [low, high] = [from, to].toSorted((one, other) => cornerOf(one) - cornerOf(other)).map(room => accents[room]!) as [string, string]
      prop.doorway(kit, 2, height, isAcross ? [high, low] : [low, high])
    }
  }
drawStairs(kits)

/** Stretches of wall that a stair runs along, and the open side of the gallery. */
const bare = [
  ...flights.flatMap(({ x0, x1, z1, lower, higher }) => [lower, higher].map(({ id }) => ({ id, a: [x0, z1], b: [x1, z1] }))),
  { id: 'U1', a: [0.01, overLobby.z1], b: [overLobby.x1 - 0.01, overLobby.z1] },
]
for (const sector of plan.sectors) {
  const { id, region } = sector
  const loop = outlineOf(sector), kit = kits.get(id)!
  const gaps = [...gapsOn(region).filter(({ kind }) => kind !== 'window'), ...bare.filter(each => each.id === id)]
  prop.skirtRoom(kit, loop, gaps)
  // The design gives the basement a green band. Everywhere else the concrete stays bare.
  const paint = region === 'basement' ? prop.paintBand : prop.paintLine
  paint(kit, loop, gaps, accents[id] ?? L.taupe.tint)
}

/** The blueprint catalogue EnvironmentBuilder compiles into detailed meshes. */
export const catalogue = {
  version: 1,
  groups: [...kits.values()].map(k => ({
    op: 'group', id: `${k.room}-props`, sector: k.room, layer: 0, role: 'inside', finish: 'concrete', tint: '#8f8f88', body: k.nodes,
  })),
}

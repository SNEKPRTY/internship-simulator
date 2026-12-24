import type { Kit, Look } from './kit.ts'

const look = (finish: Look['finish'], tint: string, extra: Partial<Look> = {}): Look => ({ finish, tint, ...extra })
export const looks = {
  concrete: look('concrete', '#8f8f88'),
  concreteDark: look('concrete', '#6f706c'),
  steel: look('steel', '#9a9c9a'),
  brushed: look('shutter', '#7f827f'),
  steelDark: look('steel', '#4b504f'),
  chrome: look('chrome', '#c3c8c6'),
  frame: look('iron', '#2f3a38'),
  rubber: look('rubber', '#26282a'),
  black: look('enamel', '#24282b'),
  oak: look('wood', '#a98a62'),
  walnut: look('wood', '#6d5139'),
  linen: look('fabric', '#a59a88'),
  taupe: look('fabric', '#7b7268'),
  charcoal: look('fabric', '#3c4042'),
  paper: look('plaster', '#e6e1d3'),
  cream: look('enamel', '#d8d1bf'),
  carton: look('plaster', '#b39a74'),
  label: look('enamel', '#a8483a'),
  brassy: look('brass', '#a98444'),
  amberPaper: look('plaster', '#d9b46a'),
  soil: look('concrete', '#3b3029'),
  leaf: look('fabric', '#3f6b46'),
  leafLight: look('fabric', '#62895a'),
  glass: look('glass', '#9fc0bd', { opacity: 0.07 }),
  frosted: look('glass', '#c4d3ce', { opacity: 0.82 }),
  tube: look('emissive', '#eaf6e6', { emissive: 1 }),
  warm: look('emissive', '#ffd9a0', { emissive: 0.9 }),
  amber: look('emissive', '#ffa331', { emissive: 1 }),
  dusk: look('emissive', '#6f94a6', { emissive: 0.3 }),
  shutter: look('shutter', '#6b706e'),
  green: look('emissive', '#6fd08a', { emissive: 0.8 }),
  screen: look('emissive', '#5f8d92', { emissive: 0.35 }),
} satisfies Record<string, Look>
export type Material = Look
const L = looks

/** A hanging fluorescent fixture, length along u. The origin is on the ceiling. */
export function strip(k: Kit, length = 2.4, drop = 0.35) {
  const h = length / 2
  k.box(L.cream, -h, -drop, -0.16, h, -drop + 0.09, 0.16, 0.015)
  k.box(L.tube, -h + 0.05, -drop - 0.02, -0.11, h - 0.05, -drop - 0.001, 0.11)
  for (const u of [-h * 0.7, h * 0.7]) k.box(L.frame, u - 0.01, -drop + 0.09, -0.01, u + 0.01, 0, 0.01)
}

export function plant(k: Kit, square = false) {
  if (square) {
    k.box(L.concrete, -0.42, 0, -0.42, 0.42, 0.62, 0.42, 0.03)
    k.box(L.soil, -0.35, 0.621, -0.35, 0.35, 0.64, 0.35)
  } else {
    k.turned(L.concreteDark, 0, 0, 0, [[0, 0.2], [0.03, 0.24], [0.6, 0.3], [0.62, 0.29]], 16)
    k.turned(L.soil, 0, 0.621, 0, [[0, 0.25], [0.02, 0.25]], 12)
  }
  // Leaves climb in a golden-angle spiral, each folded along its rib so it reads from any side.
  const reach = square ? 0.62 : 0.48, count = square ? 22 : 17
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963, low = 1 - i / count, out = reach * (0.55 + 0.45 * low), y = 0.95 + 0.85 * (1 - low)
    const du = Math.cos(a), dv = Math.sin(a), wide = 0.09 + 0.05 * low
    const at = (along: number, side: number): [number, number] => [du * out * along + dv * wide * side, dv * out * along - du * wide * side]
    const style = i % 3 ? L.leaf : L.leafLight
    k.tube(L.leaf, 0.01, [[du * 0.03, 0.63, dv * 0.03], [du * 0.07, y - 0.12, dv * 0.07], [...at(0.3, 0)].flatMap((n, j) => j ? [y, n] : [n]) as [number, number, number]], 5)
    for (const [from, to, drop] of [[0.25, 0.55, 0], [0.5, 0.8, 0.045], [0.75, 1.02, 0.11]] as const) {
      const w0 = from < 0.4 ? 0.35 : from < 0.6 ? 1 : 0.8, w1 = to < 0.6 ? 1 : to < 0.9 ? 0.75 : 0.08
      k.prism(style, y - drop - 0.035, y - drop, [at(from, w0), at(to, w1), at(to, -w1), at(from, -w0)])
    }
  }
}

export function chair(k: Kit, tint: Look = L.taupe) {
  for (const [u, v] of [[0.27, 0], [-0.27, 0], [0, 0.27], [0, -0.27]] as const) {
    k.tube(L.chrome, 0.016, [[0, 0.09, 0], [u, 0.06, v]], 6)
    k.turned(L.rubber, u, 0, v, [[0, 0.025], [0.05, 0.025]], 8)
  }
  k.turned(L.chrome, 0, 0.08, 0, [[0, 0.03], [0.34, 0.025]], 10)
  k.box(tint, -0.25, 0.42, -0.25, 0.25, 0.5, 0.24, 0.025)
  k.box(tint, -0.23, 0.56, 0.2, 0.23, 1.0, 0.26, 0.02)
  k.box(L.steelDark, -0.03, 0.44, 0.24, 0.03, 0.75, 0.28)
  for (const s of [-1, 1]) k.tube(L.chrome, 0.013, [[s * 0.26, 0.46, 0.15], [s * 0.29, 0.66, 0.15], [s * 0.29, 0.66, -0.14]], 6)
}

export function monitor(k: Kit) {
  k.box(L.black, -0.12, 0, -0.08, 0.12, 0.015, 0.08)
  k.box(L.black, -0.025, 0.015, 0.0, 0.025, 0.2, 0.03)
  k.box(L.black, -0.27, 0.14, -0.035, 0.27, 0.48, 0.0, 0.008)
  k.box(L.screen, -0.25, 0.165, -0.04, 0.25, 0.46, -0.0355)
  k.box(L.steelDark, -0.21, 0, -0.33, 0.21, 0.02, -0.19)
}

export function deskLamp(k: Kit) {
  k.turned(L.brassy, 0, 0, 0, [[0, 0.09], [0.02, 0.085], [0.025, 0.015], [0.3, 0.012]], 14)
  k.turned(L.warm, 0, 0.27, 0, [[0, 0.17], [0.05, 0.15], [0.1, 0.07], [0.11, 0.02]], 16)
}

export function binders(k: Kit, count = 5) {
  for (let i = 0; i < count; i++) {
    const u = i * 0.075
    k.box(i % 4 === 3 ? L.label : i % 2 ? L.black : L.steelDark, u, 0, -0.13, u + 0.07, 0.3, 0.13)
    k.box(L.paper, u + 0.015, 0.16, -0.134, u + 0.055, 0.25, -0.1305)
  }
}

export function papers(k: Kit) {
  k.box(L.paper, -0.15, 0, -0.105, 0.15, 0.03, 0.105)
  k.box(L.paper, -0.13, 0.03, -0.12, 0.17, 0.05, 0.09)
}

export function carton(k: Kit, w = 0.42, h = 0.3, d = 0.34, tint: Look = L.carton) {
  k.box(tint, -w / 2, 0, -d / 2, w / 2, h * 0.76, d / 2)
  k.box(tint, -w / 2 - 0.012, h * 0.76, -d / 2 - 0.012, w / 2 + 0.012, h, d / 2 + 0.012)
  k.box(L.black, -0.05, h * 0.48, -d / 2 - 0.003, 0.05, h * 0.6, -d / 2 - 0.0005)
  k.box(L.paper, w * 0.18, h * 0.16, -d / 2 - 0.003, w * 0.42, h * 0.38, -d / 2 - 0.0005)
}

/** Steel racking with open shelves. The shelf contents decide how much of the view it blocks. */
export function rack(k: Kit, width: number, seed = 0, depth = 0.6, height = 2.2) {
  const h = width / 2, d = depth / 2
  const bays = Math.max(1, Math.round(width / 1.4))
  for (let b = 0; b <= bays; b++) {
    const u = -h + b * width / bays
    for (const v of [-d, d]) k.box(L.steel, u - 0.025, 0, v - 0.025, u + 0.025, height, v + 0.025)
    if (b === 0 || b === bays) for (const s of [-1, 1]) k.tube(L.steelDark, 0.01, [[u, 0.25, -d * s], [u, height - 0.15, d * s]], 5)
  }
  const levels = [0.14, 0.72, 1.3, height - 0.5]
  levels.forEach((y, level) => {
    k.box(L.steel, -h + 0.03, y - 0.04, -d + 0.03, h - 0.03, y, d - 0.03)
    const slots = Math.floor((width - 0.2) / 0.52)
    for (let i = 0; i < slots; i++) {
      const pick = (i * 5 + level * 3 + seed) % 7
      if (pick === 0) continue
      const u = -h + 0.1 + (i + 0.5) * (width - 0.2) / slots
      if (pick === 3) k.within(u - 0.2, y, 0, () => binders(k, 5))
      else k.within(u, y, 0, () => carton(k, 0.4 + 0.02 * (pick % 3), 0.26 + 0.05 * (pick % 4), 0.4, pick % 2 ? L.carton : L.cream))
    }
  })
}

export function meetingTable(k: Kit, width: number, depth: number, height: number) {
  const h = width / 2, d = depth / 2
  const under = height - 0.06
  k.box(L.oak, -h, under, -d, h, height, d, 0.015)
  for (const s of [-1, 1]) k.box(L.steelDark, s * (h - 0.75) - 0.09, 0, -d + 0.35, s * (h - 0.75) + 0.09, under, d - 0.35)
  // A closed modesty panel makes the table solid cover instead of a view between legs.
  k.box(L.walnut, -h + 0.55, 0.05, -0.03, h - 0.55, under, 0.03)
}

export function drumPendant(k: Kit, drop = 1.0) {
  k.tube(L.frame, 0.01, [[0, -drop, 0], [0, 0, 0]], 6)
  k.turned(L.linen, 0, -drop - 0.24, 0, [[0, 0.44], [0.24, 0.44]], 20)
  k.turned(L.warm, 0, -drop - 0.246, 0, [[0, 0.41], [0.005, 0.41]], 20)
}

/** An abstract print on a wall, facing the prop's front. */
export function print(k: Kit, width: number, height: number, variant = 0) {
  const h = width / 2
  k.box(L.frame, -h, 0, -0.04, h, height, 0)
  k.box(L.paper, -h + 0.05, 0.05, -0.045, h - 0.05, height - 0.05, -0.0405)
  const steps = 4
  for (let i = 0; i < steps; i++) {
    const w = (width - 0.1) / steps, u = -h + 0.05 + i * w
    const top = 0.05 + (height - 0.1) * (0.2 + 0.18 * (variant % 2 ? steps - 1 - i : i))
    k.box(i % 2 ? L.steelDark : L.taupe, u + 0.002, 0.052, -0.05, u + w - 0.002, top, -0.0455)
  }
}

export function sofa(k: Kit, width = 2) {
  const h = width / 2
  k.box(L.steelDark, -h + 0.05, 0, -0.32, h - 0.05, 0.12, 0.36)
  k.box(L.charcoal, -h, 0.12, -0.4, h, 0.44, 0.4, 0.04)
  k.box(L.charcoal, -h, 0.44, 0.18, h, 0.84, 0.4, 0.04)
  for (const s of [-1, 1]) k.box(L.charcoal, s > 0 ? h - 0.16 : -h, 0.44, -0.4, s > 0 ? h : -h + 0.16, 0.62, 0.18, 0.03)
  const seats = Math.round((width - 0.32) / 0.8), w = (width - 0.34) / seats
  for (let i = 0; i < seats; i++) k.box(L.taupe, -h + 0.17 + i * w + 0.01, 0.44, -0.39, -h + 0.17 + (i + 1) * w - 0.01, 0.53, 0.17, 0.02)
}

export function cabinet(k: Kit, count = 3) {
  for (let i = 0; i < count; i++) {
    const u = (i - count / 2) * 0.48
    k.box(L.steel, u + 0.004, 0, -0.3, u + 0.476, 1.32, 0.3, 0.01)
    for (let d = 0; d < 4; d++) {
      k.box(L.cream, u + 0.025, 0.05 + d * 0.315, -0.315, u + 0.455, 0.345 + d * 0.315, -0.301)
      k.box(L.chrome, u + 0.17, 0.25 + d * 0.315, -0.335, u + 0.31, 0.27 + d * 0.315, -0.316)
    }
  }
}

export function noticeBoard(k: Kit, width = 1.8) {
  const h = width / 2
  k.box(L.walnut, -h, 0, -0.035, h, 1.1, 0)
  k.box(L.linen, -h + 0.05, 0.05, -0.04, h - 0.05, 1.05, -0.0355)
  const n = Math.floor((width - 0.2) / 0.32)
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    if ((i * 3 + j) % 5 === 4) continue
    const u = -h + 0.14 + i * 0.32, y = 0.12 + j * 0.47 + 0.03 * ((i * 7 + j) % 3)
    k.box((i + j) % 4 === 1 ? L.amberPaper : L.paper, u, y, -0.045, u + 0.23, y + 0.32, -0.0405)
    k.box(L.steelDark, u + 0.03, y + 0.24, -0.047, u + 0.18, y + 0.265, -0.0455)
    for (let r = 0; r < 3; r++) k.box(L.taupe, u + 0.03, y + 0.17 - r * 0.045, -0.047, u + 0.2 - 0.03 * r, y + 0.18 - r * 0.045, -0.0455)
  }
}

export function handcart(k: Kit) {
  k.box(L.steelDark, -0.38, 0.16, -0.62, 0.38, 0.2, 0.55, 0.01)
  for (const u of [-0.3, 0.3]) for (const v of [-0.48, 0.42]) k.box(L.rubber, u - 0.025, 0, v - 0.07, u + 0.025, 0.14, v + 0.07, 0.02)
  k.tube(L.chrome, 0.018, [[-0.34, 0.2, 0.53], [-0.34, 1.0, 0.6], [0.34, 1.0, 0.6], [0.34, 0.2, 0.53]], 8)
}

/** Open mail pigeonholes against a wall. */
export function pigeonholes(k: Kit, width = 2.4) {
  const h = width / 2, cols = Math.round(width / 0.3)
  k.box(L.oak, -h, 0, -0.42, h, 0.86, 0.2)
  k.box(L.walnut, -h - 0.02, 0.86, -0.45, h + 0.02, 0.9, 0.2)
  k.box(L.walnut, -h, 0.9, 0.16, h, 2.0, 0.2)
  for (let c = 0; c <= cols; c++) k.box(L.oak, -h + c * width / cols - 0.01, 0.9, -0.12, -h + c * width / cols + 0.01, 2.0, 0.159)
  for (let r = 0; r <= 5; r++) k.box(L.oak, -h - 0.01, 0.9 + r * 0.22 - 0.008, -0.125, h + 0.01, 0.9 + r * 0.22 + 0.008, 0.158)
  for (let c = 0; c < cols; c++) for (let r = 0; r < 5; r++) {
    const n = (c * 5 + r * 3) % 7
    if (n < 3) continue
    const u = -h + (c + 0.5) * width / cols
    k.box(n === 5 ? L.amberPaper : L.paper, u - 0.11, 0.91 + r * 0.22, -0.09, u + 0.11, 0.91 + r * 0.22 + 0.025 * (n - 2), 0.14)
  }
}

/** A lined concrete doorway with an indicator slot on both faces. Each face is trimmed in the colour of the room ahead. Width runs along u, centred. */
export function doorway(k: Kit, width: number, height: number, [front, back]: readonly [string, string]) {
  const h = width / 2
  for (const s of [-1, 1]) k.box(L.concreteDark, s > 0 ? h : -h - 0.22, 0, -0.17, s > 0 ? h + 0.22 : -h, height + 0.22, 0.17, 0.015)
  k.box(L.concreteDark, -h, height, -0.169, h, height + 0.22, 0.169)
  for (const [side, tint] of [[-1, front], [1, back]] as const) {
    const paint = look('rubber', tint), [near, far] = [side * 0.171, side * 0.178]
    for (const s of [-1, 1]) k.box(paint, s * h, 0.11, near, s * (h + 0.05), height, far)
    k.box(paint, -h - 0.05, height + 0.001, near, h + 0.05, height + 0.05, far)
  }
  // The game lights this slot to show whether the door is open, closing or sealed.
  for (const v of [-1, 1]) k.box(L.frame, h + 0.07, 1.2, v * 0.172, h + 0.15, 2, v * 0.185)
}

export function clock(k: Kit) {
  k.box(L.frame, -0.2, -0.2, -0.035, 0.2, 0.2, 0, 0.015)
  k.box(L.paper, -0.17, -0.17, -0.04, 0.17, 0.17, -0.0355)
  k.box(L.black, -0.008, -0.01, -0.045, 0.008, 0.13, -0.0405).box(L.black, 0.009, -0.01, -0.045, 0.09, 0.008, -0.0405)
}

export function extinguisher(k: Kit) {
  k.turned(L.label, 0, 0.55, -0.1, [[0, 0.07], [0.02, 0.08], [0.42, 0.08], [0.48, 0.03], [0.52, 0.025]], 12)
  k.tube(L.black, 0.012, [[0, 1.06, -0.1], [0.09, 1.04, -0.1], [0.1, 0.72, -0.12]], 6)
  k.box(L.steelDark, -0.05, 0.6, -0.03, 0.05, 1, 0)
}

export function binBag(k: Kit) {
  k.turned(L.steelDark, 0, 0, 0, [[0, 0.13], [0.02, 0.14], [0.42, 0.17], [0.44, 0.16]], 14)
  k.turned(L.black, 0, 0.4405, 0, [[0, 0.15], [0.004, 0.15]], 14)
}

/** Clear panes in dark steel, seen from both sides. The origin is under the middle of the opening. */
export function glazing(k: Kit, width: number, sill: number, top: number, thickness = 0.2) {
  const h = width / 2, t = thickness / 2, bays = Math.max(1, Math.round(width / 1.1))
  k.box(L.steelDark, -h - 0.06, sill - 0.05, -t - 0.03, h + 0.06, sill + 0.03, t + 0.03, 0.01).box(L.frame, -h - 0.06, top - 0.05, -t, h + 0.06, top + 0.05, t)
  for (let i = 0; i <= bays; i++) k.box(L.frame, -h + i * width / bays - 0.03, sill + 0.031, -t, -h + i * width / bays + 0.03, top - 0.051, t)
  k.box(L.glass, -h, sill + 0.03, -0.006, h, top - 0.05, 0.006)
}

/** A flush service door. A hidden exit can open behind it, so every one looks ordinary. */
export function servicePanel(k: Kit) {
  k.box(L.steelDark, -0.55, 0.001, -0.03, 0.55, 2.15, 0).box(L.steel, -0.5, 0.04, -0.05, 0.5, 2.1, -0.031)
  k.box(L.chrome, 0.36, 1, -0.075, 0.42, 1.14, -0.051)
  for (let i = 0; i < 5; i++) k.box(L.frame, -0.3, 0.3 + i * 0.05, -0.054, 0.3, 0.32 + i * 0.05, -0.0505)
}

/** The office copier: 1 m wide, 0.8 m deep and tall enough to crouch behind. */
export function copier(k: Kit) {
  k.box(L.cream, -0.46, 0.06, -0.36, 0.3, 0.86, 0.38, 0.015)
  for (const u of [-0.38, 0.22]) for (const v of [-0.28, 0.3]) k.box(L.rubber, u - 0.03, 0, v - 0.03, u + 0.03, 0.06, v + 0.03)
  for (let i = 0; i < 4; i++) k.box(L.paper, -0.43, 0.1 + i * 0.13, -0.372, 0.27, 0.215 + i * 0.13, -0.361).box(L.steelDark, -0.17, 0.15 + i * 0.13, -0.378, 0.01, 0.175 + i * 0.13, -0.3725)
  k.box(L.black, -0.4, 0.68, -0.366, 0.24, 0.8, -0.3605).box(L.cream, -0.47, 0.861, -0.37, 0.31, 0.95, 0.39, 0.01)
  k.box(L.cream, -0.45, 0.951, -0.2, 0.2, 1.08, 0.36, 0.02).box(L.steelDark, -0.3, 1.081, -0.05, 0.15, 1.1, 0.3)
  k.box(L.black, 0.0, 0.951, -0.39, 0.3, 0.985, -0.21).box(L.screen, 0.02, 0.9855, -0.375, 0.17, 0.99, -0.225)
  k.box(L.green, 0.21, 0.9855, -0.33, 0.25, 0.992, -0.29).box(L.steelDark, 0.301, 0.5, -0.2, 0.49, 0.53, 0.25)
}

type Loop = readonly [number, number][]
type Gap = { a: number[], b: number[] }
/** Skirting round one room, broken wherever a doorway reaches the floor. */
export const skirtRoom = (k: Kit, loop: Loop, doors: readonly Gap[]) => runRound(k, loop, doors, L.frame, 0, 0.11, 0.02)

/** A thin painted line on the bare concrete. It runs below every window sill. */
export const paintLine = (k: Kit, loop: Loop, doors: readonly Gap[], tint: string) =>
  runRound(k, loop, doors, look('rubber', tint), 0.78, 0.84, 0.006)

function runRound(k: Kit, loop: Loop, doors: readonly Gap[], style: Look, low: number, high: number, depth: number) {
  const jamb = 0.23
  loop.forEach((from, index) => {
    const to = loop[(index + 1) % loop.length]!
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [dx, dz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const along = ([x, z]: number[]) => (x! - from[0]) * dx + (z! - from[1]) * dz
    const off = ([x, z]: number[]) => Math.abs((x! - from[0]) * dz - (z! - from[1]) * dx)
    const gaps = doors.filter(({ a, b }) => off(a) < 1e-6 && off(b) < 1e-6 && Math.min(along(a), along(b)) > 0 && Math.max(along(a), along(b)) < length)
      .map(({ a, b }) => [Math.min(along(a), along(b)) - jamb, Math.max(along(a), along(b)) + jamb] as const)
      .toSorted((left, right) => left[0] - right[0])
    // The room lies to the left of each edge, which is the prop's front after half a turn.
    const turn = dx > 0.5 ? 2 : dz > 0.5 ? 3 : dx < -0.5 ? 0 : 1
    // Clear of the strip on the next wall, so the two never share a corner.
    const inset = depth + 0.003
    let start = inset
    for (const [stop, next] of [...gaps, [length - inset, length] as const]) {
      if (stop > start) k.at(from[0] + dx * stop, 0, from[1] + dz * stop, turn).box(style, 0, low, -depth, stop - start, high, -0.002)
      start = next
    }
  })
}

/** A floor-level air grille, wide enough to crawl through. */
export function grille(k: Kit) {
  k.box(L.steelDark, -0.45, 0.13, -0.03, 0.45, 0.95, 0).box(L.black, -0.4, 0.18, -0.034, 0.4, 0.9, -0.0305)
  for (let i = 0; i < 9; i++) k.box(L.steel, -0.4, 0.2 + i * 0.078, -0.05, 0.4, 0.235 + i * 0.078, -0.0345)
}

/**
 * The corridor behind one meeting-suite window. The floor plan has the street there, so it cannot exist.
 * Only the picture knows about it: to the rules, this window is a wall.
 */
export const beyond = {
  room: 'G2', x0: 21.4, x1: 24.6, ceiling: 2.9, length: 34,
  window: { x0: 21.4, x1: 24.6, sill: 0.95, top: 2.85 },
} as const

/** What the builder needs on top of the plan: the corridor and the opening into it. */
export const beyondSector = {
  id: 'beyond', region: 'ground', kind: 'interior', walkable: false,
  loop: [[beyond.x0, -beyond.length], [beyond.x1, -beyond.length], [beyond.x1, 0], [beyond.x0, 0]],
  floor: 0, ceiling: beyond.ceiling, material: 'fabric',
  wallSurface: { material: 'plaster', tint: 0xa8a48e }, ceilingSurface: { material: 'plaster', tint: 0xb4b2a6 },
  floorSurface: { material: 'fabric', tint: 0x67645d },
}

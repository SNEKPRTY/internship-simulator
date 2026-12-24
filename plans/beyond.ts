/**
 * What two windows show that cannot be there. In the floor plan the street is behind the first one and nothing at all
 * is behind the second. Only the picture knows about them: to the rules, each window is a wall.
 */
export const corridor = {
  room: 'G2', x0: 21.4, x1: 24.6, ceiling: 2.9, length: 34, floor: 0,
  window: { x0: 21.4, x1: 24.6, sill: 0.95, top: 2.85 },
} as const

/** The same boardroom again, and again behind it, with nobody at any of the tables. */
export const sameRoom = {
  room: 'U4', x0: 2, x1: 12.4, ceiling: 3, length: 36, bay: 9, floor: 4.5,
  window: { x0: 5.4, x1: 9, sill: 0.95, top: 2.6 },
} as const

/** What the builder needs on top of the plan: each impossible place and the opening into it. */
export const views = [
  {
    sector: {
      id: 'beyond-corridor', region: 'ground', kind: 'interior', walkable: false,
      loop: [[corridor.x0, -corridor.length], [corridor.x1, -corridor.length], [corridor.x1, 0], [corridor.x0, 0]],
      floor: 0, ceiling: corridor.ceiling, material: 'fabric',
      wallSurface: { material: 'plaster', tint: 0xa8a48e }, ceilingSurface: { material: 'plaster', tint: 0xb4b2a6 },
      floorSurface: { material: 'fabric', tint: 0x67645d },
    },
    portal: {
      id: 'corridor-glass', kind: 'window', from: corridor.room, to: 'beyond-corridor',
      a: [corridor.window.x0, 0], b: [corridor.window.x1, 0],
      sill: corridor.window.sill, height: corridor.window.top - corridor.window.sill,
    },
  },
  {
    sector: {
      id: 'beyond-boardroom', region: 'upper', kind: 'interior', walkable: false,
      loop: [[sameRoom.x0, 24], [sameRoom.x1, 24], [sameRoom.x1, 24 + sameRoom.length], [sameRoom.x0, 24 + sameRoom.length]],
      floor: sameRoom.floor, ceiling: sameRoom.floor + sameRoom.ceiling, material: 'fabric',
      wallSurface: { material: 'concrete', tint: 0xc4beb4 }, ceilingSurface: { material: 'plaster', tint: 0xaaa698 },
      floorSurface: { material: 'fabric', tint: 0x5f5a55 },
    },
    portal: {
      id: 'boardroom-glass', kind: 'window', from: sameRoom.room, to: 'beyond-boardroom',
      a: [sameRoom.window.x0, 24], b: [sameRoom.window.x1, 24],
      sill: sameRoom.window.sill, height: sameRoom.window.top - sameRoom.window.sill,
    },
  },
]

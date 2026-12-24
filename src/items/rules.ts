import type { Item, Point } from '../simulation/types.ts'

export const itemRules = {
  /** One shared pool for every kind of item. */
  slots: 2,
  reach: 1.4,
  searchSeconds: 1,
  /** How many of each lie in the shelves, on top of the heal in the open. */
  supplies: ['heal', 'radio', 'radio', 'pistol', 'ammo'] as readonly Item[],
  /** The whole office is three times as large, for twice as many people. The pistol stays the only one. */
  wholeOfficeSupplies: ['heal', 'heal', 'heal', 'heal', 'radio', 'radio', 'radio', 'radio', 'pistol', 'ammo', 'ammo'] as readonly Item[],
  /** How many rounds lie with each when somebody finds it. */
  rounds: { pistol: 2, ammo: 3 },
  radio: {
    /** How far it slides over open floor. */
    metres: 7,
    /** Time to leave before it starts. */
    waits: 2,
    plays: 8,
    /** It is heard again this often while it plays. */
    every: 2,
    heardWithin: 14,
  },
} as const

export const itemNames: Record<Item, string> = {
  heal: 'heal', radio: 'radio', stapler: 'stapler', umbrella: 'umbrella', pistol: 'pistol', ammo: 'ammo',
}
export const withArticle = (item: Item) => item === 'ammo' ? 'some ammo' : `${/^[aeiou]/.test(itemNames[item]) ? 'an' : 'a'} ${itemNames[item]}`

/** One spot in each room for something heavy in the open. */
export const weaponPlaces: readonly Point[] = [{ x: 12.3, z: 3 }, { x: 22.8, z: 3.2 }, { x: 8.5, z: 20.5 }, { x: 24.6, z: 16.4 },
  { x: 69.4, z: 9.4 }, { x: 83, z: 8 }, { x: 78, z: 21.5 }, { x: 70.5, z: 14.5 },
  { x: 122.5, z: 9 }, { x: 137, z: 5.5 }, { x: 123, z: 21 }, { x: 136.5, z: 18 },
]

/** Where people stand to search each one. The furniture itself is in the floor plan. */
export const shelfPlaces: readonly { id: string; name: string; position: Point; alsoFrom?: readonly Point[] }[] = [
  { id: 'shelf reception', name: 'reception desk', position: { x: 7.5, z: 4 } },
  { id: 'shelf credenza', name: 'sideboard', position: { x: 16.5, z: 1.3 } },
  { id: 'shelf cabinet', name: 'cabinet', position: { x: 24.1, z: 6.5 } },
  { id: 'shelf files-west', name: 'filing cabinet', position: { x: 1.35, z: 19 } },
  { id: 'shelf files-south', name: 'filing cabinet', position: { x: 5.7, z: 22.7 } },
  { id: 'shelf pigeonholes', name: 'pigeonholes', position: { x: 17, z: 13.4 } },
  { id: 'shelf stock-a', name: 'shelf', position: { x: 16.5, z: 17 }, alsoFrom: [{ x: 16.5, z: 15.2 }, { x: 18.5, z: 15.2 }, { x: 18.5, z: 17.5 }] },
  { id: 'shelf stock-b', name: 'shelf', position: { x: 22, z: 17.5 }, alsoFrom: [{ x: 22, z: 20 }, { x: 20, z: 17.5 }, { x: 20, z: 20 }] },
  { id: 'shelf office-files', name: 'filing cabinet', position: { x: 61.35, z: 10 } },
  { id: 'shelf cubicle', name: 'desk', position: { x: 67.2, z: 5.8 } },
  { id: 'shelf copy-worktop', name: 'worktop', position: { x: 82.5, z: 1.35 } },
  { id: 'shelf copy-supplies', name: 'supply shelf', position: { x: 84.4, z: 8.4 } },
  { id: 'shelf kitchen', name: 'kitchen cupboard', position: { x: 84.6, z: 15.5 } },
  { id: 'shelf vending', name: 'vending machine', position: { x: 84.5, z: 19.4 } },
  { id: 'shelf board-side', name: 'sideboard', position: { x: 67.2, z: 22.75 } },
  { id: 'shelf records', name: 'archive shelf', position: { x: 128, z: 3.1 } },
  { id: 'shelf records-files', name: 'filing cabinet', position: { x: 121.35, z: 8 } },
  { id: 'shelf switchgear', name: 'electrical cabinet', position: { x: 141, z: 1.35 } },
  { id: 'shelf lockers', name: 'locker', position: { x: 127.6, z: 14.9 } },
  { id: 'shelf first-aid', name: 'first-aid cabinet', position: { x: 121.2, z: 22.1 } },
  { id: 'shelf stockroom-a', name: 'shelf', position: { x: 142.7, z: 15.4 } },
  { id: 'shelf stockroom-c', name: 'shelf', position: { x: 141, z: 21.3 } },
]

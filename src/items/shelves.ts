import { isBusy } from '../combat/fighters.ts'
import { leaveTrace } from '../traces/traces.ts'
import { roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { pick, seededRandom } from '../simulation/random.ts'
import type { Intern, Pickup, Point, Shelf } from '../simulation/types.ts'
import { canAct, type World } from '../simulation/world.ts'
import { layItem } from './inventory.ts'
import { itemRules, shelfPlaces, weaponPlaces } from './rules.ts'

/** Lay out the round's supplies. They have their own numbers, so a new shelf never changes how rivals behave. */
export function stockShelves(seed: number): Shelf[] {
  const random = seededRandom(seed ^ 0x5e1f)
  const shelves: Shelf[] = shelfPlaces.map(({ id, name, position, alsoFrom }) =>
    ({ id, name, position: { ...position }, room: roomOf(position), checkedBy: [], alsoFrom }))
  const free = [...shelves]
  for (const item of itemRules.supplies) {
    // The ammo is never in the room where somebody finds the pistol.
    const avoided = item === 'ammo' ? shelves.find(({ holds }) => holds === 'pistol')?.room : undefined
    const shelf = pick(random, free.filter(({ room }) => room !== avoided))
    free.splice(free.indexOf(shelf), 1)
    shelf.holds = item
  }
  return shelves
}

/** Lay the stapler and the umbrella in the open, in different rooms. */
export function layWeapons(seed: number): Pickup[] {
  const random = seededRandom(seed ^ 0x3a9d)
  const first = pick(random, weaponPlaces)
  const second = pick(random, weaponPlaces.filter(place => place !== first))
  return [{ id: 'stapler', item: 'stapler', position: { ...first } }, { id: 'umbrella', item: 'umbrella', position: { ...second } }]
}

/** The place at a shelf where somebody stands to search it. */
export const nearestSpot = ({ position, alsoFrom = [] }: Pick<Shelf, 'position' | 'alsoFrom'>, from: Point): Point =>
  [position, ...alsoFrom].toSorted((left, right) => distance(left, from) - distance(right, from))[0]!
const gapTo = (shelf: Shelf, from: Point) => distance(nearestSpot(shelf, from), from)

/** The nearest shelf in reach that this intern has not looked through. */
export const shelfInReach = ({ state }: World, { id, room, position }: Intern): Shelf | undefined =>
  state.shelves?.filter(shelf =>
    shelf.room === room && !shelf.checkedBy.includes(id) && gapTo(shelf, position) <= itemRules.reach)
    .toSorted((left, right) => gapTo(left, position) - gapTo(right, position))[0]

export function stopSearch(world: World, intern: Intern, shelf: Shelf): void {
  if (intern.searchProgress === undefined) return
  intern.searchProgress = undefined
  world.events.emit('search', { intern: intern.id, shelf: shelf.id, stage: 'stopped' })
}

/** Search for one tick. Returns true when it is done, and whatever was left is then in the open for everybody. */
export function searchShelf(world: World, intern: Intern, shelf: Shelf, seconds: number): boolean {
  if (!canAct(intern) || isBusy(world, intern)) {
    stopSearch(world, intern, shelf)
    return false
  }
  if (intern.searchProgress === undefined) world.events.emit('search', { intern: intern.id, shelf: shelf.id, stage: 'started' })
  intern.searchProgress = (intern.searchProgress ?? 0) + seconds / itemRules.searchSeconds
  if (intern.searchProgress < 1) return false
  intern.searchProgress = undefined
  const found = shelf.holds
  shelf.checkedBy.push(intern.id)
  shelf.holds = undefined
  if (found) layItem(world, found, nearestSpot(shelf, intern.position))
  world.events.emit('search', { intern: intern.id, shelf: shelf.id, stage: 'finished', found })
  leaveTrace(world, { id: shelf.id, kind: 'shelf' }, intern.id)
  return true
}

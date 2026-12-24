import { isBusy } from '../combat/fighters.ts'
import { leaveTrace } from '../traces/traces.ts'
import { roomOf } from '../simulation/geometry.ts'
import { distance } from '../simulation/points.ts'
import { pick, seededRandom } from '../simulation/random.ts'
import type { Intern, Shelf } from '../simulation/types.ts'
import { canAct, type World } from '../simulation/world.ts'
import { layItem } from './inventory.ts'
import { itemRules, shelfPlaces } from './rules.ts'

/** Lay out the round's supplies. They have their own numbers, so a new shelf never changes how rivals behave. */
export function stockShelves(seed: number): Shelf[] {
  const random = seededRandom(seed ^ 0x5e1f)
  const shelves: Shelf[] = shelfPlaces.map(({ id, name, position }) =>
    ({ id, name, position: { ...position }, room: roomOf(position), checkedBy: [] }))
  const free = [...shelves]
  for (const item of itemRules.supplies) {
    const shelf = pick(random, free)
    free.splice(free.indexOf(shelf), 1)
    shelf.holds = item
  }
  return shelves
}

/** The nearest shelf in reach that this intern has not looked through. */
export const shelfInReach = ({ state }: World, { id, room, position }: Intern): Shelf | undefined =>
  state.shelves?.filter(shelf =>
    shelf.room === room && !shelf.checkedBy.includes(id) && distance(shelf.position, position) <= itemRules.reach)
    .toSorted((left, right) => distance(left.position, position) - distance(right.position, position))[0]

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
  if (found) layItem(world, found, shelf.position)
  world.events.emit('search', { intern: intern.id, shelf: shelf.id, stage: 'finished', found })
  leaveTrace(world, { id: shelf.id, kind: 'shelf' }, intern.id)
  return true
}

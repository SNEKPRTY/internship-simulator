import { isBusy } from '../combat/fighters.ts'
import { exitInReach } from '../exits/exits.ts'
import { offerAction } from '../player/action.ts'
import { length } from '../simulation/points.ts'
import type { GameState, Input, Shelf } from '../simulation/types.ts'
import { canAct, internsOf, notify, type System, type World } from '../simulation/world.ts'
import { changeHand, dropItem, handOf } from './inventory.ts'
import { itemNames, withArticle } from './rules.ts'
import { landingFrom, placeRadio, playRadios } from './radio.ts'
import { searchShelf, shelfInReach, stopSearch } from './shelves.ts'

const searches = new WeakMap<GameState, Shelf>()

/** Nia searches while the button stays down and she stays put. */
function search(world: World, input: Input, seconds: number) {
  const { state } = world
  const { nia } = state.interns
  const current = searches.get(state)
  if (current && (!input.action || length(input.move) > 0.3 || shelfInReach(world, nia) !== current)) {
    searches.delete(state)
    stopSearch(world, nia, current)
  }
  const shelf = shelfInReach(world, nia)
  if (!shelf || exitInReach(world, nia) || isBusy(world, nia) || nia.finishing || nia.healProgress !== undefined) return
  const prompt = { action: 'search', text: `Hold to search the ${shelf.name}`, label: 'Search' } as const
  if (offerAction(world, prompt, shelf.id)) searches.set(state, shelf)
  if (searches.get(state) !== shelf || !state.prompt || state.prompt.action !== 'search') return
  const before = state.pickups.length
  if (!searchShelf(world, nia, shelf, seconds)) return
  searches.delete(state)
  state.prompt = undefined
  const found = state.pickups[before]
  notify(world, { kind: 'status', text: found ? `You found ${withArticle(found.item)}.` : `The ${shelf.name} is empty.` })
}

/** A body keeps nothing. An escape takes everything along. */
function leaveBehind(world: World) {
  for (const intern of internsOf(world)) {
    if (intern.outcome !== 'dead' && intern.outcome !== 'incapacitated') continue
    for (const [index, item] of [...intern.carrying].entries())
      dropItem(world, intern, item, { x: intern.position.x + 0.5 - index, z: intern.position.z + 0.5 })
  }
}

/** Items in the hand, on the floor and in the shelves. It runs after the player and before anybody else. */
export const stepItems: System = (world, input, seconds) => {
  const { nia } = world.state.interns
  leaveBehind(world)
  playRadios(world)
  world.state.radioLanding = undefined
  if (!canAct(nia)) {
    const shelf = searches.get(world.state)
    searches.delete(world.state)
    if (shelf) stopSearch(world, nia, shelf)
    return
  }
  if (input.next) changeHand(nia)
  if (input.drop) {
    const hand = handOf(nia)
    if (hand && dropItem(world, nia)) notify(world, { kind: 'status', text: `You put your ${itemNames[hand]} down.` })
  }
  if (input.place && !isBusy(world, nia) && placeRadio(world, nia, input.look))
    notify(world, { kind: 'status', text: 'You slid the radio away. It plays in a moment.' })
  if (nia.carrying.includes('radio')) world.state.radioLanding = landingFrom(world.state, nia, input.look)
  search(world, input, seconds)
}

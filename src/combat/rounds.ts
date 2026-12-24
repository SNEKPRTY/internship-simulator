import type { Intern, Pickup } from '../simulation/types.ts'

type Loaded = Pick<Pickup, 'item' | 'rounds'>

/** Move the rounds with a pistol or a box of ammo that somebody takes. */
export function takeRounds(intern: Intern, { item, rounds = 0 }: Loaded): void {
  if (item === 'pistol') intern.loaded = rounds
  if (item === 'ammo') intern.reserve = (intern.reserve ?? 0) + rounds
}

/** Move the rounds back into what somebody puts down. */
export function leaveRounds(intern: Intern, pickup: Loaded): void {
  if (pickup.item === 'pistol') {
    pickup.rounds = intern.loaded ?? 0
    intern.loaded = undefined
  }
  if (pickup.item === 'ammo') {
    pickup.rounds = intern.reserve ?? 0
    intern.reserve = undefined
  }
}

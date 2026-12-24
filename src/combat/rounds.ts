import type { Intern, Pickup } from '../simulation/types.ts'

/** Move the rounds with a pistol or a box of ammo that somebody takes. */
export function takeRounds(intern: Intern, { item, rounds = 0 }: Pickup): void {
  if (item === 'pistol') intern.loaded = rounds
  if (item === 'ammo') intern.reserve = (intern.reserve ?? 0) + rounds
}

/** Move the rounds back into what somebody puts down. */
export function leaveRounds(intern: Intern, pickup: Pickup): void {
  if (pickup.item === 'pistol') {
    pickup.rounds = intern.loaded ?? 0
    intern.loaded = undefined
  }
  if (pickup.item === 'ammo') {
    pickup.rounds = intern.reserve ?? 0
    intern.reserve = undefined
  }
}

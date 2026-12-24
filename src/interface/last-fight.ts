import { combatRules } from '../combat/rules.ts'
import type { InternId } from '../simulation/types.ts'

type Blow = { by: InternId; at: number; stamina: number }
/** What Nia's last fight was like, for the advice after a defeat. */
export type LastFight = { attackers: InternId[]; wasTired: boolean }

/** Blows further apart than this belong to different fights. */
const fightLasts = 15

/** Sums up the blows Nia took just before the last one. */
export function lastFightOf(blows: readonly Blow[]): LastFight {
  const last = blows.at(-1)
  const recent = last ? blows.filter(({ at }) => last.at - at <= fightLasts) : []
  return {
    attackers: [...new Set(recent.map(({ by }) => by))],
    wasTired: last !== undefined && last.stamina < combatRules.evade.stamina,
  }
}

import type { GameState, InternId } from '../simulation/types.ts'

export type Parting = { speaker: InternId; line: string; isWarm: boolean }

/** What one line in the last room says about how Nia and the intern beside her treated each other. */
export function partingWith(state: GameState, beside: InternId, hasFought: boolean): Parting {
  const { terms, choice, accused: offerHelp } = state.offer
  const regard = state.interns[beside].regards?.nia
  const says = (line: string, isWarm = false): Parting => ({ speaker: beside, line, isWarm })
  if (terms?.accused === beside && choice === 'back-accusation')
    return regard === 'blames' ? says('You told them you saw me take it.') : {
      speaker: 'nia', line: 'I said I saw you take the heal. I didn’t see anything.', isWarm: false,
    }
  if (terms?.offeredBy === beside && choice === 'back-accusation') return says('You backed me up. I won’t bring it up again.', true)
  if (terms?.offeredBy === beside && regard === 'blames') return says('All you had to do was back me up.')
  if (terms?.accused === beside && offerHelp === 'partnered') return says('You found me somebody to stand with. I won’t forget it.', true)
  if (terms?.accused === beside && offerHelp === 'told') return says('You came and told me. Nobody else did.', true)
  if (regard === 'blames') return says('I know what you said back there wasn’t true.')
  if (hasFought) return says('We don’t have to talk about it.')
  if (regard === 'trusts') return says('You only told them what you saw. Thank you.', true)
  if (terms?.offeredBy === beside && choice) return says('I made you an offer too, you know.')
  return says('I didn’t think it would be you.')
}

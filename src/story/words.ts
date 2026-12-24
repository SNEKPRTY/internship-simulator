import type { GameState, InternId, Offer, OfferChoice } from '../simulation/types.ts'

export type OfferTerms = NonNullable<Offer['terms']>

export const nameOfIntern: Record<InternId, string> = { nia: 'Nia', celeste: 'Celeste', aaron: 'Aaron', marisol: 'Marisol' }

export type OfferWords = {
  title: string
  detail: string
  choices: { id: OfferChoice; label: string; effect: string }[]
}

/** What Nia can honestly say. It never claims more than she saw this round. */
export function honestAccount(terms: OfferTerms, sawIt: boolean): string {
  if (sawIt) return `I saw ${nameOfIntern[terms.offeredBy]} take it.`
  const accused = nameOfIntern[terms.accused]
  return terms.sawAccusedLeave ? `I saw ${accused} leave. I didn't see ${accused} take anything.` : `I didn't see ${accused} take anything.`
}

/** Whether Nia watched the one who makes the offer take the heal. */
export const sawTheft = (state: GameState, { offeredBy }: OfferTerms) =>
  state.pickups.some(({ item, takenBy, seenTakenBy }) => item === 'heal' && takenBy === offeredBy && seenTakenBy?.includes('nia'))

/** The words for the offer panel, or nothing when no offer is open. */
export function describeOffer(state: GameState): OfferWords | undefined {
  const { offer } = state
  if (offer.state !== 'open' || !offer.terms) return undefined
  const { terms } = offer
  const offerer = nameOfIntern[terms.offeredBy]
  const accused = nameOfIntern[terms.accused]
  const witness = terms.witness && nameOfIntern[terms.witness]
  const words: Record<OfferChoice, { label: string; effect: string }> = {
    'back-accusation': { label: `Say you saw ${accused} take it`, effect: `You get the heal. ${accused} may blame you.` },
    'limited-account': {
      label: sawTheft(state, terms) ? `Say you saw ${offerer} take it`
        : terms.sawAccusedLeave ? `Say you only saw ${accused} leave` : `Say you did not see ${accused} take it`,
      effect: terms.witnessHasSpoken ? `You get the heal. ${offerer} will hold it against you.` : `${offerer} keeps the heal. ${accused} may trust you.`,
    },
    'ask-witness': { label: 'Ask who else saw it', effect: 'This takes time. Somebody may come.' },
    'walk-away': { label: 'Walk away', effect: `${offerer} keeps the heal.` },
  }
  return {
    title: `${offerer} wants your word`,
    detail: terms.witnessHasSpoken && witness
      ? `${witness} says ${offerer} took the heal. ${offerer} still wants you to blame ${accused}.`
      : `${offerer} will give you a heal if you say you saw ${accused} take one. You did not see that.`,
    choices: offer.choices.map(id => ({ id, label: words[id].label, effect: words[id].effect })),
  }
}

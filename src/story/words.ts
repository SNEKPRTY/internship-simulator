import type { GameState, InternId, Offer, OfferChoice } from '../simulation/types.ts'

/** The order is fixed so that a number never changes meaning. */
export const offerChoices: readonly OfferChoice[] = ['back-accusation', 'limited-account', 'ask-witness', 'walk-away']

export type OfferTerms = NonNullable<Offer['terms']>

export const nameOfIntern: Record<InternId, string> = {
  nia: 'Nia', celeste: 'Celeste', aaron: 'Aaron', marisol: 'Marisol', june: 'June', nolan: 'Nolan', yara: 'Yara', ellis: 'Ellis',
}

export type OfferWords = {
  title: string
  detail: string
  /** A choice that is over stays in the list, so the numbers never skip one. */
  choices: { id: OfferChoice; label: string; effect: string; isOver: boolean }[]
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

/** What Nia and the accused say when she tells them about the offer. */
export const accusedWords = ({ offeredBy }: OfferTerms, sawIt: boolean) => ({
  news: `${nameOfIntern[offeredBy]} is telling people that you took a heal.`,
  reply: 'I never touched it. Did you say I did?',
  account: sawIt ? `No. I saw ${nameOfIntern[offeredBy]} take it.` : "No. I didn't see it happen, and I won't say I did.",
  thanks: 'Then I need somebody better to stand with. Will you help me look?',
})

/** What is said when Nia finds the accused somebody else to stand with. */
export const partnerWords = (accused: InternId) => ({
  request: `${nameOfIntern[accused]} needs somebody to watch the door with. Could that be you?`,
  reply: 'Until the next room shuts. Come on, stay close.',
  thanks: 'Thank you, Nia.',
})

/** The words for the offer panel, or nothing when no offer is open. */
export function describeOffer(state: GameState): OfferWords | undefined {
  const { offer } = state
  if (offer.state !== 'open' || !offer.terms) return undefined
  const { terms } = offer
  const offerer = nameOfIntern[terms.offeredBy]
  const accused = nameOfIntern[terms.accused]
  const witness = terms.witness && nameOfIntern[terms.witness]
  const hasAsked = !offer.choices.includes('ask-witness')
  const words: Record<OfferChoice, { label: string; effect: string }> = {
    'back-accusation': { label: `Say you saw ${accused} take it`, effect: `You get the heal. ${accused} may blame you.` },
    'limited-account': {
      label: sawTheft(state, terms) ? `Say you saw ${offerer} take it`
        : terms.sawAccusedLeave ? `Say you only saw ${accused} leave` : `Say you did not see ${accused} take it`,
      effect: terms.witnessHasSpoken ? `${offerer} gives up the heal, but will hold it against you.` : `${offerer} keeps the heal. ${accused} may trust you.`,
    },
    'ask-witness': {
      label: 'Ask who else saw it',
      effect: terms.witnessHasSpoken && witness ? `${witness} did.` : hasAsked ? 'You asked. Nobody has come yet.' : 'This takes time. Somebody may come.',
    },
    'walk-away': { label: 'Walk away', effect: `${offerer} keeps the heal. You can still talk to ${accused}.` },
  }
  return {
    title: `${offerer} wants your word`,
    detail: terms.witnessHasSpoken && witness
      ? `${witness} says ${offerer} took the heal. ${offerer} now gives it up for any answer, a lie or the truth.`
      : hasAsked ? `You asked who else saw it. Stay close to see if somebody comes. ${offerer} is still waiting for your word.`
      : `${offerer} will give you a heal if you say you saw ${accused} take one. You did not see that.`,
    choices: offerChoices.map(id => ({ id, label: words[id].label, effect: words[id].effect, isOver: !offer.choices.includes(id) })),
  }
}

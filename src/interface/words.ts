import type { InternId, OfferChoice } from '../simulation/types.ts'

export const internNames: Record<InternId, string> = {
  nia: 'Nia Brooks', celeste: 'Celeste Desai', aaron: 'Aaron Park', marisol: 'Marisol Vega',
}

export const choiceNames: Record<OfferChoice, string> = {
  'back-accusation': 'Back the accusation', 'limited-account': 'Say only what you saw',
  'ask-witness': 'Ask who saw it', 'walk-away': 'Walk away',
}

/** What ended the round and one thing to try next time. */
export function lossWords(cause: string): { cause: string; advice: string } {
  if (cause === 'gas') return {
    cause: 'You were in a closed room when the gas filled it.',
    advice: 'When the PA names your room, follow the arrow under the clock to a room that stays open.',
  }
  if (cause === 'no places left') return {
    cause: 'Two other interns took both places.',
    advice: 'Hidden exits use up a place too. Look for light or air near a wall once the first room has closed.',
  }
  return {
    cause: 'Another intern took you out of the contest.',
    advice: 'Move quietly to stay unheard, and keep some stamina so that you can evade.',
  }
}

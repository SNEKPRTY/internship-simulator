import type { Intern, InternId } from '../simulation/types.ts'

export const internNames: Record<InternId, string> = {
  nia: 'Nia Brooks', celeste: 'Celeste Desai', aaron: 'Aaron Park', marisol: 'Marisol Vega',
  june: 'June Mercer', nolan: 'Nolan Yazzie', yara: 'Yara Haddad', ellis: 'Ellis Mori',
}

export type Loss = { cause: string; endedBy?: Intern['endedBy']; placesWentTo?: InternId[]; wasInLastRoom?: boolean }

/** What ended the round and one thing to try next time. */
export function lossWords({ cause, endedBy, placesWentTo = [], wasInLastRoom }: Loss): { cause: string; advice: string } {
  if (cause === 'gas' && wasInLastRoom) return {
    cause: 'The gas reached you in the last open room.',
    advice: 'Only the circle on the floor plan has clean air there, and it shrinks. Stay inside it, or bring the others down to two before it is gone.',
  }
  if (cause === 'gas') return {
    cause: 'You were in a closed room when the gas filled it.',
    advice: 'When the PA names your room, follow the arrow under the clock to a room that stays open.',
  }
  if (cause === 'no places left') return {
    cause: placesWentTo.length ? `${placesWentTo.map(id => internNames[id]).join(' and ')} took both places.` : 'Two other interns took both places.',
    advice: 'Hidden exits use up a place too. Look for light or air near a wall once the first room has closed.',
  }
  return {
    cause: !endedBy ? 'Another intern took you out of the contest.'
      : endedBy.kind === 'kill' ? `${internNames[endedBy.by]} killed you while you were knocked out.`
      : `${internNames[endedBy.by]} made sure you could not get up again.`,
    advice: 'Move quietly to stay unheard, and keep some stamina so that you can evade.',
  }
}

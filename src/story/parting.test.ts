import { expect, test } from 'bun:test'
import { startState } from '../simulation/starts.ts'
import type { InternId, OfferChoice } from '../simulation/types.ts'
import { partingWith } from './parting.ts'

function afterOffer(choice?: OfferChoice, regards: Partial<Record<InternId, 'trusts' | 'blames'>> = {}) {
  const state = startState(7, 'normal', () => 0)
  if (choice) state.offer = {
    state: 'resolved', choices: [], choice, missionActive: false,
    terms: { offeredBy: 'celeste', accused: 'aaron', heardBy: ['nia'], sawAccusedLeave: true, witness: 'marisol', witnessHasSpoken: false, expiresAt: 0 },
  }
  for (const [id, nia] of Object.entries(regards)) state.interns[id as InternId].regards = { nia }
  return state
}

test('Aaron confronts a lie he heard about, and Nia admits one he did not', () => {
  expect(partingWith(afterOffer('back-accusation', { aaron: 'blames' }), 'aaron', false)).toMatchObject({ speaker: 'aaron', isWarm: false })
  expect(partingWith(afterOffer('back-accusation'), 'aaron', false).speaker).toBe('nia')
})

test('the truth is remembered warmly', () => {
  expect(partingWith(afterOffer('limited-account', { aaron: 'trusts' }), 'aaron', false).isWarm).toBe(true)
})

test('Aaron remembers who came to say so, and who found a partner', () => {
  const lines = (['told', 'partnered'] as const).map(accused => {
    const state = afterOffer('walk-away', { aaron: 'trusts' })
    state.offer.accused = accused
    return partingWith(state, 'aaron', false).line
  })
  expect(lines).toEqual(['You came and told me. Nobody else did.', 'You found me somebody to stand with. I won’t forget it.'])
})

test('each way of parting has its own line', () => {
  const lines = [
    partingWith(afterOffer('back-accusation'), 'celeste', false),
    partingWith(afterOffer('limited-account', { celeste: 'blames' }), 'celeste', false),
    partingWith(afterOffer('walk-away'), 'celeste', false),
    partingWith(afterOffer('back-accusation', { marisol: 'blames' }), 'marisol', false),
    partingWith(afterOffer(), 'marisol', true),
    partingWith(afterOffer(), 'marisol', false),
  ].map(({ line }) => line)
  expect(new Set(lines).size).toBe(lines.length)
})

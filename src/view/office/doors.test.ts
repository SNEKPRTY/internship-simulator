import { expect, test } from 'bun:test'
import { lookOf } from './doors.ts'

test('a door sign tells about the room it names, so the way out of a closing room does not say closing', () => {
  const state = { open: ['G1', 'G2', 'G3', 'G4'] as const, warning: { closing: ['G1', 'G3'] as const } }
  const seen = (ahead: 'G1' | 'G2' | 'G3', beside: 'G1' | 'G2' | 'G3') => lookOf(ahead, beside, state)
  expect(seen('G2', 'G1')).toBe('open')
  expect(seen('G1', 'G2')).toBe('closing')
  expect(seen('G3', 'G1')).toBe('closing')
  expect(lookOf('G2', 'G1', { open: ['G2'] })).toBe('sealed')
})

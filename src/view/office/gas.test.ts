import { expect, test } from 'bun:test'
import { gasIn } from './gas.ts'

const pocket = { centre: { x: 20, z: 18 }, radius: 3 }

test('gas fills sealed rooms and leaves open ones clear', () => {
  expect(gasIn('G2', { open: ['G1', 'G4'] })).toEqual({ isLetIn: true })
  expect(gasIn('G4', { open: ['G1', 'G4'] })).toEqual({ isLetIn: false })
})

test('the last open room keeps only its safe circle clear', () => {
  expect(gasIn('G4', { open: ['G4'], pocket })).toEqual({ isLetIn: true, clear: pocket })
  expect(gasIn('G2', { open: ['G4'], pocket })).toEqual({ isLetIn: true })
})

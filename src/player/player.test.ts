import { expect, test } from 'bun:test'
import { createSimulation } from '../simulation/simulation.ts'
import { idleInput } from '../simulation/types.ts'

test('Nia can take what lies beside her, but not through a wall', () => {
  // The wall between the lobby and the meeting suite stands at x 14, and its door runs from z 2 to z 4.
  const promptFor = (x: number) => {
    const { state, step } = createSimulation(1, 'normal')
    state.interns.nia.position = { x: 13.4, z: 8 }
    state.pickups.splice(0, state.pickups.length, { id: 'near', item: 'heal', position: { x, z: 8 } })
    step(idleInput)
    return state.prompt?.action
  }
  expect(promptFor(12.6)).toBe('take')
  expect(promptFor(14.6)).toBeUndefined()
})

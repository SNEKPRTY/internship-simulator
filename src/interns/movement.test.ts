import { expect, test } from 'bun:test'
import { move, movementRules, type Body, type Gait } from './movement.ts'

const body = (health = 100, stamina = 100): Body => ({ health, stamina, restedFor: 0 })

test('sprinting saves time and is louder than quiet movement', () => {
  const sprint = move(body(), 'sprint', 1)
  const quiet = move(body(), 'quiet', 1)
  expect(sprint.metres).toBeGreaterThan(quiet.metres)
  expect(sprint.heardWithin).toBeGreaterThan(quiet.heardWithin)
})

test.each(['quiet', 'walk', 'sprint'] as Gait[])('a severe injury makes %s slower and louder', gait => {
  const well = move(body(movementRules.severeBelow), gait, 1)
  const hurt = move(body(movementRules.severeBelow - 1), gait, 1)
  expect(hurt.metres).toBeLessThan(well.metres)
  expect(hurt.heardWithin).toBeGreaterThan(well.heardWithin)
})

test('an empty sprint becomes a walk and stamina returns after a rest', () => {
  const empty = move(body(20, 0), 'sprint', 1)
  expect(empty.gait).toBe('walk')
  expect(empty.body.stamina).toBe(0)
  expect(move(empty.body, 'walk', 1).body.stamina).toBeGreaterThan(0)
})

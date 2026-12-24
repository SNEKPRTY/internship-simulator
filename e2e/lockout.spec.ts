import { clock } from '../src/interface/hud.ts'
import { oneFloor } from '../src/lockout/pacing.ts'
import { roomNames } from '../src/office/office.ts'
import { expect, seedWhereNiaMustLeave, test, words } from './support/game.ts'
import { closingIfChosenNow, farthestFromSafety, seedWhereMovingMatters } from './support/walking.ts'

test('J2 the screen names the closing room, the time left and the way out', async ({ game }) => {
  await game.startFrom('before-warning', seedWhereNiaMustLeave('before-warning'))
  await expect(game.warning).toBeHidden()
  const { warning, interns, nextRoom } = await game.advanceUntil(state => !!state.warning, 5)

  expect(warning!.closing).toContain(interns.nia.room)
  await Promise.all(warning!.closing.map(room => expect(game.warning).toContainText(roomNames[room])))
  await expect(game.warning).toContainText(clock(oneFloor.contractions[0].lead))
  expect(await game.roomOnScreen()).toBe(nextRoom!)
  await game.advance(10_000)
  await expect(game.warning).toContainText(clock(oneFloor.contractions[0].lead - 10))
})

test('J3 a severely injured player who follows the screen gets out in time', async ({ game }) => {
  await game.startFrom('before-warning-severe', seedWhereNiaMustLeave('before-warning-severe'))
  const warned = await game.advanceUntil(state => !!state.warning, 5)
  const { warning, interns } = warned
  expect(warning!.closing).toContain(interns.nia.room)
  expect(interns.nia.health).toBeLessThan(35)

  // Lose time by first walking to the farthest place from safety.
  await game.walkTo(farthestFromSafety(warned))
  const out = await game.walkInto(await game.roomOnScreen())
  expect(warning!.retained).toContain(out.interns.nia.room)
  expect(warning!.sealsAt - out.now).toBeGreaterThan(5)

  const after = await game.advanceTo(warning!.sealsAt + 3)
  expect(after.interns.nia.health).toBe(interns.nia.health)
})

test('J4 a player who stays is shut in with the gas', async ({ game, page }) => {
  await game.startFrom('before-warning', seedWhereNiaMustLeave('before-warning'))
  const { warning, interns, nextRoom } = await game.advanceUntil(state => !!state.warning, 5)
  const { room } = interns.nia
  // Wait beside the way out, so only the seal can stop her.
  await game.walkTo(nextRoom === 'G3' ? { x: 4, z: 11 } : { x: 13, z: 3 })
  await game.advanceTo(warning!.sealsAt - 1)
  const sealed = await game.advanceUntil(state => !state.open.includes(room), 5)
  expect(sealed.now - warning!.sealsAt).toBeLessThan(0.2)

  await game.hold([nextRoom === 'G3' ? 'KeyW' : 'KeyA'])
  const later = await game.advance(2_000)
  await game.hold([])
  expect(later.interns.nia.room).toBe(room)
  expect(later.interns.nia.health).toBeLessThan(sealed.interns.nia.health)
  await expect(page.getByText(words.shutIn)).toBeVisible()
})

test('J5 moving does not change a warning', async ({ game }) => {
  // Everyone needs time to leave their own room first, or the same room closes in every round.
  await game.startFrom('normal', seedWhereMovingMatters('normal'))
  const { warning } = await game.advanceUntil(state => !!state.warning, oneFloor.contractions[0].at + 5, 1_000)
  const moved = await game.walkInto(warning!.closing[0]!)
  expect(moved.interns.nia.room).toBe(warning!.closing[0])
  expect(closingIfChosenNow(moved)).not.toEqual(warning!.closing)
  expect(moved.warning).toEqual(warning)
})

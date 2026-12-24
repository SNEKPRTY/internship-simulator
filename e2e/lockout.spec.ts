import { clock } from '../src/interface/hud.ts'
import { contractions } from '../src/lockout/schedule.ts'
import { roomNames } from '../src/office/office.ts'
import { expect, test } from './support/game.ts'

test('J2 the screen names the closing room, the time left and the way out', async ({ game }) => {
  await game.startFrom('before-warning')
  await expect(game.warning).toBeHidden()
  const { warning, interns, nextRoom } = await game.advanceUntil(state => !!state.warning, 5)

  expect(warning!.closing).toContain(interns.nia.room)
  await Promise.all(warning!.closing.map(room => expect(game.warning).toContainText(roomNames[room])))
  await expect(game.warning).toContainText(clock(contractions[0].lead))
  expect(await game.roomOnScreen()).toBe(nextRoom!)
  await game.advance(10_000)
  await expect(game.warning).toContainText(clock(contractions[0].lead - 10))
})

test('J3 a severely injured player who follows the screen gets out in time', async ({ game }) => {
  await game.startFrom('severely-injured')
  // The far corner of the lobby, away from both doors.
  await game.walkTo({ x: 13, z: 11 })
  await game.advanceTo(contractions[0].at - 1)
  const { warning, interns } = await game.advanceUntil(state => !!state.warning, 5)
  expect(warning!.closing).toContain(interns.nia.room)
  expect(interns.nia.health).toBeLessThan(35)

  // Time to notice the warning and choose.
  await game.advance(6_000)
  const out = await game.walkInto(await game.roomOnScreen())
  expect(warning!.retained).toContain(out.interns.nia.room)
  expect(warning!.sealsAt - out.now).toBeGreaterThan(5)

  const after = await game.advanceTo(warning!.sealsAt + 3)
  expect(after.interns.nia.health).toBe(interns.nia.health)
})

test('J4 a player who stays is shut in with the gas', async ({ game, page }) => {
  await game.startFrom('before-warning')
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
  await expect(page.getByRole('alert')).toContainText('gas')
})

test('J5 moving does not change a warning', async ({ game }) => {
  await game.startFrom('before-warning')
  const { warning, nextRoom } = await game.advanceUntil(state => !!state.warning, 5)
  const moved = await game.walkInto(nextRoom!)
  expect(moved.warning).toEqual(warning)
})

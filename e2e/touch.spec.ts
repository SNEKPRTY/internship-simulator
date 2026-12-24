import { expect, test } from './support/game.ts'

test.use({ hasTouch: true, viewport: { width: 844, height: 390 } })

test('J14 a thumb can put down what Nia carries', async ({ game, page }) => {
  // With this seed Nia reaches the heal before the others.
  const { pickups } = await game.startFrom('normal', 3)
  // The first key only puts the thumb controls away.
  await page.keyboard.press('KeyZ')
  await game.walkTo(pickups[0]!.position, state => state.prompt?.action === 'take')
  await game.hold(['KeyE'])
  const { carrying } = (await game.advance(200)).interns.nia
  await game.hold([])
  expect(carrying).toEqual([pickups[0]!.item])

  // Touching the screen anywhere brings up the thumb controls.
  await page.touchscreen.tap(500, 120)
  await page.getByRole('button', { name: 'Put down' }).tap({ timeout: 10_000 })
  expect((await game.advance(100)).interns.nia.carrying).toEqual([])
})

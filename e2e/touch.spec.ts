import { expect, roundWithAFight, test, words } from './support/game.ts'

test.use({ hasTouch: true, viewport: { width: 844, height: 390 } })

test('J15 a thumb can put down what Nia carries', async ({ game, page }) => {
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

test('J18 the fighting lesson leaves room for what a player must know, and ends by itself', async ({ game, page }) => {
  const { seed, at } = roundWithAFight({ untilTired: true })
  const lesson = page.getByRole('status').filter({ hasText: /Strike to hit back.*Evade to dodge/ })
  await game.startFrom('normal', seed)
  await page.touchscreen.tap(500, 120)
  await game.advanceTo(at)
  await expect(lesson).toBeVisible()
  const tired = page.getByRole('region', { name: words.regions.captions }).getByText('You are too tired to evade.')
  // oxlint-disable no-await-in-loop -- Each press depends on the one before it.
  for (let taps = 0; taps < 30 && !(await tired.isVisible()); taps++) {
    await page.getByRole('button', { name: 'Evade' }).tap()
    await game.advance(200)
  }
  // oxlint-enable no-await-in-loop
  await expect(tired).toBeVisible()
  await expect(lesson).toBeVisible()
  await game.advance(10_000)
  await expect(lesson).toHaveCount(0)
})

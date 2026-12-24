import { expect, test } from './support/game.ts'

test('J1 a player starts a shift and walks in real time', async ({ page, game }) => {
  await page.goto('/?test=1&seed=7')
  await page.getByRole('button', { name: 'Start your shift' }).click()
  await page.getByRole('button', { name: 'Get up' }).click()
  await expect(page.getByRole('region', { name: 'Status' })).toContainText('4 interns, 2 places')
  const start = await game.snapshot()
  await page.keyboard.down('KeyW')
  await expect.poll(async () => (await game.snapshot()).interns.nia.position.z).toBeGreaterThan(start.interns.nia.position.z)
  await page.keyboard.up('KeyW')
})

test('J11 a defeat gives its cause, and the keyboard alone restarts a fresh round', async ({ page, game }) => {
  await game.open()
  // The first arrow key moves focus onto the menu.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Get up' })).toBeFocused()
  await page.keyboard.press('Enter')
  const first = await game.snapshot()
  expect(first.screen).toBe('playing')

  await game.advance(180_000)
  await expect(page.getByRole('heading', { name: 'Your internship has ended' })).toBeVisible()
  await expect(page.getByText('Cause: gas')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start again' })).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await game.snapshot()).toEqual(first)
})

test('J12 the same seed and keys replay the same round', async ({ game }) => {
  const play = async () => {
    await game.start(11)
    await game.walkInto('G3')
    return game.advance(70_000)
  }
  const first = await play()
  expect(await play()).toEqual(first)
})

test('J13 an ordinary visit has no test hook', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start your shift' })).toBeEnabled()
  expect(await page.evaluate(() => '__internshipTest' in window)).toBe(false)
})

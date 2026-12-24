import { expect, test } from '@playwright/test'

test('a player can start a shift and walk', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?test=1&seed=7')
  await page.getByRole('button', { name: 'Start your shift' }).click()
  await page.getByRole('button', { name: 'Get up' }).click()
  await expect(page.getByRole('region', { name: 'Status' })).toContainText('Health 100')
  const readPlace = () => page.evaluate(() => {
    const { __internshipTest: hook } = window as unknown as { __internshipTest: import('../src/interface/test-hook.ts').TestHook }
    return hook.snapshot().interns.nia.position
  })
  const before = await readPlace()
  await page.keyboard.down('KeyD')
  await expect.poll(readPlace).not.toEqual(before)
  await page.keyboard.up('KeyD')
  expect(errors).toEqual([])
})

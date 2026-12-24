import { roomIds } from '../src/office/office.ts'
import { expect, roundWithADeal, roundWithAFight, seedWhereNiaMustLeave, seedWhereStayingLoses, test, words } from './support/game.ts'
import { findWinningRound, millisecondsFor } from './support/walking.ts'

test('J1 a player starts a shift and walks in real time', async ({ page, game }) => {
  await page.goto('/?test=1&seed=7')
  await page.getByRole('button', { name: words.start }).click()
  await page.getByRole('button', { name: words.getUp }).click()
  await expect(page.getByRole('region', { name: words.regions.status })).toContainText(/8 interns left.*2 offers open/)
  const start = await game.snapshot()
  await page.keyboard.down('KeyW')
  await expect.poll(async () => (await game.snapshot()).interns.nia.position.z).toBeGreaterThan(start.interns.nia.position.z)
  await page.keyboard.up('KeyW')
})

test('J10 a player who outlasts the others reaches HR', async ({ page, game }) => {
  const { seed, moves, seconds } = findWinningRound('normal')
  let state = await game.start(seed)
  for (const { keys, ticks } of moves) {
    // oxlint-disable no-await-in-loop -- Each move depends on the one before it.
    if (state.screen === 'memory') await game.skipScenes()
    await game.hold(keys)
    state = await game.advance(millisecondsFor(ticks))
    // oxlint-enable no-await-in-loop
  }
  expect(state).toMatchObject({ screen: 'ending', slots: 0, interns: { nia: { outcome: 'released' } } })
  expect(state.now).toBeCloseTo(seconds)

  await game.pressAll(words.endingButtons)
  await expect(page.getByRole('heading', { name: words.signed })).toBeVisible()
})

test('J11 a defeat gives its cause, and the keyboard alone restarts the round', async ({ page, game }) => {
  await game.open(seedWhereNiaMustLeave('before-warning'))
  await expect(page.getByRole('button', { name: words.start })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: words.getUp })).toBeFocused()
  await page.keyboard.press('Enter')
  // Getting up is a film, and Escape skips it.
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await game.snapshot()).screen).toBe('playing')

  // Stay in the closing room.
  const first = await game.load('before-warning')
  await game.advance(60_000)
  await expect(page.getByRole('heading', { name: words.defeat })).toBeVisible()
  await expect(page.getByText(words.gasDefeat)).toBeVisible()
  await expect(page.getByRole('button', { name: words.tryAgain })).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await game.snapshot()).toEqual(first)
})

test('J11b the long shift plays the whole building, and so does its next try', async ({ page, game }) => {
  await game.open(seedWhereStayingLoses('whole-office'))
  await expect(page.getByRole('button', { name: words.start })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: words.startLong })).toBeFocused()
  await page.keyboard.press('Enter')
  await game.pressAll([words.getUp])
  await game.skipScene()
  const first = await game.snapshot()
  expect(first).toMatchObject({ screen: 'playing', roundRooms: roomIds })

  // Stay where the shift began until it ends. The whole round lasts 38 minutes at most.
  let state = first
  while (state.now < 45 * 60 && (state.screen === 'playing' || state.screen === 'memory')) {
    // oxlint-disable no-await-in-loop -- Each step depends on the one before it.
    if (state.screen === 'memory') await game.skipScenes()
    state = await game.advance(30_000)
    // oxlint-enable no-await-in-loop
  }
  await expect(page.getByRole('heading', { name: words.defeat })).toBeVisible()
  await game.pressAll([words.tryAgain])
  expect(await game.snapshot()).toMatchObject({ screen: 'playing', now: 0, roundRooms: roomIds })
})

test('J16 the large plan shows every floor on a long shift, and one floor on a short one', async ({ page, game }) => {
  const floors = page.getByRole('region', { name: 'Floor plan' }).getByRole('img')
  await game.startFrom('whole-office')
  await page.keyboard.press('KeyM')
  await expect(floors).toHaveCount(3)
  await expect(page.getByRole('img', { name: /^Ground floor plan, where you are/ })).toBeVisible()
  await game.load('normal')
  await page.keyboard.press('KeyM')
  await expect(floors).toHaveCount(1)
})

test('J17 the first fight shows how to strike and evade, once', async ({ page, game }) => {
  const { seed, at } = roundWithAFight()
  const lesson = page.getByRole('status').filter({ hasText: /Strike.*Evade/ })
  await game.startFrom('normal', seed)
  await expect(lesson).toHaveCount(0)
  await game.advanceTo(at)
  await expect(lesson).toBeVisible()
  // It stays until she has really done both. A press while she reels from a blow does nothing.
  await game.hold(['KeyJ'])
  await game.advanceUntil(({ interns }) => interns.nia.attack !== undefined, 3)
  await expect(lesson).toBeVisible()
  await game.hold([])
  // oxlint-disable no-await-in-loop -- Each press depends on the one before it.
  for (let presses = 0; presses < 12 && (await game.snapshot()).interns.nia.evadingUntil === undefined; presses++) {
    await page.keyboard.press('Space')
    await game.advance(200)
  }
  // oxlint-enable no-await-in-loop
  await expect(lesson).toHaveCount(0)

  await game.load('normal')
  await game.advanceTo(at)
  await expect(page.getByText('is fighting you')).toBeVisible()
  await expect(lesson).toHaveCount(0)
})

test('J19 a player can offer somebody a deal with the keyboard', async ({ page, game }) => {
  const { seed, at } = roundWithADeal()
  await game.startFrom('normal', seed)
  await game.advanceTo(at)
  await expect(page.getByText(/Ask \w+ for a truce until the next room shuts$/)).toBeVisible()
  await game.hold(['KeyE'])
  const { interns } = await game.advance(100)
  await game.hold([])
  expect(Object.values(interns).filter(({ regards }) => regards?.nia === 'trusts')).toHaveLength(1)
  await expect(page.getByRole('region', { name: words.regions.captions })).toContainText(/You and \w+ have a truce until the next room shuts\./)
})

test('J12 the same seed and keys replay the same round', async ({ game }) => {
  const play = async () => {
    await game.load('normal')
    await game.hold(['KeyW'])
    await game.advance(3_000)
    await game.hold([])
    return game.advance(90_000)
  }
  // One seed can hide a stray random choice, because rivals often settle on the same plan anyway.
  for (const seed of [3, 5, 7, 11, 13, 17]) {
    // oxlint-disable no-await-in-loop -- The rounds share one page.
    await game.open(seed)
    const first = await play()
    expect(await play(), `seed ${seed}`).toEqual(first)
    // oxlint-enable no-await-in-loop
  }
})

test('J13 an ordinary visit has no test hook', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: words.start })).toBeEnabled()
  expect(await page.evaluate(() => '__internshipTest' in window)).toBe(false)
})

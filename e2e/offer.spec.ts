import type { Page } from '@playwright/test'
import { handoffLog, pages } from '../src/story/memory.ts'
import { missingFile } from '../src/story/missing-file.ts'
import { offerRules } from '../src/story/offer.ts'
import { expect, test, words, type Game } from './support/game.ts'

const offerPanel = (page: Page) => page.getByRole('dialog', { name: words.regions.offer })

/** Ask Celeste what she wants, which accepts the mission. */
async function acceptOffer(game: Game) {
  await game.startFrom('before-offer')
  await game.advanceUntil(state => state.prompt?.action === 'talk', 2)
  await game.hold(['KeyE'])
  const state = await game.advanceUntil(({ offer }) => offer.state === 'open', 2)
  await game.hold([])
  return state
}

const startMemory = (game: Game) =>
  game.advanceUntil(({ screen }) => screen === 'memory', offerRules.sceneAfter + 1)

test('J6 the rival who makes the offer holds the heal, and the answers show', async ({ game, page }) => {
  const { offer, interns } = await acceptOffer(game)
  expect(offer.missionActive).toBe(true)
  expect(offer.terms!.offeredBy).toBe('celeste')
  expect(interns.celeste.carrying).toEqual(['heal'])
  await expect(page.getByRole('region', { name: words.regions.captions })).toContainText("I have a spare. Say you saw it happen, and it's yours.")
  await expect(offerPanel(page).getByRole('button')).toHaveCount(offer.choices.length)
})

test('J7 the memory plays once, and the round waits exactly where it was', async ({ game, page }) => {
  await acceptOffer(game)
  // A key that is held into the memory must not keep Nia walking after it.
  await game.hold(['KeyS'])
  const before = await startMemory(game)
  await expect(page.getByRole('heading', { name: words.memory.title })).toBeVisible()
  await game.hold([])
  expect(await game.advance(5_000)).toEqual(before)

  await game.pressAll([...handoffLog.map(({ note }) => note), words.memory.answer, words.memory.blame])
  await expect(page.getByText(words.memory.blameReply)).toBeVisible()
  await game.pressAll([words.memory.truth, words.memory.startPages, ...pages.map(({ title }) => title)])
  await expect(page.getByText(words.memory.message)).toBeVisible()
  await game.pressAll([words.memory.send, words.memory.leave])

  const after = await game.snapshot()
  expect(after).toEqual({ ...before, screen: 'playing' })
  const later = await game.advance(5_000)
  expect(later.now).toBeCloseTo(before.now + 5)
  expect(later.interns.nia.position).toEqual(before.interns.nia.position)
  expect(later.interns.nia.health).toBe(before.interns.nia.health)
  expect(later.scenes).toEqual({ waiting: [], played: [missingFile] })
})

test('J8 the same memory plays when the mission was never accepted', async ({ game }) => {
  const { interns } = await game.startFrom('before-offer')
  const { offer } = await game.walkTo(interns.celeste.position, state => state.offer.state === 'open')
  expect(offer).toMatchObject({ state: 'open', missionActive: false })
  await startMemory(game)
})

for (const [name, key, choice] of [
  ['saying only what she saw', 'Digit2', 'limited-account'],
  ['walking away', 'Digit4', 'walk-away'],
] as const)
  test(`J9 ${name} ends the offer without the heal, and the round goes on`, async ({ game, page }) => {
    await acceptOffer(game)
    await startMemory(game)
    await game.skipMemory()
    await expect(offerPanel(page)).toBeVisible()
    await page.keyboard.press(key)
    const answered = await game.advance(1_000)
    expect(answered.offer).toMatchObject({ state: 'resolved', choice })
    expect(answered.interns.nia.carrying).toEqual([])
    expect(answered.interns.celeste.carrying).toEqual(['heal'])
    await expect(offerPanel(page)).toBeHidden()

    const later = await game.advance(5_000)
    expect(later.screen).toBe('playing')
    expect(later.now).toBeGreaterThan(answered.now + 4)
  })

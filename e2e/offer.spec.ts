import type { Page } from '@playwright/test'
import { handoffLog, pages } from '../src/story/memory.ts'
import { tickSeconds } from '../src/simulation/types.ts'
import { missingFile, offerScene } from '../src/story/missing-file.ts'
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

test('J6 the rival who makes the offer holds the heal, and the answers show', async ({ game, page }) => {
  const { offer, interns, scenes } = await acceptOffer(game)
  expect(offer.missionActive).toBe(true)
  expect(offer.terms!.offeredBy).toBe('celeste')
  expect(interns.celeste.carrying).toEqual(['heal'])
  expect(scenes.playing).toBe(offerScene)
  await game.watchUntil(page.getByText(words.offerLine))
  await game.skipScenes()
  await expect(offerPanel(page).getByRole('button')).toHaveCount(offer.choices.length)
})

test('J7 the memory plays once, and the round waits exactly where it was', async ({ game, page }) => {
  await acceptOffer(game)
  // A key that is held into the memory must not keep Nia walking after it.
  await game.hold(['KeyS'])
  const before = await game.skipScene()
  expect(before.scenes.playing).toBe(missingFile)
  await game.hold([])
  await game.watchUntil(page.getByText(words.memory.task))
  expect(await game.advance(5_000)).toEqual(before)

  await game.pressAll(handoffLog.map(({ note }) => note))
  await game.watchUntil(page.getByRole('button', { name: words.memory.blame }))
  await game.pressAll([words.memory.blame])
  await expect(page.getByText(words.memory.blameReply)).toBeVisible()
  await game.pressAll([words.memory.truth])
  const [first, second, ...rest] = pages.map(({ title }) => title)
  await game.watchUntil(page.getByRole('button', { name: first! }))
  await game.pressAll([first!, second!])
  await expect(page.getByText(words.memory.message)).toBeVisible()
  await game.pressAll(rest)
  const send = page.getByRole('button', { name: words.memory.send })
  await game.watchUntil(send)
  expect(await game.snapshot()).toEqual(before)
  await send.click()
  await game.watchUntil(offerPanel(page))

  // The round goes on with the very next tick.
  const after = await game.snapshot()
  expect(after.now).toBeCloseTo(before.now + tickSeconds)
  // Long enough to notice a held key, and too short for a witness to walk up and start a scene of their own.
  const later = await game.advance(2_000)
  expect(later.now).toBeCloseTo(after.now + 2)
  expect(later.interns.nia.position).toEqual(before.interns.nia.position)
  expect(later.interns.nia.health).toBe(before.interns.nia.health)
  expect(later.scenes).toEqual({ waiting: [], played: [offerScene, missingFile] })
})

test('J8 the same memory plays when the mission was never accepted', async ({ game }) => {
  const { interns } = await game.startFrom('before-offer')
  const { offer } = await game.walkTo(interns.celeste.position, state => state.offer.state === 'open')
  expect(offer).toMatchObject({ state: 'open', missionActive: false })
  await game.advanceUntil(({ scenes }) => scenes.playing === missingFile, offerRules.sceneAfter + 1)
})

for (const [name, key, choice] of [
  ['saying only what she saw', 'Digit2', 'limited-account'],
  ['walking away', 'Digit4', 'walk-away'],
] as const)
  test(`J9 ${name} ends the offer without the heal, and the round goes on`, async ({ game, page }) => {
    await acceptOffer(game)
    await game.advanceUntil(({ scenes, screen }) => screen === 'playing' && scenes.played.includes(missingFile), offerRules.sceneAfter + 1)
    await expect(offerPanel(page)).toBeVisible()
    await page.keyboard.press(key)
    await game.advance(1_000)
    const answered = await game.skipScenes()
    expect(answered.offer).toMatchObject({ state: 'resolved', choice })
    expect(answered.interns.nia.carrying).toEqual([])
    expect(answered.interns.celeste.carrying).toEqual(['heal'])
    await expect(offerPanel(page)).toBeHidden()

    const later = await game.advance(5_000)
    expect(later.screen).toBe('playing')
    expect(later.now).toBeGreaterThan(answered.now + 4)
  })

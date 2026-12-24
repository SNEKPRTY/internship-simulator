import type { Page } from '@playwright/test'
import { handoffLog, motherWritesAfter, pages } from '../src/story/memory.ts'
import { answerScene, missingFile, offerScene } from '../src/story/missing-file.ts'
import { hasOffer, offerRules } from '../src/story/offer.ts'
import { tickSeconds } from '../src/simulation/types.ts'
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

/** The film of the offer comes first, and the memory follows it. */
async function startMemory(game: Game) {
  const { scenes } = await game.snapshot()
  if (scenes.playing === offerScene) await game.skipScene()
  return game.advanceUntil(state => state.scenes.playing === missingFile, offerRules.sceneAfter + 1)
}

test('J6 the rival who makes the offer holds the heal, and the answers show', async ({ game, page }) => {
  const { offer, interns } = await acceptOffer(game)
  expect(offer.missionActive).toBe(true)
  expect(offer.terms!.offeredBy).toBe('celeste')
  expect(interns.celeste.carrying).toEqual(['heal'])
  await expect(page.getByText('Aaron took a heal.')).toBeVisible()
  await game.skipScenes()
  await expect(offerPanel(page).getByRole('button')).toHaveCount(offer.choices.length)
})

test('J7 the memory plays once, and the round waits exactly where it was', async ({ game, page }) => {
  await acceptOffer(game)
  // A key that is held into the memory must not keep Nia walking after it.
  await game.hold(['KeyS'])
  const before = await startMemory(game)
  await game.hold([])
  expect(await game.advance(5_000)).toEqual(before)

  await game.playFilm([...handoffLog.map(({ note }) => note), words.memory.blame])
  await expect(page.getByText(words.memory.blameReply)).toBeVisible()
  await game.playFilm([words.memory.truth, ...pages.slice(0, motherWritesAfter).map(({ title }) => title)])
  await expect(page.getByText(words.memory.message)).toBeVisible()
  await game.playFilm([...pages.slice(motherWritesAfter).map(({ title }) => title), words.memory.send])
  await game.skipScene()

  const after = await game.snapshot()
  // Ending a film takes one tick of the round.
  expect(after.now - before.now).toBeLessThan(tickSeconds * 1.5)
  expect(after).toEqual({ ...before, now: after.now, screen: 'playing', scenes: { waiting: [], played: [offerScene, missingFile] } })
  // Marisol comes over by herself a little later, and that is another film.
  const later = await game.advance(3_000)
  expect(later.now).toBeCloseTo(after.now + 3)
  expect(later.interns.nia.position).toEqual(before.interns.nia.position)
  expect(later.interns.nia.health).toBe(before.interns.nia.health)
  expect(later.scenes).toEqual({ waiting: [], played: [offerScene, missingFile] })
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
    await game.skipScenes()
    await expect(offerPanel(page)).toBeVisible()
    await page.keyboard.press(key)
    const answered = await game.advance(100)
    expect(answered.scenes.playing).toBe(answerScene)
    await game.skipScenes()
    expect(answered.offer).toMatchObject({ state: 'resolved', choice })
    expect(answered.interns.nia.carrying).toEqual([])
    expect(answered.interns.celeste.carrying).toEqual(['heal'])
    await expect(offerPanel(page)).toBeHidden()

    const later = await game.advance(5_000)
    expect(later.screen).toBe('playing')
    expect(later.now).toBeGreaterThan(answered.now + 4)
  })

test('J14 the first round somebody plays has the offer, and later ones may not', async ({ game, page }) => {
  // From here on, every seed the page draws is one without the offer until the last in the list.
  const seeds = Array.from({ length: 60 }, (_, seed) => seed)
  const without = seeds.find(seed => !hasOffer(seed))!
  const withOffer = seeds.find(hasOffer)!
  await page.goto('/?test=1')
  await expect(page.getByRole('button', { name: words.start })).toBeEnabled()
  const draw = (list: readonly number[]) => page.evaluate(next => {
    const rest = [...next]
    Math.random = () => (rest.length > 1 ? rest.shift()! : rest[0]!) / 2 ** 31
  }, list)
  await draw([without, without, withOffer])
  expect((await game.load('normal')).seed).toBe(withOffer)
  await draw([without])
  expect((await game.load('normal')).seed).toBe(without)
})

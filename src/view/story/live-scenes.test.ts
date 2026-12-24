import { expect, test } from 'bun:test'
import { barriersFor, keepClear, roomOf } from '../../simulation/geometry.ts'
import { distance, segmentTouches } from '../../simulation/points.ts'
import { seededRandom } from '../../simulation/random.ts'
import { startState } from '../../simulation/starts.ts'
import type { OfferChoice } from '../../simulation/types.ts'
import { accusedScene, answerScene, coverScene, offerScene, partnerScene, witnessScene } from '../../story/missing-file.ts'
import { filmLive, stageRound } from './live-scenes.ts'

const random = seededRandom(5)
const terms = { offeredBy: 'celeste', accused: 'aaron', heardBy: [], sawAccusedLeave: false, witness: 'marisol', witnessHasSpoken: true, expiresAt: 0 } as const

function openTalk() {
  const state = startState(1, 'normal', random)
  Object.assign(state.offer, { state: 'open', terms, partner: 'marisol' })
  return state
}

test('wherever they talk, the camera stays out of walls and tall furniture and sees them', () => {
  const state = openTalk()
  const barriers = barriersFor(state.open)
  const { nia, celeste, marisol } = state.interns
  const isInside = ({ x, z }: { x: number; z: number }) =>
    barriers.tall.some(box => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ)
  let talks = 0
  let hidden = 0
  let shots = 0
  for (let attempt = 0; attempt < 3000 && talks < 400; attempt++) {
    const near = (reach: number) => keepClear({ x: nia.position.x + (random() - 0.5) * reach, z: nia.position.z + (random() - 0.5) * reach }, barriers)
    nia.position = keepClear({ x: random() * 26, z: random() * 24 }, barriers)
    celeste.position = near(4)
    marisol.position = near(6)
    for (const each of [nia, celeste, marisol]) each.room = roomOf(each.position)
    const places = [nia, celeste, marisol].map(({ position }) => position)
    const isPossible = places.every((place, index) => !isInside(place) && places.every((other, second) => index === second ||
      distance(place, other) > 0.7 && !barriers.tall.some(box => segmentTouches(place, other, box))))
    if (!isPossible) continue
    talks++
    for (const aspect of [1.6, 0.46]) {
      for (const scene of [offerScene, witnessScene, answerScene]) {
        state.offer.choice = scene === answerScene ? 'limited-account' : undefined
        for (const { shot, to } of filmLive(scene, state, aspect)!) {
          for (const { from, at } of to ? [shot, to] : [shot]) {
            expect([from, at].flat().every(Number.isFinite)).toBe(true)
            expect(isInside({ x: from[0], z: from[2] })).toBe(false)
            shots++
            const line = [{ x: from[0], z: from[2] }, { x: at[0], z: at[2] }] as const
            if (barriers.tall.some(box => segmentTouches(...line, box))) hidden++
          }
        }
      }
    }
  }
  expect(talks).toBeGreaterThan(200)
  expect(hidden / shots).toBeLessThan(0.005)
})

test.each([
  ['back-accusation', false, 'nia'], ['limited-account', true, 'nia'], ['limited-account', false, 'celeste'], ['walk-away', false, 'celeste'],
] as const)('after %s, with a witness: %s, the last to hold the heal is %s', (choice, witnessHasSpoken, holder) => {
  const state = openTalk()
  Object.assign(state.offer, { choice: choice satisfies OfferChoice, terms: { ...terms, witnessHasSpoken } })
  const beats = filmLive(answerScene, state, 1.6)!
  expect(beats.findLast(({ healHeldBy }) => healHeldBy)?.healHeldBy).toBe(holder)
})

test('a scene turns people without touching the round, and films nobody when nobody searches', () => {
  const state = openTalk()
  const before = structuredClone(state)
  const [beat] = filmLive(offerScene, state, 1.6)!
  expect(stageRound(state, beat!, 0.5).interns.nia.facing).not.toBe(state.interns.nia.facing)
  expect(state).toEqual(before)
  expect(filmLive(coverScene, state, 1.6)).toBeUndefined()
  expect(filmLive('something else', state, 1.6)).toBeUndefined()
})

test('somebody nose to nose with Celeste steps back for the picture, and the round stays as it is', () => {
  const state = openTalk()
  const { nia, celeste, marisol } = state.interns
  Object.assign(nia, { position: { x: 18, z: 8 } })
  Object.assign(celeste, { position: { x: 20.2, z: 8 } })
  Object.assign(marisol, { position: { x: 19.7, z: 8.1 } })
  const before = structuredClone(state)
  for (const scene of [offerScene, witnessScene]) {
    const beat = filmLive(scene, state, 1.6)!.at(-1)!
    const shown = stageRound(state, beat, 1).interns
    expect(distance(shown.marisol.position, celeste.position)).toBeGreaterThan(1)
    expect(distance(shown.marisol.position, nia.position)).toBeGreaterThan(1)
    expect(shown.celeste.position).toEqual(celeste.position)
  }
  expect(state).toEqual(before)
})

test('Nia tells Aaron, and Marisol agrees to stand with Aaron', () => {
  const state = openTalk()
  const speakers = (scene: string) => filmLive(scene, state, 1.6)!.map(({ speaker }) => speaker)
  expect(speakers(accusedScene)).toEqual(['Nia', 'Aaron', 'Nia', 'Aaron'])
  expect(speakers(partnerScene)).toEqual(['Nia', 'Marisol', 'Aaron'])
})

test('from cover, whoever follows the sound walks up to where they really are', () => {
  const state = openTalk()
  const { nia, marisol } = state.interns
  Object.assign(nia, { position: { x: 15, z: 19.5 } })
  Object.assign(marisol, { position: { x: 16.5, z: 22 }, mood: 'investigating' })
  const [passing, after] = filmLive(coverScene, state, 1.6)!
  expect(stageRound(state, passing!, 0).interns.marisol.position).not.toEqual(marisol.position)
  expect(distance(stageRound(state, passing!, 1).interns.marisol.position, marisol.position)).toBeCloseTo(0)
  expect(after!.line).toBe('Marisol went after the sound. Not me.')
})

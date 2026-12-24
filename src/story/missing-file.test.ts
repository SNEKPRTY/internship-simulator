import { expect, test } from 'bun:test'
import { emptySceneQueue, finishScene, isClockPaused, playNext, queueScene, triggersMissingFile, type HealOffer } from './missing-file.ts'

const offer: HealOffer = {
  offeredBy: 'celeste', accused: 'aaron', heardBy: ['nia'], healHeldBy: 'celeste', needsBacking: true, witnesses: [],
}

test('Nia hearing a real heal offered for an unseen accusation triggers the memory', () => {
  expect(triggersMissingFile(offer, 'nia')).toBe(true)
})

test.each([
  ['she cannot hear it', { heardBy: [] }],
  ['the heal is not there to give', { healHeldBy: undefined }],
  ['someone else holds the heal', { healHeldBy: 'aaron' }],
  ['it has no condition', { needsBacking: false }],
  ['she saw it herself', { witnesses: ['nia'] }],
])('no memory when %s', (_reason, change) => {
  expect(triggersMissingFile({ ...offer, ...change }, 'nia')).toBe(false)
})

test('a scene waits for safety, pauses the clock only while playing and plays once', () => {
  let queue = queueScene(emptySceneQueue, 'missing file')
  queue = playNext(queue, false)
  expect(isClockPaused(queue)).toBe(false)
  queue = playNext(queue, true)
  expect(isClockPaused(queue)).toBe(true)
  queue = finishScene(queueScene(queue, 'missing file'))
  expect(isClockPaused(queue)).toBe(false)
  expect(queueScene(queue, 'missing file')).toBe(queue)
})

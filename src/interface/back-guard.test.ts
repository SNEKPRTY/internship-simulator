import { expect, test } from 'bun:test'
import { guardBack } from './back-guard.ts'

function page() {
  const steps: unknown[] = [null]
  const target = new EventTarget()
  return {
    steps, target,
    history: { get state() { return steps.at(-1) }, pushState: (state: unknown) => void steps.push(state) },
    goBack() {
      steps.pop()
      target.dispatchEvent(new Event('popstate'))
    },
  }
}

test('going back stays on the page, and adds only one step to the history', () => {
  const { steps, target, history, goBack } = page()
  let backs = 0
  const hold = guardBack(history, target, () => ++backs === 1, new AbortController().signal)
  hold()
  hold()
  expect(steps).toHaveLength(2)
  goBack()
  expect(steps).toHaveLength(2)
  goBack()
  // The player is no longer busy, so the next step back may leave.
  expect(steps).toHaveLength(1)
})

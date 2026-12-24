import { expect, test } from 'bun:test'
import { Controls, toWorld } from './controls.ts'
import type { Settings } from './settings.ts'

const settings: Settings = { volume: 1, captions: true, sensitivity: 1, lessMotion: false, gaitButtons: 'hold' }
const nothing = () => undefined
function playing(change: Partial<Settings> = {}) {
  const controls = new Controls(() => ({ ...settings, ...change }), { onMenu: nothing, onPause: nothing, onMap: nothing, onDevice: nothing })
  controls.mode = 'play'
  return controls
}

test('a tap reaches the rules exactly once, even when it ends before the next tick', () => {
  const controls = playing()
  controls.press('light', 'touch-light')
  controls.release('light', 'touch-light')
  expect(controls.take().attack).toBe(true)
  expect(controls.take().attack).toBe(false)
})

test('letting go of one device keeps what another still holds', () => {
  const controls = playing()
  controls.press('quiet', 'KeyC')
  controls.press('quiet', 'pad-6')
  controls.release('quiet', 'KeyC')
  expect(controls.take().quiet).toBe(true)
})

test('with taps, quiet stays on until the next tap and replaces a sprint', () => {
  const controls = playing({ gaitButtons: 'tap' })
  controls.stick = { right: 0, forward: 1 }
  controls.press('sprint', 'touch-sprint')
  controls.release('sprint', 'touch-sprint')
  expect(controls.take().sprint).toBe(true)
  controls.press('quiet', 'touch-quiet')
  expect(controls.take()).toMatchObject({ quiet: true, sprint: false })
  controls.press('quiet', 'touch-quiet')
  expect(controls.take().quiet).toBe(false)
})

test('the stick walks where the camera looks and never faster than full speed', () => {
  expect(toWorld(0, 1, 0).z).toBeCloseTo(1)
  expect(toWorld(0, 1, Math.PI / 2).x).toBeCloseTo(1)
  expect(Math.hypot(...Object.values(toWorld(1, 1, 0.7)))).toBeCloseTo(1)
})

test('item buttons reach the rules once for each press', () => {
  const controls = playing()
  for (const action of ['next', 'drop', 'place'] as const) controls.press(action, 'key')
  expect(controls.take()).toMatchObject({ next: true, drop: true, place: true })
  expect(controls.take()).toMatchObject({ next: false, drop: false, place: false })
})

test('holding heavy attack aims where the camera looks, and letting go stops', () => {
  const controls = playing()
  expect(controls.take().aim).toBeUndefined()
  controls.yaw = Math.PI / 2
  controls.press('heavy', 'mouse-2')
  controls.take()
  expect(controls.take().aim!.x).toBeCloseTo(1)
  controls.release('heavy', 'mouse-2')
  expect(controls.take().aim).toBeUndefined()
})

test('reload reaches the rules once for each press', () => {
  const controls = playing()
  controls.press('reload', 'KeyR')
  expect(controls.take().reload).toBe(true)
  expect(controls.take().reload).toBe(false)
})

/** Just enough of a page for `listen`. */
function onPage(isLockRefused: boolean) {
  let asked = 0
  const [page, screen] = [new EventTarget(), Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown, exitPointerLock: () => (screen.pointerLockElement = null),
  })]
  const canvas = Object.assign(new EventTarget(), {
    requestPointerLock: () => (asked += 1) && isLockRefused ? Promise.reject(new Error('refused')) : Promise.resolve(),
  }) as unknown as HTMLCanvasElement
  const before = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, { window: page, document: screen })
  let pauses = 0
  const controls = new Controls(() => settings, { onMenu: nothing, onPause: () => (pauses += 1), onMap: nothing, onDevice: nothing })
  controls.mode = 'play'
  const stop = controls.listen(canvas)
  return {
    controls, canvas, page, screen, pauses: () => pauses, asked: () => asked,
    close() {
      stop()
      Object.assign(globalThis, before)
    },
  }
}

test('losing the window pauses and lets go of everything', () => {
  const { controls, page, pauses, close } = onPage(false)
  controls.stick = { right: 0, forward: 1 }
  page.dispatchEvent(new Event('blur'))
  close()
  expect(pauses()).toBe(1)
  expect(controls.stick.forward).toBe(0)
})

test('after a refused lock, clicks strike and still ask again until one is granted', async () => {
  const { controls, canvas, screen, asked, close } = onPage(true)
  const click = () => canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }))
  click()
  expect(controls.take().attack).toBe(false)
  await Promise.resolve()
  await Promise.resolve()
  click()
  expect(controls.take().attack).toBe(true)
  expect(asked()).toBe(2)
  Object.assign(screen, { pointerLockElement: canvas })
  screen.dispatchEvent(new Event('pointerlockchange'))
  Object.assign(screen, { pointerLockElement: null })
  click()
  close()
  expect(controls.take().attack).toBe(false)
})

test('a lock that comes after the round has stopped is given back', () => {
  const { controls, canvas, screen, close } = onPage(false)
  const lock = () => {
    screen.pointerLockElement = canvas
    screen.dispatchEvent(new Event('pointerlockchange'))
  }
  lock()
  expect(screen.pointerLockElement).toBe(canvas)
  controls.setMode('menu')
  lock()
  close()
  expect(screen.pointerLockElement).toBeNull()
})

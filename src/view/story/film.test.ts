import { expect, test } from 'bun:test'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { openFilm, placeCamera, secondsFor, type Shot } from './film.ts'

const shapes = [1280 / 800, 844 / 390, 390 / 844, 667 / 375]
const shot: Shot = { from: [0, 1.5, 2], at: [0, 1.2, 0], fov: 32, width: 1 }

test.each(shapes)('a screen %f wide keeps what the shot needs', aspect => {
  for (const fits of [false, true]) {
    const camera = new PerspectiveCamera(50, aspect)
    placeCamera(camera, { ...shot, height: 0.5, fits })
    camera.updateMatrixWorld()
    for (const [x, y] of [[-0.49, 0], [0.49, 0], [0, 0.22], [0, -0.22]] as const) {
      const seen = new Vector3(shot.at[0] + x, shot.at[1] + y, shot.at[2]).project(camera)
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThanOrEqual(1.02)
    }
  }
})

test('a risen target sits above the middle', () => {
  const camera = new PerspectiveCamera(50, 1.6)
  placeCamera(camera, { ...shot, rise: 0.1 })
  camera.updateMatrixWorld()
  expect(new Vector3(...shot.at).project(camera).y).toBeCloseTo(0.2)
})

test('beats follow each other, and one that waits stays until it is told to go on', () => {
  const film = openFilm([{ shot, line: 'Hello.' }, { shot, waits: true }, { shot, seconds: 1 }])
  film.update(secondsFor(film.beat) + 0.01)
  film.update(60)
  expect(film.index).toBe(1)
  film.next()
  film.update(0.5)
  expect(film.isDone).toBe(false)
  film.update(0.6)
  expect(film.isDone).toBe(true)
  expect(film.shot).toEqual(shot)
})

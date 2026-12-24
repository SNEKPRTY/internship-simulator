import { expect, test } from 'bun:test'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { combatRules } from '../combat/rules.ts'
import { barriersFor, crossSeam, flights, keepClear, placeInBuilding, rooms, solids, walls } from '../simulation/geometry.ts'
import { pick, seededRandom } from '../simulation/random.ts'
import { createSimulation } from '../simulation/simulation.ts'
import { openFollowCamera } from './camera.ts'

const { state } = createSimulation(1, 'normal')
const { nia } = state.interns
// June starts beside the door that these walks go through, and the camera steps aside for people. That has its own tests.
state.interns.june.position = { x: 23, z: 23 }
const barriers = barriersFor(state.open)
const boxes = [...walls.map(bounds => ({ bounds, height: 9 })), ...solids]

type Pose = { x: number; z: number; yaw: number; pitch: number }

/** Open floor in every room. */
const starts = [{ x: 7, z: 2 }, { x: 4, z: 9 }, { x: 16.2, z: 6 }, { x: 23, z: 3 }, { x: 6.5, z: 19 }, { x: 11.5, z: 20 }, { x: 19.2, z: 16 }, { x: 22.5, z: 14 }]

/** Follow a path frame by frame, and report the largest jump and how often Nia left the picture. */
function film(path: Iterable<Pose>) {
  const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 80)
  const follow = openFollowCamera(camera)
  const last = new Vector3()
  const report = { frames: 0, largestJump: 0, jumps: 0, inside: 0, tooHigh: 0, lost: 0 }
  for (const { x, z, yaw, pitch } of path) {
    nia.position = { x, z }
    follow.update(state, { yaw, pitch, lessMotion: false }, 1 / 60)
    camera.updateMatrixWorld()
    const { x: cameraX, y, z: cameraZ } = camera.position
    const jump = report.frames ? camera.position.distanceTo(last) : 0
    report.largestJump = Math.max(report.largestJump, jump)
    if (jump > 1) report.jumps++
    last.copy(camera.position)
    report.frames++
    if (y > 2.45) report.tooHigh++
    if (boxes.some(({ bounds, height }) =>
      y < height && cameraX > bounds.minX && cameraX < bounds.maxX && cameraZ > bounds.minZ && cameraZ < bounds.maxZ)) report.inside++
    const isSeen = [0.9, 1.3, 1.6].some(height => {
      const nowAt = placeInBuilding({ x, z })
      const seen = new Vector3(nowAt.x, nowAt.y + height, z).project(camera)
      return Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1 && seen.z < 1
    })
    if (!isSeen) report.lost++
  }
  return report
}

test('with a wall right behind her, the picture shows her head and somebody who comes towards her', () => {
  // The lobby's outer wall is at z 0, and she faces away from it.
  for (const z of [0.45, 0.5, 0.8, 1.2])
    for (const pitch of [-0.2, 0, 0.3]) {
      const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 80)
      const follow = openFollowCamera(camera)
      nia.position = { x: 7, z }
      for (let frame = 0; frame < 120; frame++) follow.update(state, { yaw: 0, pitch, lessMotion: false }, 1 / 60)
      camera.updateMatrixWorld()
      const heightOnScreen = (metresAhead: number, height: number) => new Vector3(7, height, z + metresAhead).project(camera).y
      expect(Math.abs(heightOnScreen(0, 1.6))).toBeLessThan(1)
      for (const metres of [1.5, 3, 6]) expect(Math.abs(heightOnScreen(metres, 1.3))).toBeLessThan(1)
    }
})

function* line(from: Pose, to: Pose, metresPerSecond = 3, sway = 0): Generator<Pose> {
  const frames = Math.hypot(to.x - from.x, to.z - from.z) / metresPerSecond * 60
  for (let frame = 0; frame <= frames; frame++) {
    const share = frame / frames
    yield {
      x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share,
      yaw: from.yaw + Math.sin(frame / 9) * sway, pitch: from.pitch,
    }
  }
}

test('walking through a door never throws the camera about or puts it in the wall above', () => {
  // The door between the lobby and the meeting suite runs from z 2 to z 4 at x 14.
  for (const z of [2.4, 2.6, 3, 3.4, 3.6])
    for (const pitch of [-0.6, -0.25, 0, 0.4])
      for (const way of [1, -1]) {
        const at = (x: number): Pose => ({ x, z, pitch, yaw: way * Math.PI / 2 })
        const report = film(way > 0 ? line(at(11), at(16.8), 3, 0.05) : line(at(16.8), at(11), 3, 0.05))
        expect(report).toMatchObject({ inside: 0, tooHigh: 0, lost: 0 })
        expect(report.largestJump).toBeLessThan(0.6)
      }
})

test('Nia stays in the picture on long walks through every room, and the camera stays out of everything', () => {
  const random = seededRandom(9)
  const total = { frames: 0, inside: 0, lost: 0, jumps: 0 }
  function* wander(): Generator<Pose> {
    let place = pick(random, starts)
    let yaw = random() * 7
    let turn = 0
    const pitch = random() * 0.9 - 0.5
    for (let frame = 0; frame < 900; frame++) {
      if (frame % 45 === 0) turn = (random() - 0.5) * 3
      yaw += turn / 60
      const next = keepClear(crossSeam(place, { x: place.x + Math.sin(yaw) * 0.05, z: place.z + Math.cos(yaw) * 0.05 }, state.open), barriers)
      if (Math.hypot(next.x - place.x, next.z - place.z) < 0.02) yaw += 0.05
      place = next
      yield { ...place, yaw, pitch }
    }
  }
  for (let run = 0; run < 24; run++) {
    const report = film(wander())
    total.frames += report.frames
    total.inside += report.inside
    total.lost += report.lost
    total.jumps += report.jumps
  }
  expect(total.inside).toBe(0)
  expect(total.lost / total.frames).toBeLessThan(0.002)
  // Six minutes of play. A corner that passes between Nia and the camera still pulls it in at once.
  expect(total.jumps).toBeLessThan(45)
})

test('aiming brings the camera in smoothly, beside the shoulder that shots leave from', () => {
  nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: false }
  const back = () => nia.position.x - camera.position.x
  follow.update(state, look, 1 / 60)
  const far = back()
  nia.isAiming = true
  follow.update(state, look, 1 / 60)
  expect(back()).toBeGreaterThan(far * 0.8)
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeLessThan(1.7)
  expect(camera.position.z - nia.position.z).toBeCloseTo(combatRules.pistol.shoulder)
  nia.isAiming = false
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeCloseTo(far, 1)
})

test('with less motion, aiming leaves the camera where it is', () => {
  nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: true }
  follow.update(state, look, 1 / 60)
  const before = camera.position.clone()
  nia.isAiming = true
  for (let frame = 0; frame < 60; frame++) follow.update(state, look, 1 / 60)
  nia.isAiming = false
  expect(camera.position.distanceTo(before)).toBeLessThan(0.01)
})

test('somebody who stands face to face with Nia is not hidden behind her', () => {
  const { aaron } = state.interns
  const before = aaron.position
  nia.position = { x: 7, z: 6 }
  for (const metres of [1.2, 1.6, 2.4]) {
    aaron.position = { x: 7, z: 6 + metres }
    const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 80)
    const follow = openFollowCamera(camera)
    for (let frame = 0; frame < 120; frame++) follow.update(state, { yaw: 0, pitch: 0, lessMotion: false }, 1 / 60)
    const { x, z } = camera.position
    // How far the line of sight to his chest passes from her middle.
    const [dx, dz] = [aaron.position.x - x, aaron.position.z - z]
    const passes = Math.abs(dx * (nia.position.z - z) - dz * (nia.position.x - x)) / Math.hypot(dx, dz)
    expect(passes).toBeGreaterThan(0.25)
  }
  aaron.position = before
})

test('on every stair, whichever way she looks, Nia stays in the picture and the camera stays out of the floors', () => {
  const every = rooms.map(({ id }) => id)
  const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 80)
  const bad: string[] = []
  let frames = 0
  for (const { foot, head } of flights)
    for (let turn = 0; turn < 8; turn++)
      for (const pitch of [-0.4, 0, 0.3])
        for (const isUp of [true, false]) {
          const follow = openFollowCamera(camera)
          const yaw = turn * Math.PI / 4
          const end = isUp ? foot : head
          let place = { x: (end.minX + end.maxX) / 2 + (isUp ? -0.5 : 0.5), z: (foot.minZ + foot.maxZ) / 2 }
          for (let frame = 0; frame < 150; frame++) {
            place = crossSeam(place, { x: place.x + (isUp ? 0.05 : -0.05), z: place.z }, every)
            const round = { ...state, open: every, roundRooms: every, interns: { ...state.interns, nia: { ...nia, position: place } } }
            follow.update(round, { yaw, pitch, lessMotion: false }, 1 / 60)
            camera.updateMatrixWorld()
            const at = placeInBuilding(place)
            const { x, y, z } = camera.position
            frames++
            const where = `${foot.minX.toFixed(0)} ${isUp ? 'up' : 'down'} turn ${turn} pitch ${pitch}`
            const isBeside = z < foot.minZ - 0.01 || z > foot.maxZ + 0.01
            // Between a ceiling and the floor above it.
            if (isBeside && [[-1.2, 0], [4, 4.5]].some(([low, high]) => y > low! && y < high!)) bad.push(`${where}: in the floor at ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`)
            const isSeen = [0.9, 1.3, 1.6].some(height => {
              const seen = new Vector3(at.x, at.y + height, at.z).project(camera)
              return Math.abs(seen.x) < 1 && Math.abs(seen.y) < 1 && seen.z < 1
            })
            if (!isSeen) bad.push(`${where}: lost at ${at.x.toFixed(1)}`)
          }
        }
  expect(frames).toBeGreaterThan(20_000)
  expect([bad.length, ...new Set(bad)].slice(0, 12)).toEqual([0])
})

/** Film Nia standing still while Aaron follows a path, and report the largest jump. */
function filmAaron(path: Iterable<{ x: number; z: number }>, from: { x: number; z: number }, yaw: number) {
  const { aaron } = state.interns
  const before = aaron.position
  nia.position = from
  const camera = new PerspectiveCamera(62, 16 / 9, 0.05, 80)
  const follow = openFollowCamera(camera)
  const report = { largestJump: 0, places: [] as Vector3[] }
  for (const at of path) {
    aaron.position = at
    follow.update(state, { yaw, pitch: 0, lessMotion: false }, 1 / 60)
    const last = report.places.at(-1)
    if (last) report.largestJump = Math.max(report.largestJump, camera.position.distanceTo(last))
    report.places.push(camera.position.clone())
  }
  aaron.position = before
  return report
}

test('the camera glides when somebody runs across in front of Nia', () => {
  const across = Array.from({ length: 160 }, (_, frame) => ({ x: 3 + frame * 0.05, z: 7.5 }))
  const { largestJump, places } = filmAaron(across, { x: 7, z: 6 }, 0)
  expect(largestJump).toBeLessThan(0.12)
  // It did step aside on the way.
  expect(Math.abs(places[80]!.x - places[0]!.x)).toBeGreaterThan(0.1)
})

test('the camera does not give away somebody behind a wall', () => {
  // A wall runs along x = 14 here.
  const here = Array.from({ length: 60 }, () => ({ x: 15.1, z: 15.5 }))
  const far = Array.from({ length: 60 }, () => ({ x: 24, z: 2 }))
  const from = { x: 13, z: 15.5 }
  const [near, away] = [here, far].map(path => filmAaron(path, from, Math.PI / 2).places.at(-1)!)
  expect(near!.distanceTo(away!)).toBeLessThan(0.001)
})

test('aiming brings the camera in smoothly, beside the shoulder that shots leave from', () => {
  nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: false }
  const back = () => nia.position.x - camera.position.x
  follow.update(state, look, 1 / 60)
  const far = back()
  nia.isAiming = true
  follow.update(state, look, 1 / 60)
  expect(back()).toBeGreaterThan(far * 0.8)
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeLessThan(1.7)
  expect(camera.position.z - nia.position.z).toBeCloseTo(combatRules.pistol.shoulder)
  nia.isAiming = false
  for (let frame = 0; frame < 90; frame++) follow.update(state, look, 1 / 60)
  expect(back()).toBeCloseTo(far, 1)
})

test('with less motion, aiming leaves the camera where it is', () => {
  nia.position = { x: 8, z: 21 }
  const camera = new PerspectiveCamera()
  const follow = openFollowCamera(camera)
  const look = { yaw: Math.PI / 2, pitch: 0, lessMotion: true }
  follow.update(state, look, 1 / 60)
  const before = camera.position.clone()
  nia.isAiming = true
  for (let frame = 0; frame < 60; frame++) follow.update(state, look, 1 / 60)
  nia.isAiming = false
  expect(camera.position.distanceTo(before)).toBeLessThan(0.01)
})

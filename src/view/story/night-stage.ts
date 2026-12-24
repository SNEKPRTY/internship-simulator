import * as THREE from 'three/webgpu'
import { newMemory, pages, pagesOnDesk, type Memory } from '../../story/memory.ts'
import { openActor, openPerson } from '../figures/figures.ts'
import type { Outfit } from '../figures/mannequin.ts'
import type { Pose, PoseInput } from '../figures/pose.ts'
import type { Stage } from '../view.ts'
import { placeCamera, type Shot } from './film.ts'
import { deskHeight, openNightSet } from './night-set.ts'
import { causeSpot, openCalendar, openClock, openLastPage, openLog, openMonitor, openPage, openPhone, openReport, rowSpot, sendSpots, type Sheet, type Spot } from './papers.ts'

/** Which evening it is: the missing file, somebody's messy handoff, or a call about a Saturday. */
export type NightStory = 'file' | 'handoff' | 'saturday'
export type NiaPose = 'reads' | 'looks up' | 'tired' | 'on the phone'
/** What the set can do. A beat names one of these when it begins. */
export type NightCue = NiaPose | 'straightens' | 'checks the signature' | 'visitor leaves' | 'priya answers'
/** A button's place on the screen, as shares from the top left. */
export type ScreenSpot = Spot & { id: string }

const seated: Pose = {
  pelvis: [0, 0, 0], thigh_l: [-1.5, 0.08, 0], thigh_r: [-1.5, -0.08, 0], calf_l: [1.45, 0, 0], calf_r: [1.45, 0, 0], foot_l: [0, 0, 0], foot_r: [0, 0, 0],
}
const niaPoses: Record<string, Pose> = {
  reads: {
    ...seated, spine_01: [0.12, 0, 0], spine_04: [0.16, 0, 0], head: [0.32, 0, 0],
    upperarm_l: [-0.8, 0, -0.05], lowerarm_l: [-0.8, -0.5, 0], upperarm_r: [-0.8, 0, 0.05], lowerarm_r: [-0.8, 0.5, 0],
  },
  'looks up': {
    ...seated, spine_01: [0.03, 0, 0], spine_04: [0.04, 0, 0], head: [-0.16, 0, 0],
    upperarm_l: [-0.7, 0, -0.05], lowerarm_l: [-0.8, -0.5, 0], upperarm_r: [-0.7, 0, 0.05], lowerarm_r: [-0.8, 0.5, 0],
  },
  tired: {
    ...seated, spine_01: [0.2, 0, 0], spine_04: [0.24, 0, -0.06], head: [0.36, 0, -0.14],
    upperarm_l: [-1.05, 0, -0.1], lowerarm_l: [-2.2, -0.55, 0], upperarm_r: [-0.8, 0, 0.05], lowerarm_r: [-0.8, 0.7, 0],
  },
}
niaPoses['on the phone'] = { ...niaPoses.tired, spine_01: [0.05, 0, 0], spine_04: [0.05, 0, 0], head: [-0.02, 0.12, -0.12], upperarm_l: [-0.85, 0, -0.05], lowerarm_l: [-2.4, -0.35, 0] }
const waiting: Pose = {
  spine_03: [0.06, 0, 0], head: [0.14, 0, 0], upperarm_l: [-0.12, 0, -0.1], lowerarm_l: [-0.95, -0.72, 0], upperarm_r: [-0.16, 0, 0.1], lowerarm_r: [-1.02, 0.72, 0],
}
const raisesHand: Pose = { ...niaPoses['looks up'], upperarm_r: [-0.4, 0, -0.9], lowerarm_r: [-0.3, 0, -1.7] }
const suit: Outfit = { skin: 0xb98a6c, hair: 0x77736c, jacket: 0x343c46, trousers: 0x272c33, shoes: 0x14110f, accent: 0xdfe1da, style: 'cropped', tie: 0x6e2f35 }
const teammate: Outfit = { skin: 0xc48a63, hair: 0x5a3a22, jacket: 0x4d5f86, trousers: 0x33373b, shoes: 0x1b1917, accent: 0xe8e2d6, style: 'short' }
const priyaLook: Outfit = { skin: 0x9a6241, hair: 0x15110f, jacket: 0xb98a3e, trousers: 0x2c2f33, shoes: 0x171514, accent: 0xf0e6d4, style: 'ponytail' }
const still: PoseInput = { motion: 'idle', speed: 0, injured: false }

type Rest = { x: number; z: number; turn: number; lift?: number }
/** Desk places are seen from Nia's chair: x to the right, z towards Nia. */
const wideDesk: Record<string, Rest> = {
  quote: { x: -0.5, z: 0.1, turn: 0.05 }, letter: { x: -0.25, z: 0.08, turn: -0.04 }, changes: { x: 0, z: 0.11, turn: 0.03 }, notes: { x: 0.25, z: 0.08, turn: -0.05 },
  file: { x: 0.54, z: 0.1, turn: 0 },
}
const tallDesk: Record<string, Rest> = {
  quote: { x: -0.12, z: -0.24, turn: 0.04 }, letter: { x: 0.12, z: -0.25, turn: -0.03 }, changes: { x: -0.12, z: 0.04, turn: -0.03 }, notes: { x: 0.12, z: 0.03, turn: 0.04 },
  file: { x: 0, z: 0.32, turn: 0 },
}

const messyDesk: Record<string, Rest> = {
  quote: { x: -0.27, z: 0.02, turn: 0.62 }, letter: { x: 0.02, z: -0.09, turn: -0.44 }, changes: { x: 0.14, z: 0.14, turn: 0.23 }, notes: { x: -0.08, z: 0.16, turn: -0.95 },
}

const deskCentre = 0.4
const onDesk = (x: number, z: number): [number, number, number] => [-x, deskHeight, deskCentre - z]
const readingShot = ({ x, z }: Rest, width: number, height: number): Shot => {
  const at = onDesk(x, z)
  return { at, from: [at[0], at[1] + 1, at[2] - 0.34], fov: 34, width: width * 1.06, height: height * 1.5, fits: true, rise: 0.035 }
}

export type NightShots = ReturnType<typeof shotsFor>
/** Every shot of the scene. Close-ups depend on how the desk is laid out. */
function shotsFor(isTall: boolean) {
  const monitor: Shot = { at: [0.42, 1.06, 0.62], from: [0.3, 1.14, -0.4], fov: 34, width: 0.56, height: 0.44, fits: true, rise: 0.03 }
  return {
    arrive: { from: [-0.95, 2.3, 3.9], at: [0, 1, 0.1], fov: 34, width: 1.7 },
    arriveNear: { from: [-0.5, 2, 3], at: [0, 1, 0], fov: 32, width: 1.6 },
    overNia: { from: [-0.42, 1.38, -1.15], at: [0.28, 1.36, 2.1], fov: 34, width: 1.1 },
    overNiaNear: { from: [-0.4, 1.36, -0.95], at: [0.3, 1.38, 2.1], fov: 32, width: 1 },
    manager: { from: [0.02, 1.12, 0.62], at: [0.32, 1.5, 2.1], fov: 34, width: 0.75 },
    managerNear: { from: [0.05, 1.14, 0.8], at: [0.32, 1.52, 2.1], fov: 34, width: 0.7 },
    nia: { from: [-0.34, 1.16, 1.1], at: [-0.02, 1.03, -0.3], fov: 30, width: 0.7 },
    niaNear: { from: [-0.27, 1.14, 0.92], at: [-0.02, 1.04, -0.3], fov: 29, width: 0.62 },
    alone: { from: [2.6, 2.3, -1.7], at: [0, 1, 1.9], fov: 48, width: 2.2 },
    aloneFar: { from: [2.9, 2.5, -1.9], at: [0, 1, 1.9], fov: 48, width: 2.2 },
    late: { from: [-0.8, 2.2, 3.6], at: [0, 0.95, 0.1], fov: 34, width: 1.6 },
    lateNear: { from: [-0.4, 1.95, 2.8], at: [0, 0.95, 0], fov: 32, width: 1.5 },
    across: { from: [0.75, 1.5, -1.25], at: [-1.7, 1.05, 4.4], fov: 40, width: 2.6 },
    acrossNear: { from: [0.6, 1.45, -1.1], at: [-2.3, 1.05, 5.2], fov: 34, width: 2.4 },
    friend: { from: [-1.75, 1.5, 5.75], at: [-3.25, 1.12, 6.95], fov: 34, width: 1 },
    friendNear: { from: [-1.95, 1.45, 5.95], at: [-3.25, 1.13, 6.95], fov: 33, width: 0.9 },
    mess: readingShot({ x: -0.03, z: 0.04, turn: 0 }, isTall ? 0.52 : 0.7, 0.44),
    signature: readingShot({ x: 0, z: 0.05, turn: 0 }, 0.3, 0.28),
    log: readingShot({ x: 0, z: 0.06, turn: 0 }, 0.42, 0.33),
    pages: isTall ? { ...readingShot({ x: 0, z: 0.02, turn: 0 }, 0.47, 0.5), rise: -0.015 } : readingShot({ x: 0.02, z: 0.09, turn: 0 }, 1.3, 0.28),
    monitor,
  } satisfies Record<string, Shot>
}

export function openNightStage(story: NightStory = 'file'): Stage & {
  shots: NightShots
  film(shot: Shot): void
  cue(name: string): void
  show(memory: Memory): void
  spots(): ScreenSpot[]
} {
  const set = openNightSet()
  const { scene } = set
  const camera = new THREE.PerspectiveCamera(34, 1, 0.03, 40)
  const nia = openActor('nia')
  nia.object.position.set(0, 0, -0.36)
  const visitor = story === 'handoff' ? openPerson('teammate', teammate) : openPerson('manager', suit)
  const boss = new THREE.Group().add(visitor.object)
  boss.position.set(0.32, 0, 2.1)
  boss.rotation.y = Math.PI + 0.12
  const friend = openPerson('priya', priyaLook)
  const priya = new THREE.Group().add(friend.object)
  priya.position.set(-3.3, 0, 7.05)
  priya.rotation.y = Math.PI - 0.45
  scene.add(nia.object, boss, priya)

  // Papers lie in a group that is turned to face Nia.
  const desk = new THREE.Group()
  desk.position.set(0, deskHeight, deskCentre)
  desk.rotation.y = Math.PI
  scene.add(desk)
  const log = openLog()
  const report = openReport()
  const phone = openPhone()
  const clock = openClock(story === 'handoff' ? '5:45 pm' : story === 'saturday' ? '9:40 pm' : undefined)
  const lastPage = openLastPage()
  const monitor = story === 'saturday' ? openCalendar() : openMonitor()
  const papers = new Map(pages.map(page => [page.id, openPage(page)]))
  const sheets: Sheet[] = [log, report, phone, clock, monitor, lastPage, ...papers.values()]
  const folderLook = new THREE.MeshLambertMaterial({ color: 0xb08a55 })
  const folder = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.006, 0.3), folderLook)
  const metal = new THREE.MeshLambertMaterial({ color: 0x141918 })
  const solid = (size: [number, number, number], place: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), metal)
    mesh.position.set(...place)
    mesh.castShadow = true
    return mesh
  }
  folder.receiveShadow = folder.castShadow = true
  desk.add(folder, log.mesh, report.mesh, lastPage.mesh, ...[...papers.values()].map(({ mesh }) => mesh))
  const handset = new THREE.Group().add(solid([0.086, 0.166, 0.008], [0, 0, -0.005]), phone.mesh)
  handset.rotation.set(-Math.PI / 2, 0, 0.35)
  handset.position.set(-0.76, 0.01, 0.16)
  const computer = new THREE.Group().add(solid([0.55, 0.34, 0.025], [0, 0, -0.014]), solid([0.05, 0.2, 0.03], [0, -0.22, -0.03]), solid([0.24, 0.012, 0.16], [0, -0.314, 0]), monitor.mesh)
  computer.position.set(-0.42, 0.32, -0.24)
  computer.rotation.y = 0.12
  const timer = new THREE.Group().add(solid([0.18, 0.07, 0.05], [0, 0, -0.026]), clock.mesh)
  timer.position.set(0.3, 0.036, -0.36)
  timer.rotation.y = -0.2
  desk.add(handset, computer, timer)
  const screenGlow = new THREE.PointLight(0x9fd0e6, 0.25, 2.2, 1.5)
  screenGlow.position.set(0.36, 1.1, 0.35)
  const phoneGlow = new THREE.PointLight(0xbfe0ff, 0, 1, 1.5)
  phoneGlow.position.set(0.76, 0.9, 0.24)
  // What the lit desk throws back at Nia's face.
  const bounce = new THREE.PointLight(0xffc593, 0.55, 1.6, 1.4)
  bounce.position.set(-0.12, 0.92, 0.3)
  // Enough light from the desk to read the face of whoever stands in front of it.
  const visitorLight = new THREE.PointLight(0xffdcb8, 1.1, 1.9, 1.3)
  visitorLight.position.set(-0.25, 1.45, 0.95)
  scene.add(screenGlow, phoneGlow, bounce, visitorLight)

  let memory = newMemory
  let niaPose: NiaPose = 'reads'
  let leftFor: number | undefined
  let answeredFor: number | undefined
  let hasLeft = story === 'saturday'
  let isStraight = false
  let hasTurned = false
  let isReading = false
  let shots = shotsFor(false)
  let isTall = false
  const point = new THREE.Vector3()
  const earSide = new THREE.Vector3(-0.02, 0.07, 0.02)

  const restOf = (id: string): Rest => {
    if (story === 'handoff') {
      const order = pages.findIndex(page => page.id === id)
      return isStraight ? { x: 0, z: 0.05, turn: 0, lift: 0.002 + order * 0.002 } : { ...messyDesk[id]!, lift: 0.002 + order * 0.002 }
    }
    const layout = isTall ? tallDesk : wideDesk
    const place = memory.placed.indexOf(id)
    return place < 0 ? layout[id]! : { ...layout.file!, lift: 0.008 + place * 0.002, turn: (place % 2 ? 1 : -1) * 0.015 }
  }
  const lay = (mesh: THREE.Object3D, { x, z, turn, lift = 0.002 }: Rest, share = 1) => {
    mesh.position.lerp(point.set(x, lift, z), share)
    mesh.rotation.set(-Math.PI / 2, 0, turn)
  }
  const isRebuilding = () => story === 'file' && (memory.step === 'rebuild' || memory.step === 'ask' || memory.step === 'done')
  function layDesk(share: number) {
    const sorting = isRebuilding()
    for (const [id, { mesh }] of papers) {
      mesh.visible = sorting || story === 'handoff'
      if (mesh.visible) lay(mesh, restOf(id), share)
    }
    folder.visible = sorting
    const { x, z } = (isTall ? tallDesk : wideDesk).file!
    folder.position.set(x, 0.003, z)
    log.mesh.visible = story === 'file' && memory.step === 'log'
    report.mesh.visible = story === 'file' && !sorting && !log.mesh.visible
    lastPage.mesh.visible = hasTurned
    lay(lastPage.mesh, { x: 0, z: 0.05, turn: 0, lift: 0.012 })
    lay(log.mesh, { x: 0, z: 0.06, turn: 0 })
    lay(report.mesh, { x: 0, z: 0.06, turn: 0 })
    if (story === 'file') handset.position.set(isTall && sorting ? -0.34 : -0.78, 0.01, isTall && sorting ? 0.3 : 0.16)
    // On a tall screen the pages need the place in front of the computer.
    computer.position.x = isTall && memory.step === 'rebuild' ? -0.62 : -0.42
  }

  const spotOn = (sheet: Sheet, id: string, { left, top, width, height }: Spot): ScreenSpot => {
    const [wide, high] = sheet.size
    let [minX, minY, maxX, maxY] = [1, 1, 0, 0]
    sheet.mesh.updateWorldMatrix(true, false)
    for (const [across, down] of [[left, top], [left + width, top], [left, top + height], [left + width, top + height]] as const) {
      point.set((across - 0.5) * wide, (0.5 - down) * high, 0).applyMatrix4(sheet.mesh.matrixWorld).project(camera)
      minX = Math.min(minX, (point.x + 1) / 2)
      maxX = Math.max(maxX, (point.x + 1) / 2)
      minY = Math.min(minY, (1 - point.y) / 2)
      maxY = Math.max(maxY, (1 - point.y) / 2)
    }
    return { id, left: minX, top: minY, width: maxX - minX, height: maxY - minY }
  }
  const whole: Spot = { left: 0, top: 0, width: 1, height: 1 }

  for (const sheet of sheets) sheet.write(memory)
  layDesk(1)
  return {
    scene, camera,
    get shots() { return shots },
    get isPage() { return isReading },
    film(shot) {
      placeCamera(camera, shot)
      camera.updateMatrixWorld()
      // The desk is seen through Nia's eyes, so Nia is not in the picture.
      nia.object.visible = !shot.fits
      isReading = shot.fits === true
      handset.visible = story !== 'saturday' || !shot.fits
    },
    cue(name) {
      if (name === 'visitor leaves') leftFor ??= 0
      else if (name === 'priya answers') answeredFor ??= 0
      else if (name === 'straightens') isStraight = true
      else if (name === 'checks the signature') hasTurned = true
      else if (name in niaPoses) niaPose = name as NiaPose
    },
    show(next) {
      const before = memory
      memory = next
      for (const sheet of [log, report, phone, clock, monitor]) sheet.write(memory)
      phoneGlow.intensity = memory.placed.length >= 2 ? 0.7 : 0
      layDesk(before.step === memory.step || memory.step === 'ask' ? 0 : 1)
    },
    spots() {
      if (memory.step === 'log') return ['signed-out', 'returned', 'blank', 'missing'].map((id, index) => spotOn(log, id, rowSpot(index)))
      if (memory.step === 'cause') return ['priya', 'devon', 'unknown'].map((id, index) => spotOn(report, id, causeSpot(index)))
      if (memory.step === 'rebuild')
        return pagesOnDesk.filter(({ id }) => !memory.placed.includes(id)).map(({ id }) => spotOn(papers.get(id)!, id, whole))
      if (memory.step === 'ask') return ['send', 'alone'].map((id, index) => spotOn(monitor, id, sendSpots[index]!))
      return []
    },
    update(seconds) {
      nia.update(seconds, { ...still, pose: niaPoses[niaPose] })
      if (niaPose === 'on the phone') {
        nia.jointAt('hand_l', point)
        desk.worldToLocal(point.add(earSide))
        handset.position.copy(point)
        handset.rotation.set(0.15, Math.PI / 2, 0.1)
      }
      if (leftFor !== undefined) leftFor += seconds
      if (answeredFor !== undefined) answeredFor += seconds
      const gone = leftFor ?? 0
      const isWalking = gone > 0.5 && !hasLeft
      if (isWalking) {
        boss.rotation.y += (0.03 - boss.rotation.y) * Math.min(1, seconds * 5)
        boss.position.z += seconds * 1.35
        boss.position.x += (0.1 - boss.position.x) * Math.min(1, seconds)
        hasLeft = boss.position.z > 9
      }
      boss.visible = !hasLeft && !isRebuilding()
      visitorLight.visible = boss.visible
      visitor.update(seconds, isWalking ? { ...still, motion: 'walk', speed: 1.35 } : { ...still, pose: waiting })
      const off = (after: number) => (isRebuilding() || gone > after ? 0 : 1)
      if (story === 'handoff') set.setLights(0.7, 0.8, 1)
      else if (story === 'saturday') set.setLights(0, 0.25, 0.12)
      else set.setLights(0.1 * off(1.6), 0.8 * off(2.9), 0.12 + 0.88 * off(5.2))
      // Up close the lamp would wash out the writing.
      set.lamp.setOn(isReading ? 0.5 : 1)
      // It flickers once before it holds.
      const lit = answeredFor ?? 0
      set.setFarLamp(lit > 0.9 && !(lit > 1 && lit < 1.12) ? 1 : 0)
      priya.visible = story === 'file'
      friend.update(seconds, { ...still, pose: lit > 1.8 ? raisesHand : niaPoses['looks up'] })
      layDesk(Math.min(1, seconds * 9))
    },
    resize(aspect) {
      camera.aspect = aspect
      isTall = aspect < 1
      shots = shotsFor(isTall)
      layDesk(1)
    },
    dispose() {
      nia.dispose()
      visitor.dispose()
      friend.dispose()
      for (const sheet of sheets) sheet.dispose()
      for (const part of [handset, computer, timer]) part.traverse(each => each instanceof THREE.Mesh && each.geometry.dispose())
      folder.geometry.dispose()
      folderLook.dispose()
      metal.dispose()
      set.dispose()
    },
  }
}
export type NightStage = ReturnType<typeof openNightStage>

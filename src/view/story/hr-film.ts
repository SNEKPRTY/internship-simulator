import * as THREE from 'three/webgpu'
import type { InternId } from '../../simulation/types.ts'
import { nameOfIntern } from '../../story/words.ts'
import type { Parting } from '../../story/parting.ts'
import { openActor } from '../figures/figures.ts'
import type { Pose } from '../figures/pose.ts'
import type { Stage } from '../view.ts'
import { openFilm, placeCamera, type Beat, type Shot } from './film.ts'
import { openHrRoom, seats } from './hr-room.ts'

const letter: Shot = { from: [-0.86, 1.4, 0.98], at: [-0.6, 0.78, 0.2], fov: 42, width: 0.7 }
/** In the lobby. Behind Nia, the room is still lit and the smile has not moved. */
const callShot: Shot = { from: [7.7, 1.56, 1.75], at: [5.3, 1.42, 0.5], fov: 34, width: 1.4 }
const lobby = [5.35, 0, 0.12] as const

export const hrBeats = (parting?: Parting): readonly Beat[] => [
  {
    shot: { from: [0, 1.95, 5.1], at: [0, 1.1, -0.4], fov: 38, width: 2.5 },
    to: { from: [0, 1.75, 4.2], at: [0, 1.1, -0.4], fov: 38, width: 2.5 }, seconds: 4,
  },
  {
    // From beside the coordinator, so both chairs show, and an empty one too.
    shot: { from: [0.45, 1.62, -1.25], at: [-0.05, 1.02, 1.3], fov: 40, width: 2.3 },
    to: { from: [0.45, 1.56, -1.05], at: [-0.02, 1.02, 1.3], fov: 40, width: 2.3 }, seconds: parting ? 5 : 3.5,
    ...(parting && { speaker: nameOfIntern[parting.speaker], line: parting.line }),
  },
  {
    shot: { from: [-0.3, 1.33, 0.6], at: [0, 1.33, -0.9], fov: 30, width: 0.6 },
    to: { from: [-0.12, 1.36, 0.15], at: [0, 1.36, -0.9], fov: 30, width: 0.5 },
    speaker: 'HR', line: 'There you are, Nia! I hope you enjoyed the trip.', seconds: 5,
  },
  { shot: letter, speaker: 'HR', line: 'I just need one signature.', waits: true, cue: 'envelope' },
  { shot: { ...letter, from: [-0.68, 1.3, 0.62] }, waits: true, cue: 'letter' },
  { shot: callShot, speaker: 'Nia', line: 'Mama? Can you come and sit with me for a while?', seconds: 5, cue: 'call' },
  {
    shot: callShot, to: { ...callShot, from: [8, 1.6, 2.1] },
    speaker: 'Her mother', line: 'I’m getting my keys. Stay right there.', seconds: 5, cue: 'call',
  },
  {
    shot: { ...callShot, from: [8, 1.6, 2.1] }, speaker: 'Nia', line: 'They gave me the offer. I’ll tell you when you get here.', seconds: 6, cue: 'call',
  },
]

const seated: Pose = {
  thigh_l: [-1.48, 0, 0.06], thigh_r: [-1.48, 0, -0.06], calf_l: [1.45, 0, 0], calf_r: [1.45, 0, 0],
  upperarm_l: [-0.42, 0, -0.06], upperarm_r: [-0.42, 0, 0.06], lowerarm_l: [-0.75, 0, 0], lowerarm_r: [-0.75, 0, 0],
}
const tired: Pose = { ...seated, spine_03: [0.14, 0, 0], head: [0.12, 0, 0] }
const calling: Pose = {
  upperarm_l: [-1.33, -0.17, 0.12], lowerarm_l: [-2.38, -0.13, 0.83], spine_03: [0.08, 0, 0], head: [0.12, 0, 0],
  upperarm_r: [-0.2, 0, 0.02], lowerarm_r: [-1.1, 0.9, 0],
}

/** The meeting with Human Resources and the call home, on a set of its own. */
export function openHrFilm(beside: InternId | undefined, parting: Parting | undefined, isStill: boolean) {
  const film = openFilm(hrBeats(parting), isStill)
  const room = openHrRoom(beside ? 2 : 1)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 40)
  const nia = openActor('nia')
  const other = beside && openActor(beside)
  const guests = [nia, ...(other ? [other] : [])]
  for (const [index, { object }] of guests.entries()) {
    object.position.set(...seats[index]!)
    object.rotation.y = Math.PI
    room.scene.add(object)
  }
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.19, 0.085), new THREE.MeshStandardMaterial({ color: 0xc9d2cc, roughness: 0.4 }))
  phone.visible = false
  const offset = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  room.scene.add(phone)
  const keyLight = new THREE.PointLight(0xd9efe4, 0, 5)
  keyLight.position.set(6.7, 2.5, -0.5)
  room.scene.add(keyLight)

  function callHome() {
    nia.object.position.set(...lobby)
    nia.object.rotation.y = 1.15
    if (other) other.object.visible = false
    phone.visible = true
    room.isWatchingWindow = true
    keyLight.intensity = 7
  }

  const stage: Stage = {
    scene: room.scene, camera,
    get isPage() { return film.beat.cue === 'envelope' || film.beat.cue === 'letter' },
    update(seconds) {
      const isCalling = film.beat.cue === 'call'
      if (isCalling && !phone.visible) callHome()
      nia.update(seconds, { motion: 'idle', speed: 0, injured: false, pose: isCalling ? calling : tired })
      other?.update(seconds, { motion: 'idle', speed: 0, injured: false, pose: { ...seated, head: [0, parting?.isWarm ? 0.6 : -0.45, 0] } })
      if (isCalling) {
        nia.jointAt('hand_l', phone.position)
        // Along her cheek, from the ear towards the mouth, with the fingers behind it.
        const facing = nia.object.rotation.y
        phone.position.add(offset.set(0.0, 0.015, 0.055).applyAxisAngle(up, facing))
        phone.rotation.set(-0.35, facing + 0.25, 0, 'YXZ')
      }
      room.update(seconds)
      placeCamera(camera, film.shot)
    },
    resize(aspect) {
      camera.aspect = aspect
    },
    dispose() {
      for (const guest of guests) guest.dispose()
      phone.geometry.dispose()
      phone.material.dispose()
      room.dispose()
    },
  }
  return { film, stage }
}

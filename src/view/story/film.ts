import type { PerspectiveCamera } from 'three/webgpu'

export type Place = readonly [x: number, y: number, z: number]
export type Shot = {
  from: Place
  at: Place
  /** Degrees from top to bottom. A narrow screen widens it to keep `width` in the picture. */
  fov: number
  /** Metres across that every screen has to show around the target. */
  width?: number
  /** Metres up and down that every screen has to show. */
  height?: number
  /** Move along the line to the target until width and height just fit. For things to read. */
  fits?: boolean
  /** How far the target sits above the middle, as a share of the screen. */
  rise?: number
}
/** One camera shot, with at most one line in it. */
export type Beat = {
  shot: Shot
  /** Where the camera ends up. It holds still when this is missing. */
  to?: Shot
  /** Where and when, for the shot that opens a scene. */
  place?: string
  speaker?: string
  line?: string
  /** A line has a reading time of its own when this is missing. */
  seconds?: number
  /** Hold the shot until the scene goes on by itself, for something the player has to do. */
  waits?: boolean
  /** What the set should do when this beat begins. */
  cue?: string
}

const widest = 76
const radians = Math.PI / 180
const mix = (from: number, to: number, share: number) => from + (to - from) * share
const mixPlace = (from: Place, to: Place, share: number): Place =>
  [mix(from[0], to[0], share), mix(from[1], to[1], share), mix(from[2], to[2], share)]
export const ease = (share: number) => {
  const held = Math.min(1, Math.max(0, share))
  return held * held * (3 - 2 * held)
}

export const mixShots = (from: Shot, to: Shot, share: number): Shot => ({
  ...to,
  from: mixPlace(from.from, to.from, share), at: mixPlace(from.at, to.at, share), fov: mix(from.fov, to.fov, share),
  width: mix(from.width ?? 0, to.width ?? 0, share), height: mix(from.height ?? 0, to.height ?? 0, share),
  rise: mix(from.rise ?? 0, to.rise ?? 0, share),
})

/** Long enough to read the line twice at an easy pace. */
export const secondsFor = ({ seconds, line }: Beat) => seconds ?? (line ? Math.max(2.2, 1.3 + line.length * 0.062) : 2)

/** The field of view and the distance that keep a shot's width and height on a screen of this shape. */
export function frameShot({ from, at, fov, width = 0, height = 0, fits }: Shot, aspect: number) {
  const metres = Math.hypot(from[0] - at[0], from[1] - at[1], from[2] - at[2])
  const half = Math.max(height, width / aspect) / 2
  if (fits) return { fov, metres: half / Math.tan((fov / 2) * radians) }
  return { fov: Math.min(Math.max(widest, fov), Math.max(fov, (2 * Math.atan(half / metres)) / radians)), metres }
}

export function placeCamera(camera: PerspectiveCamera, shot: Shot) {
  const { from, at, rise = 0 } = shot
  const { fov, metres } = frameShot(shot, camera.aspect)
  const share = metres / Math.hypot(from[0] - at[0], from[1] - at[1], from[2] - at[2])
  camera.position.set(...mixPlace(at, from, share))
  camera.lookAt(...at)
  camera.fov = fov
  // The offset works in any unit, as long as the shape stays the same.
  camera.setViewOffset(camera.aspect * 1000, 1000, 0, rise * 1000, camera.aspect * 1000, 1000)
}

/** Plays beats one after another. It holds the last picture once it is done. */
export function openFilm(beats: readonly Beat[], isStill = false) {
  let index = 0
  let elapsed = 0
  const beat = () => beats[Math.min(index, beats.length - 1)]!
  return {
    get beat() { return beat() },
    get index() { return index },
    /** How much of the beat is over, from 0 to 1. */
    get progress() { return Math.min(1, elapsed / secondsFor(beat())) },
    get isDone() { return index >= beats.length },
    get shot(): Shot {
      const { shot, to } = beat()
      return to && !isStill ? mixShots(shot, to, ease(index < beats.length ? elapsed / secondsFor(beat()) : 1)) : shot
    },
    update(seconds: number) {
      if (index >= beats.length) return
      elapsed += seconds
      if (!beat().waits && elapsed >= secondsFor(beat())) this.next()
    },
    next() {
      if (index >= beats.length) return
      index += 1
      if (index < beats.length) elapsed = 0
    },
  }
}
export type Film = ReturnType<typeof openFilm>

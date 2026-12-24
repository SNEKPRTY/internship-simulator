import * as THREE from 'three/webgpu'

export type SurfaceKind = 'concrete' | 'screed' | 'tile' | 'fabric' | 'plaster' | 'steel' | 'wood' | 'paint'
/** Colour with roughness in alpha, and the slope of the surface. */
export type SurfaceTextures = { colour: THREE.DataTexture; slope: THREE.DataTexture; metres: number }

type Sample = { tone: number; warmth?: number; rough: number; height: number }
type Recipe = { metres: number; pixels: number; relief: number; sample(u: number, v: number): Sample }

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const step = (low: number, high: number, value: number) => {
  const share = clamp((value - low) / (high - low))
  return share * share * (3 - 2 * share)
}
function hash(x: number, y: number, seed: number) {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

/** Value noise that repeats after a whole number of cells, so a texture tiles without a seam. */
function noise(u: number, v: number, columns: number, rows: number, seed: number) {
  const x = u * columns
  const y = v * rows
  const left = Math.floor(x)
  const low = Math.floor(y)
  const shareX = (x - left) * (x - left) * (3 - 2 * (x - left))
  const shareY = (y - low) * (y - low) * (3 - 2 * (y - low))
  const at = (column: number, row: number) =>
    hash(((left + column) % columns + columns) % columns, ((low + row) % rows + rows) % rows, seed)
  return (at(0, 0) * (1 - shareX) + at(1, 0) * shareX) * (1 - shareY)
    + (at(0, 1) * (1 - shareX) + at(1, 1) * shareX) * shareY
}
const layered = (u: number, v: number, cells: number, seed: number) =>
  noise(u, v, cells, cells, seed) * 0.5 + noise(u, v, cells * 2, cells * 2, seed + 1) * 0.3
  + noise(u, v, cells * 4, cells * 4, seed + 2) * 0.2

/** Distance to the nearest line of an even grid, in the same units as the spacing. */
const toLine = (value: number, spacing: number) => {
  const share = value / spacing - Math.floor(value / spacing)
  return Math.min(share, 1 - share) * spacing
}

const recipes: Record<SurfaceKind, Recipe> = {
  concrete: {
    metres: 4, pixels: 1024, relief: 0.55,
    sample(u, v) {
      const x = u * 4
      const y = v * 4
      const board = Math.floor(y / 0.125)
      const boardTone = hash(board, Math.floor(x / 2 + (board % 2) * 0.5) % 2, 3) - 0.5
      const grain = noise(u, v, 12, 512, 7) - 0.5
      const lip = 1 - step(0, 0.006, toLine(y, 0.125))
      const joint = 1 - step(0.004, 0.012, Math.min(toLine(x, 2), toLine(y, 1)))
      const hole = Math.hypot(toLine(x - 0.35, 1) , toLine(y - 0.25, 0.5))
      const isTie = 1 - step(0.018, 0.024, hole)
      const pores = step(0.8, 0.9, noise(u, v, 190, 190, 11)) * step(0.5, 0.75, noise(u, v, 24, 24, 12))
      const streak = step(0.52, 0.85, noise(u, v, 46, 3, 21)) * step(0.3, 0.8, noise(u, v, 5, 5, 22))
      const cloud = layered(u, v, 6, 31) - 0.5
      return {
        tone: 0.93 + boardTone * 0.13 + grain * 0.08 + cloud * 0.24 - lip * 0.1 - joint * 0.5 - isTie * 0.5
          - pores * 0.22 - streak * 0.17,
        warmth: cloud * 0.05 + streak * 0.03,
        rough: 0.86 - streak * 0.14,
        height: boardTone * 0.5 + grain * 0.35 + lip * 0.5 - joint * 2.6 - isTie * 2.4 - pores * 0.9,
      }
    },
  },
  screed: {
    metres: 4, pixels: 1024, relief: 0.25,
    sample(u, v) {
      const joint = 1 - step(0.003, 0.009, Math.min(toLine(u * 4, 4), toLine(v * 4, 4)))
      const cloud = layered(u, v, 5, 41) - 0.5
      const crack = 1 - step(0, 0.012, Math.abs(layered(u, v, 3, 47) - 0.5))
      const scuff = step(0.72, 0.9, noise(u, v, 60, 9, 51)) * step(0.5, 0.8, noise(u, v, 6, 6, 52))
      return {
        tone: 0.9 + cloud * 0.4 - joint * 0.5 - crack * 0.12 - scuff * 0.15 + (noise(u, v, 300, 300, 53) - 0.5) * 0.1,
        warmth: cloud * 0.03, rough: 0.42 + cloud * 0.5 + scuff * 0.2, height: -joint * 2 - crack * 0.6,
      }
    },
  },
  tile: {
    metres: 2.4, pixels: 1024, relief: 0.3,
    sample(u, v) {
      const joint = 1 - step(0.0025, 0.006, Math.min(toLine(u * 2.4, 0.6), toLine(v * 2.4, 0.6)))
      const own = hash(Math.floor(u * 4) % 4, Math.floor(v * 4) % 4, 61) - 0.5
      const chip = noise(u, v, 210, 210, 63)
      const chips = step(0.72, 0.8, chip) * 0.22 - step(0.74, 0.82, noise(u, v, 170, 170, 64)) * 0.3
      const wear = layered(u, v, 4, 66) - 0.5
      return {
        tone: 0.9 + own * 0.08 + chips + wear * 0.14 - joint * 0.5, warmth: (chip - 0.5) * 0.06,
        rough: 0.24 + wear * 0.3 + joint * 0.5, height: -joint * 2,
      }
    },
  },
  fabric: {
    metres: 2, pixels: 512, relief: 0.8,
    sample(u, v) {
      const column = Math.floor(u * 4) % 4
      const row = Math.floor(v * 4) % 4
      const turned = (column + row) % 2 === 0
      const thread = turned ? noise(u, v, 256, 40, 71) : noise(u, v, 40, 256, 72)
      const joint = 1 - step(0.002, 0.008, Math.min(toLine(u * 2, 0.5), toLine(v * 2, 0.5)))
      const fleck = step(0.86, 0.95, noise(u, v, 230, 230, 73))
      return {
        tone: 0.8 + (thread - 0.5) * 0.5 + (turned ? 0.05 : -0.05) + fleck * 0.35 - joint * 0.3
          + (layered(u, v, 3, 75) - 0.5) * 0.2,
        rough: 0.97, height: thread,
      }
    },
  },
  plaster: {
    metres: 2.4, pixels: 512, relief: 0.6,
    sample(u, v) {
      const rail = 1 - step(0.012, 0.018, Math.min(toLine(u * 2.4, 0.6), toLine(v * 2.4, 0.6)))
      const own = hash(Math.floor(u * 4) % 4, Math.floor(v * 4) % 4, 81) - 0.5
      const holes = step(0.72, 0.85, noise(u, v, 170, 170, 83))
      const damp = step(0.66, 0.9, noise(u, v, 3, 3, 85)) * layered(u, v, 6, 86)
      return {
        tone: 0.9 + own * 0.07 - holes * 0.2 * (1 - rail) - damp * 0.3 + rail * 0.05, warmth: damp * 0.16,
        rough: 0.92, height: rail * 1.4 - holes * 0.5,
      }
    },
  },
  steel: {
    metres: 2, pixels: 512, relief: 0.12,
    sample(u, v) {
      const brushed = noise(u, v, 256, 6, 91) - 0.5
      const mark = step(0.78, 0.92, noise(u, v, 11, 40, 93)) * step(0.4, 0.8, noise(u, v, 6, 6, 94))
      return {
        tone: 0.92 + brushed * 0.1 - mark * 0.2 + (layered(u, v, 5, 95) - 0.5) * 0.14,
        rough: 0.46 + mark * 0.3, height: brushed,
      }
    },
  },
  wood: {
    metres: 2, pixels: 512, relief: 0.14,
    sample(u, v) {
      const wave = noise(u, v, 3, 9, 101) * 2.2
      const rings = Math.sin((v * 9 + wave) * Math.PI * 4)
      const fibre = noise(u, v, 14, 256, 103) - 0.5
      return {
        tone: 0.88 + rings * 0.07 + fibre * 0.26, warmth: 0.03 - fibre * 0.04, rough: 0.48 + fibre * 0.2, height: fibre,
      }
    },
  },
  paint: {
    metres: 1, pixels: 128, relief: 0.1,
    sample: (u, v) => ({ tone: 0.97 + (layered(u, v, 6, 111) - 0.5) * 0.08, rough: 0.6, height: noise(u, v, 60, 60, 113) }),
  },
}

function finish(texture: THREE.DataTexture) {
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

export function makeSurfaceTextures(kind: SurfaceKind): SurfaceTextures {
  const { pixels, metres, relief, sample } = recipes[kind]
  const colour = new Uint8Array(pixels * pixels * 4)
  const heights = new Float32Array(pixels * pixels)
  for (let row = 0; row < pixels; row += 1)
    for (let column = 0; column < pixels; column += 1) {
      const index = row * pixels + column
      const { tone, warmth = 0, rough, height } = sample((column + 0.5) / pixels, (row + 0.5) / pixels)
      heights[index] = height
      colour[index * 4] = clamp((tone + warmth) * 0.8) * 255
      colour[index * 4 + 1] = clamp(tone * 0.8) * 255
      colour[index * 4 + 2] = clamp((tone - warmth) * 0.8) * 255
      colour[index * 4 + 3] = clamp(rough) * 255
    }
  const slope = new Uint8Array(pixels * pixels * 4)
  for (let row = 0; row < pixels; row += 1)
    for (let column = 0; column < pixels; column += 1) {
      const at = (across: number, up: number) =>
        heights[(row + up + pixels) % pixels * pixels + (column + across + pixels) % pixels]!
      const index = (row * pixels + column) * 4
      slope[index] = clamp(0.5 - (at(1, 0) - at(-1, 0)) * relief * 0.25) * 255
      slope[index + 1] = clamp(0.5 - (at(0, 1) - at(0, -1)) * relief * 0.25) * 255
      slope[index + 2] = 255
      slope[index + 3] = 255
    }
  return {
    metres,
    colour: finish(new THREE.DataTexture(colour, pixels, pixels)),
    slope: finish(new THREE.DataTexture(slope, pixels, pixels)),
  }
}

/** Broad, soft patches that stop a repeated texture from looking repeated. */
export function makePatches() {
  const pixels = 128
  const data = new Uint8Array(pixels * pixels * 4)
  for (let index = 0; index < pixels * pixels; index += 1) {
    const [u, v] = [(index % pixels) / pixels, Math.floor(index / pixels) / pixels]
    data.set([layered(u, v, 5, 201) * 255, layered(u, v, 9, 211) * 255, noise(u, v, 24, 2, 221) * 255, 255], index * 4)
  }
  return finish(new THREE.DataTexture(data, pixels, pixels))
}

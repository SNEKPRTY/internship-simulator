import * as THREE from 'three/webgpu'

export const deskHeight = 0.74
export type Lamp = { light: THREE.SpotLight; shade: THREE.MeshBasicMaterial; setOn(share: number): void; object: THREE.Group }

const dark = 0x07090a
const box = (material: THREE.Material, [w, h, d]: readonly number[], [x, y, z]: readonly number[]) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x!, y!, z!)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** The city at night, a long way down. The same every time. */
function openCity() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const to = canvas.getContext('2d')!
  const sky = to.createLinearGradient(0, 0, 0, 256)
  sky.addColorStop(0, '#0a1420')
  sky.addColorStop(1, '#2b3a49')
  to.fillStyle = sky
  to.fillRect(0, 0, 1024, 256)
  for (let tower = 0; tower < 26; tower++) {
    const left = tower * 41 - 8
    const high = 60 + ((tower * 73) % 130)
    to.fillStyle = tower % 2 ? '#0a1016' : '#0e161e'
    to.fillRect(left, 256 - high, 38 + ((tower * 17) % 16), high)
    for (let row = 0; row < high / 11 - 1; row++)
      for (let column = 0; column < 4; column++) {
        if ((tower * 31 + row * 17 + column * 47 + row * column * 5) % 7 > 1) continue
        to.fillStyle = (tower + row) % 3 ? '#c99b58' : '#9fb9c4'
        to.fillRect(left + 5 + column * 9, 262 - high + row * 11, 5, 5)
      }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function openLamp(casts: boolean): Lamp {
  const object = new THREE.Group()
  const metal = new THREE.MeshLambertMaterial({ color: 0x20302b })
  const shade = new THREE.MeshBasicMaterial({ color: 0xffd9a0 })
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 0.13, 24, 1, true), metal)
  metal.side = THREE.DoubleSide
  cone.position.set(0.16, 0.5, 0)
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.115, 24).rotateX(Math.PI / 2), shade)
  bulb.position.set(0.16, 0.445, 0)
  const arm = box(metal, [0.02, 0.5, 0.02], [0.05, 0.27, 0])
  arm.rotation.z = -0.35
  object.add(cone, bulb, arm, box(metal, [0.16, 0.025, 0.16], [-0.03, 0.012, 0]))
  const light = new THREE.SpotLight(0xffc98c, 0, 7, 1.15, 0.75, 1.6)
  light.position.set(0.16, 0.44, 0)
  light.target.position.set(0.32, 0, 0.05)
  light.castShadow = casts
  light.shadow.mapSize.set(1024, 1024)
  light.shadow.camera.near = 0.05
  light.shadow.bias = -0.002
  light.shadow.radius = 4
  object.add(light, light.target)
  return {
    light, shade, object,
    setOn(share) {
      light.intensity = 3.4 * share
      shade.color.setHex(0xffd9a0).multiplyScalar(0.02 + share)
    },
  }
}

/**
 * The open office upstairs, after hours. Nia's desk stands at the origin and Nia sits behind it, facing +Z.
 * The Manager comes from a lit doorway at the far end, and Priya's desk is across the floor.
 */
export function openNightSet() {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(dark)
  scene.fog = new THREE.Fog(dark, 7, 17)
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a6846 })
  const metal = new THREE.MeshLambertMaterial({ color: 0x2a302e })
  const cloth = new THREE.MeshLambertMaterial({ color: 0x55625c })
  const wall = new THREE.MeshLambertMaterial({ color: 0x747d76 })
  const floor = new THREE.MeshLambertMaterial({ color: 0x3d4441 })
  const screen = new THREE.MeshLambertMaterial({ color: 0x0b0f10 })
  const files = [0x8c8a7c, 0x6f2f2a, 0x2f4a55].map(color => new THREE.MeshLambertMaterial({ color }))

  scene.add(
    box(floor, [16, 0.1, 16], [0, -0.05, 4]), box(wall, [16, 0.1, 16], [0, 2.95, 4]),
    box(wall, [16, 1, 0.2], [0, 0.4, -2.3]), box(wall, [16, 0.6, 0.2], [0, 2.7, -2.3]),
    box(wall, [6.4, 3, 0.2], [-3.9, 1.4, 9]), box(wall, [6, 3, 0.2], [3.9, 1.4, 9]), box(wall, [1.7, 0.7, 0.2], [0.1, 2.6, 9]),
    box(wall, [0.2, 3, 16], [-7, 1.4, 4]), box(wall, [0.2, 3, 16], [7, 1.4, 4]),
  )
  const city = openCity()
  const view = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.6), new THREE.MeshBasicMaterial({ map: city, fog: false }))
  view.position.set(0, 1.6, -3)
  scene.add(view)
  for (let post = -7; post <= 7; post += 1.75) scene.add(box(metal, [0.06, 1.6, 0.08], [post, 1.65, -2.3]))

  // Nia's desk, then the rest of the floor.
  const addDesk = (x: number, z: number) => {
    scene.add(
      box(wood, [2, 0.04, 0.95], [x, deskHeight - 0.02, z]), box(metal, [0.05, 0.7, 0.85], [x - 0.94, 0.35, z]),
      box(metal, [0.05, 0.7, 0.85], [x + 0.94, 0.35, z]),
    )
  }
  addDesk(0, 0.4)
  scene.add(box(cloth, [0.05, 1.25, 1.5], [1.25, 0.62, 0.3]))
  for (const [x, z] of [[-3.4, 0.4], [3.6, 0.4], [-3.4, 3.4], [3.6, 3.4], [-3.4, 6.2], [3.6, 6.2]] as const) {
    addDesk(x, z)
    const side = x > 0 ? -1 : 1
    scene.add(
      box(screen, [0.52, 0.32, 0.03], [x + 0.55 * side, 1.05, z + 0.1]),
      box(metal, [0.05, 0.16, 0.05], [x + 0.55 * side, 0.82, z + 0.12]),
      box(files[Math.abs(Math.round(x + z)) % 3]!, [0.26, 0.3, 0.09], [x - 0.6 * side, 0.89, z + 0.2]),
    )
    // Priya sits on the far side of the last desk and needs a clear view.
    if (z < 6) scene.add(box(cloth, [2.1, 1.2, 0.05], [x, 0.6, z + 0.55]))
  }
  // Clutter that says somebody has been here since the morning.
  scene.add(
    box(files[1]!, [0.07, 0.31, 0.25], [0.95, 0.895, 0.5]), box(files[2]!, [0.08, 0.29, 0.25], [0.87, 0.885, 0.5]),
  )
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.1, 18), new THREE.MeshLambertMaterial({ color: 0xc9cdc2 }))
  cup.position.set(-0.86, deskHeight + 0.05, 0.42)
  cup.castShadow = true
  scene.add(cup)
  const addChair = (x: number, z: number, turn: number) => {
    const chair = new THREE.Group()
    chair.add(box(metal, [0.46, 0.07, 0.44], [0, 0.4, 0]), box(metal, [0.42, 0.5, 0.06], [0, 0.82, -0.26]), box(metal, [0.07, 0.38, 0.07], [0, 0.19, 0]), box(metal, [0.5, 0.04, 0.07], [0, 0.04, 0]), box(metal, [0.07, 0.04, 0.5], [0, 0.04, 0]))
    chair.position.set(x, 0, z)
    chair.rotation.y = turn
    scene.add(chair)
  }
  addChair(0, -0.42, 0)
  addChair(-3.3, 7.1, Math.PI)

  scene.add(new THREE.HemisphereLight(0x7f97ad, 0x2a2620, 0.55))
  const moon = new THREE.DirectionalLight(0x7fa0c4, 0.5)
  moon.position.set(-2, 3, -5)
  scene.add(moon)

  // Two rows of ceiling lights that somebody switches off on the way out.
  const tubes = [1.6, 5].map(z => {
    const glow = new THREE.MeshBasicMaterial({ color: 0xe4f1e6 })
    const light = new THREE.PointLight(0xdcefe2, 0, 9, 1.7)
    light.position.set(0.2, 2.6, z)
    scene.add(light)
    for (const x of [-3.4, 0.2, 3.6]) {
      const tube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.16), glow)
      tube.position.set(x, 2.84, z)
      scene.add(tube)
    }
    return { glow, light }
  })
  const doorGlow = new THREE.MeshBasicMaterial({ color: 0xc4dccf, fog: false })
  const doorway = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.3), doorGlow)
  doorway.position.set(0.1, 1.15, 9.05)
  doorway.rotation.y = Math.PI
  scene.add(doorway)
  const doorLight = new THREE.PointLight(0xc4e4d2, 0, 14, 1.3)
  doorLight.position.set(0.1, 1.9, 7.6)
  scene.add(doorLight)

  const lamp = openLamp(true)
  lamp.object.position.set(-0.72, deskHeight, 0.72)
  lamp.object.rotation.y = 0.55
  const farLamp = openLamp(false)
  farLamp.object.position.set(-3.95, deskHeight, 6.3)
  const farGlow = new THREE.PointLight(0xffc98c, 0, 5, 1.4)
  farGlow.position.set(-3.6, 1.25, 5.9)
  scene.add(lamp.object, farLamp.object, farGlow)

  return {
    scene, lamp,
    /** From 0, off, to 1, for each row of ceiling lights and the doorway. */
    setLights(near: number, far: number, door: number) {
      for (const [index, share] of [near, far].entries()) {
        tubes[index]!.light.intensity = 9 * share
        tubes[index]!.glow.color.setHex(0xe4f1e6).multiplyScalar(0.03 + 0.97 * share)
      }
      doorLight.intensity = 16 * door
      doorGlow.color.setHex(0xc4dccf).multiplyScalar(0.03 + 0.97 * door)
    },
    setFarLamp(share: number) {
      farLamp.setOn(share)
      farGlow.intensity = 5 * share
    },
    dispose() {
      city.dispose()
      const materials = new Set<THREE.Material>()
      scene.traverse(each => {
        if (!(each instanceof THREE.Mesh)) return
        each.geometry.dispose()
        materials.add(each.material)
      })
      for (const material of materials) material.dispose()
      lamp.light.dispose()
      farLamp.light.dispose()
    },
  }
}
export type NightSet = ReturnType<typeof openNightSet>

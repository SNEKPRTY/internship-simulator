// The room where the firm hands out return offers. X runs right, and the guests sit at positive Z.
import * as THREE from 'three/webgpu'

export type HrRoom = {
  scene: THREE.Scene
  /** Where the two guests sit, facing the desk. The first is Nia's. */
  seats: readonly [THREE.Object3D, THREE.Object3D]
  /** What the camera looks at. */
  marks: { smile: THREE.Vector3; envelope: THREE.Vector3; besideChair: THREE.Vector3 }
  update(seconds: number): void
  dispose(): void
}

type Size = [width: number, height: number, depth: number]
type Place = [x: number, y: number, z: number]
const deskTop = 0.76
const paint = (color: number, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const glow = (color: number) => new THREE.MeshBasicMaterial({ color })

/** Everything is lit by the ceiling and one brass lamp, so the coordinator's face stays in the dark. */
export function openHrRoom(envelopes: 1 | 2): HrRoom {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0a0e0c)
  const concrete = paint(0x858b81)
  const floor = paint(0x4b514b, 0.35)
  const cabinet = paint(0x8f968b)
  const steel = paint(0xa4aaa4, 0.3, 0.8)
  const wood = paint(0x7d6550, 0.6)
  const brass = paint(0xb88a3c, 0.35, 0.7)
  const paper = paint(0xb9bcb2)
  const cloth = paint(0x756c61)
  const dark = paint(0x1c211e)
  const pen = paint(0x2744a0, 0.7)
  const leaf = paint(0x4f6140)
  const light = glow(0xf2fbef)

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, [x, y, z]: Place, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const box = (size: Size, material: THREE.Material, place: Place, parent?: THREE.Object3D) =>
    add(new THREE.BoxGeometry(...size), material, place, parent)

  // The shell: poured walls with their joints, a polished floor and two fluorescent panels.
  box([8, 0.1, 8.4], floor, [0, -0.05, 1.4])
  box([8, 0.1, 8.4], concrete, [0, 3.25, 1.4])
  box([8, 3.2, 0.2], concrete, [0, 1.6, -2.7])
  box([8, 3.2, 0.2], concrete, [0, 1.6, 5.6])
  box([0.2, 3.2, 8.4], concrete, [-4, 1.6, 1.4])
  for (const x of [-2, 0, 2]) box([0.015, 3.2, 0.01], dark, [x, 1.6, -2.597])
  box([8, 0.015, 0.01], dark, [0, 1.9, -2.597])
  for (const x of [-3, -1, 1, 3]) for (const y of [1.4, 2.4])
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 12).rotateX(Math.PI / 2), dark, [x, y, -2.595])
  for (const x of [-0.95, 0.95]) {
    box([1.8, 0.06, 0.34], steel, [x, 3.18, -0.5])
    box([1.7, 0.02, 0.24], light, [x, 3.14, -0.5])
  }

  // A window onto the lobby that still has its queue ropes out.
  box([0.2, 1, 8.4], concrete, [4, 0.5, 1.4])
  box([0.2, 0.5, 8.4], concrete, [4, 2.95, 1.4])
  box([0.2, 1.7, 4.4], concrete, [4, 1.85, 3.4])
  box([0.2, 1.7, 0.7], concrete, [4, 1.85, -2.35])
  add(new THREE.PlaneGeometry(9, 6).rotateY(-Math.PI / 2), paint(0x3c5a53), [9, 2, 0])
  for (const z of [-2.2, -0.4, 1.4]) box([0.7, 5, 0.7], paint(0x2c423d), [7, 2, z])
  for (const z of [-1.6, 0.6]) box([1.6, 0.04, 0.2], light, [6.4, 3, z])
  const lobbyLight = new THREE.PointLight(0xa8e0d0, 14, 8)
  lobbyLight.position.set(5.6, 2.4, -0.4)

  // The firm's rising columns, framed, above the cabinets.
  box([2.3, 1.15, 0.05], brass, [0, 2.32, -2.56])
  box([2.22, 1.07, 0.05], paper, [0, 2.32, -2.545])
  for (let step = 0; step < 6; step++) {
    const height = 0.14 + step * 0.13
    box([0.25, height, 0.02], step % 2 ? cabinet : cloth, [-0.7 + step * 0.28, 1.9 + height / 2, -2.51])
  }
  box([5.4, 0.92, 0.5], cabinet, [0, 0.46, -2.33])
  box([5.5, 0.05, 0.56], concrete, [0, 0.945, -2.32])
  for (const x of [-1.8, -0.9, 0, 0.9, 1.8]) box([0.012, 0.86, 0.01], dark, [x, 0.47, -2.075])
  for (let binder = 0; binder < 5; binder++) box([0.085, 0.34, 0.26], paper, [-2.35 + binder * 0.1, 1.14, -2.32])
  box([0.5, 0.13, 0.32], paper, [2.1, 1.035, -2.32])
  box([0.44, 0.13, 0.3], paper, [2.12, 1.165, -2.32])

  // The desk, with one envelope for each person who got out here.
  box([3.1, 0.05, 1.05], wood, [0, deskTop - 0.025, 0])
  box([2.9, 0.68, 0.05], wood, [0, 0.37, 0.4])
  for (const x of [-1.42, 1.42]) box([0.05, 0.7, 0.9], wood, [x, 0.36, 0])
  box([2.9, 0.05, 0.06], steel, [0, 0.025, 0.4])
  const envelopePlaces = envelopes === 2 ? [-0.62, 0.62] : [-0.62]
  const flap = new THREE.Shape([new THREE.Vector2(-0.16, 0), new THREE.Vector2(0.16, 0), new THREE.Vector2(0, -0.1)])
  const shade = paint(0x9aa092)
  for (const x of envelopePlaces) {
    box([0.32, 0.012, 0.21], paper, [x, deskTop + 0.006, 0.24])
    add(new THREE.ShapeGeometry(flap).rotateX(-Math.PI / 2), shade, [x, deskTop + 0.0135, 0.137])
  }
  const lampFoot: Place = [1.2, deskTop, -0.12]
  add(new THREE.CylinderGeometry(0.11, 0.12, 0.025, 28), brass, [lampFoot[0], deskTop + 0.012, lampFoot[2]])
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.42, 12), brass, [lampFoot[0], deskTop + 0.22, lampFoot[2]])
  add(new THREE.CapsuleGeometry(0.045, 0.34, 6, 16).rotateZ(Math.PI / 2), brass, [lampFoot[0] - 0.17, deskTop + 0.44, lampFoot[2]])
  const bulb = glow(0xffd08a)
  box([0.34, 0.012, 0.05], bulb, [lampFoot[0] - 0.17, deskTop + 0.398, lampFoot[2]])
  const lamp = new THREE.PointLight(0xffb04f, 1.7, 3.2)
  lamp.position.set(lampFoot[0] - 0.2, deskTop + 0.34, lampFoot[2] + 0.03)

  add(new THREE.CylinderGeometry(0.11, 0.09, 0.17, 20), concrete, [-1.22, deskTop + 0.085, -0.1])
  for (let blade = 0; blade < 9; blade++) {
    const mesh = add(new THREE.ConeGeometry(0.035, 0.36, 5).translate(0, 0.18, 0), leaf, [-1.22, deskTop + 0.15, -0.1])
    mesh.rotation.set(0.5 * Math.cos(blade * 2.4), 0, 0.5 * Math.sin(blade * 2.4))
  }

  // The coordinator is a shape against the light, with nothing in the face but the smile.
  const person = new THREE.Group()
  person.position.set(0, 0, -0.95)
  scene.add(person)
  const skin = glow(0x121815)
  const hair = glow(0x080b0a)
  const suit = paint(0x171d1a)
  box([0.62, 0.85, 0.1], cloth, [0, 1.02, -0.22], person)
  add(new THREE.CapsuleGeometry(0.17, 0.32, 8, 24).scale(1.2, 1, 0.72), suit, [0, 0.93, 0], person)
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(0.08, 18, 14), suit, [side * 0.205, 1.115, 0], person)
    const upper = add(new THREE.CapsuleGeometry(0.062, 0.25, 6, 14), suit, [side * 0.25, 0.99, 0.08], person)
    upper.rotation.set(-0.5, 0, side * 0.12)
    const fore = add(new THREE.CapsuleGeometry(0.05, 0.27, 6, 14).rotateX(Math.PI / 2), suit, [side * 0.18, deskTop + 0.06, 0.34], person)
    fore.rotation.y = -side * 0.45
    add(new THREE.SphereGeometry(0.052, 14, 10).scale(1, 0.6, 1.2), skin, [side * 0.06, deskTop + 0.045, 0.53], person)
  }
  const collar = new THREE.Shape([new THREE.Vector2(-0.06, 0.1), new THREE.Vector2(0.06, 0.1), new THREE.Vector2(0, -0.11)])
  add(new THREE.ShapeGeometry(collar), paper, [0, 1.12, 0.128], person)
  add(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 18), skin, [0, 1.25, 0], person)
  for (const side of [-1, 1]) box([0.014, 0.3, 0.004], pen, [side * 0.045, 1.06, 0.137], person).rotation.z = side * 0.24
  box([0.075, 0.1, 0.006], paper, [0, 0.87, 0.142], person)
  for (let step = 0; step < 3; step++) box([0.013, 0.016 + step * 0.014, 0.004], pen, [-0.018 + step * 0.018, 0.858 + step * 0.007, 0.147], person)
  const head = new THREE.Group()
  head.position.set(0, 1.4, 0.01)
  person.add(head)
  add(new THREE.SphereGeometry(0.105, 28, 22).scale(0.9, 1.18, 0.98), skin, [0, 0.03, 0], head)
  add(new THREE.SphereGeometry(0.112, 32, 24).scale(0.93, 1.1, 1), hair, [0, 0.062, -0.03], head)
  // Its middle hangs below its ends and comes forward with the face.
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.042, -0.022, 0.093), new THREE.Vector3(0, -0.058, 0.118), new THREE.Vector3(0.042, -0.022, 0.093),
  )
  add(new THREE.TubeGeometry(curve, 20, 0.0032, 6), glow(0xf4f6ee), [0, 0, 0], head)

  // Two guest chairs. Their backs face the camera's usual place.
  const seats = [-0.75, 0.75].map(x => {
    const chair = new THREE.Group()
    chair.position.set(x, 0, 1.35)
    chair.rotation.y = Math.PI
    scene.add(chair)
    box([0.56, 0.09, 0.52], cloth, [0, 0.44, 0], chair)
    box([0.56, 0.44, 0.08], cloth, [0, 0.76, -0.27], chair).rotation.x = -0.12
    for (const side of [-1, 1]) {
      const tube = new THREE.CatmullRomCurve3([[0.29, 0.64], [-0.25, 0.64], [-0.29, 0.03], [0.29, 0.03], [0.29, 0.64]]
        .map(([z, y]) => new THREE.Vector3(side * 0.32, y, z)), false, 'catmullrom', 0.05)
      add(new THREE.TubeGeometry(tube, 60, 0.014, 8), steel, [0, 0, 0], chair)
    }
    const seat = new THREE.Object3D()
    seat.position.set(x, 0, 1.35)
    seat.rotation.y = Math.PI
    scene.add(seat)
    return seat
  }) as [THREE.Object3D, THREE.Object3D]

  // Weak from the front and strong from above and behind.
  const ceiling = new THREE.SpotLight(0xe9f5e6, 42, 9, 1.15, 0.8, 1.6)
  ceiling.position.set(0, 3.1, -0.9)
  ceiling.target.position.set(0, 0, 0.1)
  const wash = new THREE.PointLight(0xdfeadb, 3, 7)
  wash.position.set(0, 2.9, -1.2)
  const front = new THREE.PointLight(0xc9d4c8, 5, 8)
  front.position.set(-1.5, 2.6, 3.4)
  scene.add(ceiling, ceiling.target, wash, front, lamp, lobbyLight, new THREE.HemisphereLight(0xcfdacf, 0x2a2f2b, 0.55))

  let time = 0
  return {
    scene, seats,
    marks: {
      smile: new THREE.Vector3(0, 1.38, -0.84), envelope: new THREE.Vector3(-0.62, deskTop, 0.24),
      besideChair: new THREE.Vector3(0.75, 0.9, 1.35),
    },
    update(seconds) {
      time += seconds
      // Barely alive: a slow breath, and a tilt of the head that lasts a little too long.
      person.position.y = 0.004 * Math.sin(time * 1.6)
      head.rotation.z = 0.1 * Math.max(0, Math.sin(time * 0.35)) ** 3
      ceiling.intensity = 42 * (Math.sin(time * 1.3) > 0.995 ? 0.72 : 1)
    },
    dispose() {
      const materials = new Set<THREE.Material>()
      scene.traverse(each => {
        if (!(each instanceof THREE.Mesh)) return
        each.geometry.dispose()
        materials.add(each.material)
      })
      for (const material of materials) material.dispose()
    },
  }
}

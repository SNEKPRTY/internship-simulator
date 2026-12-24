/** Places blueprint parts in a prop's own space: u runs along its width, v from its front (-) to its back (+). */
export type Finish = 'concrete' | 'tile' | 'wood' | 'plaster' | 'steel' | 'shutter' | 'glass' | 'fabric' | 'chrome' | 'brass' | 'iron' | 'rubber' | 'enamel' | 'emissive'
export type Turn = 0 | 1 | 2 | 3
export interface Look { finish: Finish, tint: string, opacity?: number, emissive?: number }
type Node = Record<string, unknown>

const round = (n: number) => Math.round(n * 1e4) / 1e4

export class Kit {
  readonly nodes: Node[] = []
  private x = 0
  private y = 0
  private z = 0
  private turn: Turn = 0
  readonly room: string
  /** The height of the room's floor in the building. */
  readonly floor: number

  constructor(room: string, floor = 0) {
    this.room = room
    this.floor = floor
  }

  /** Heights count from the room's floor. */
  at(x: number, y: number, z: number, turn: Turn = 0): this {
    return this.place(x, this.floor + y, z, turn)
  }

  private place(x: number, y: number, z: number, turn: Turn): this {
    Object.assign(this, { x, y, z, turn })
    return this
  }

  point(u: number, y: number, v: number): [number, number, number] {
    const [dx, dz] = [[u, v], [-v, u], [-u, -v], [v, -u]][this.turn]!
    return [round(this.x + dx!), round(this.y + y), round(this.z + dz!)]
  }

  /** Places a smaller prop on this one, keeping its turn, then returns to this prop's origin. */
  within(u: number, y: number, v: number, place: () => void): this {
    const home = { x: this.x, y: this.y, z: this.z, turn: this.turn }
    const [px, py, pz] = this.point(u, y, v)
    this.place(px, py, pz, home.turn)
    place()
    return this.place(home.x, home.y, home.z, home.turn)
  }

  private span(u0: number, y0: number, v0: number, u1: number, y1: number, v1: number): number[] {
    const a = this.point(u0, y0, v0), b = this.point(u1, y1, v1)
    return [...a.map((n, i) => Math.min(n, b[i]!)), ...a.map((n, i) => Math.max(n, b[i]!))]
  }

  private add(op: string, style: Look, rest: Node): this {
    this.nodes.push({ op, ...rest, style })
    return this
  }

  box(style: Look, u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, bevel = 0): this {
    const bounds = this.span(u0, y0, v0, u1, y1, v1)
    return bevel ? this.add('beveledBox', style, { bounds, bevel }) : this.add('box', style, { bounds })
  }

  /** A round part turned about a vertical axis from [height, radius] steps. */
  turned(style: Look, u: number, y: number, v: number, profile: [number, number][], segments = 14): this {
    return this.add('lathe', style, { origin: this.point(u, y, v), axis: 'y', profile, segments, capStart: true, capEnd: true })
  }

  tube(style: Look, radius: number, points: [number, number, number][], segments = 8): this {
    return this.add('tube', style, { points: points.map(p => this.point(...p)), radius, segments, capStart: true, capEnd: true })
  }

  prism(style: Look, y0: number, y1: number, loop: [number, number][]): this {
    const turned = loop.map(([u, v]) => { const p = this.point(u, 0, v); return [p[0], p[2]] })
    return this.add('prism', style, { loop: turned, y0: round(this.y + y0), y1: round(this.y + y1) })
  }
}

export const roomIds = ['G1', 'G2', 'G3', 'G4', 'U1', 'U2', 'U3', 'U4', 'B1', 'B2', 'B3', 'B4'] as const
export type RoomId = (typeof roomIds)[number]
export type LinkKind = 'door' | 'main stair' | 'service stair'
export type Link = { ends: readonly [RoomId, RoomId]; kind: LinkKind }

export const roomNames: Record<RoomId, string> = {
  G1: 'Lobby & reception',
  G2: 'Client meeting suite',
  G3: 'Visitor administration',
  G4: 'Mailroom & receiving',
  U1: 'Open office & gallery',
  U2: 'Copy & print',
  U3: 'Break room',
  U4: 'Boardroom',
  B1: 'Records',
  B2: 'Utility rooms',
  B3: 'Lockers & first aid',
  B4: 'Service hall & stockroom',
}

/** A round on one floor uses four rooms, and the full game uses them all. */
export const isWholeOffice = (rooms: readonly RoomId[]) => rooms.length === roomIds.length

const door = (from: RoomId, to: RoomId): Link => ({ ends: [from, to], kind: 'door' })

export const links: readonly Link[] = [
  door('U1', 'U2'), door('U2', 'U3'), door('U3', 'U4'), door('U4', 'U1'),
  door('G1', 'G2'), door('G2', 'G4'), door('G4', 'G3'), door('G3', 'G1'),
  door('B1', 'B2'), door('B2', 'B4'), door('B4', 'B3'), door('B3', 'B1'),
  { ends: ['B1', 'G1'], kind: 'main stair' }, { ends: ['G1', 'U1'], kind: 'main stair' },
  { ends: ['B4', 'G4'], kind: 'service stair' }, { ends: ['G4', 'U3'], kind: 'service stair' },
]

/** A door or stair closes when either end seals. */
export const isLinkOpen = (link: Link, open: ReadonlySet<RoomId>) => link.ends.every(room => open.has(room))

export function neighbours(room: RoomId, open: ReadonlySet<RoomId>): RoomId[] {
  return links
    .filter(link => link.ends.includes(room) && isLinkOpen(link, open))
    .map(link => (link.ends[0] === room ? link.ends[1] : link.ends[0]))
}

/** Door and stair crossings from one room to every room it can reach. */
export function crossingsFrom(start: RoomId, open: ReadonlySet<RoomId>): Map<RoomId, number> {
  const crossings = new Map<RoomId, number>()
  if (!open.has(start)) return crossings
  crossings.set(start, 0)
  const queue = [start]
  for (const room of queue)
    for (const next of neighbours(room, open))
      if (!crossings.has(next)) {
        crossings.set(next, crossings.get(room)! + 1)
        queue.push(next)
      }
  return crossings
}

export function isConnected(open: ReadonlySet<RoomId>): boolean {
  const [first] = open
  return first !== undefined && crossingsFrom(first, open).size === open.size
}

/** The shortest way from a room to any goal, including both ends. */
export function routeTo(start: RoomId, goals: ReadonlySet<RoomId>, open: ReadonlySet<RoomId>): RoomId[] | undefined {
  if (!open.has(start)) return undefined
  const cameFrom = new Map<RoomId, RoomId | undefined>([[start, undefined]])
  const queue = [start]
  for (const room of queue) {
    if (goals.has(room)) {
      const route: RoomId[] = []
      for (let step: RoomId | undefined = room; step; step = cameFrom.get(step)) route.unshift(step)
      return route
    }
    for (const next of neighbours(room, open))
      if (!cameFrom.has(next)) {
        cameFrom.set(next, room)
        queue.push(next)
      }
  }
  return undefined
}

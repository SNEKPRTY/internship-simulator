import { nameOf } from '../combat/fighters.ts'
import { crossingsFrom, roomNames, type RoomId } from '../office/office.ts'
import { flights } from '../simulation/geometry.ts'
import { canHear, hasClearView, sightRules } from '../simulation/perception.ts'
import { distance, type Bounds } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { activeInterns, canAct, notify, type World } from '../simulation/world.ts'
import { mindOf, type Mind } from './mind.ts'
import { temperaments, type RivalId } from './temperaments.ts'

const reportRules = { talkWithin: 4, heardByNiaWithin: 14 } as const

const middleOf = ({ minX, maxX, minZ, maxZ }: Bounds): Point => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 })

function say(world: World, speaker: Intern, line: string) {
  const { nia } = world.state.interns
  if (canAct(nia) && canHear(nia, speaker, reportRules.heardByNiaWithin, world.state))
    notify(world, { kind: 'speech', text: `${nameOf(speaker.id)}: ${line}`, position: { ...speaker.position } })
}

/**
 * Nolan reads the stairs. From a landing in a closing room he sees whether they still lead somewhere that stays open.
 * Either way he goes at once. Returns the room he picks when the stairs are good.
 */
export function readStairs({ state }: World, rival: Intern): { room: RoomId; isOpen: boolean } | undefined {
  const { warning, open } = state
  if (!temperaments[rival.id as RivalId].readsStairs || !warning?.closing.includes(rival.room)) return undefined
  const seen = flights.flatMap(({ between: [lower, upper], foot, head }) => {
    if (rival.room !== lower && rival.room !== upper) return []
    const [room, landing] = rival.room === lower ? [upper, middleOf(foot)] : [lower, middleOf(head)]
    const isSeen = open.includes(room) && distance(rival.position, landing) <= sightRules.metres
      && hasClearView(rival.position, { position: landing, isQuiet: false }, state)
    if (!isSeen) return []
    if (warning.retained.includes(room)) return [{ room, isOpen: true }]
    // Stairs into another closing room are no dead end when somewhere that stays open lies behind it, however far.
    const beyond = crossingsFrom(room, new Set(open.filter(each => each !== rival.room)))
    return warning.retained.some(each => beyond.has(each)) ? [] : [{ room, isOpen: false }]
  })
  return seen.find(({ isOpen }) => isOpen) ?? seen[0]
}

/** What he says about it is as useful to Nia as it is to him. */
export function sayStairs(world: World, rival: Intern, { room, isOpen }: { room: RoomId; isOpen: boolean }) {
  say(world, rival, isOpen ? `The stairs to ${roomNames[room]} still go through.` : `The stairs to ${roomNames[room]} are a dead end.`)
}

/** Whether this is news to them. If it is, they forget the thing that is gone. */
const forget = ({ heals, exits }: Mind, id: string, { what, room }: { what: string; room: RoomId }) =>
  what === 'heal' ? heals.delete(id) : exits.delete(room)

/** Ellis checks things himself. He tells whoever still counts on something that he found gone. */
export function correctReports(world: World): void {
  const { now } = world.state
  const rivals = activeInterns(world).filter(each => each.id !== 'nia' && canAct(each))
  const isSureOf = (one: Intern, other: Intern) => mindOf(one, now).contacts.get(other.id)?.isConfirmed ?? false
  for (const teller of rivals.filter(({ id }) => temperaments[id as RivalId].corrects))
    for (const listener of rivals) {
      if (listener === teller || teller.regards?.[listener.id] === 'blames' || listener.regards?.[teller.id] === 'blames') continue
      if (distance(teller.position, listener.position) > reportRules.talkWithin || !isSureOf(teller, listener) || !isSureOf(listener, teller)) continue
      for (const [id, gone] of mindOf(teller, now).gone)
        if (forget(mindOf(listener, now), id, gone))
          say(world, teller, `${nameOf(listener.id)}, the ${gone.what} in ${roomNames[gone.room]} is gone. I checked.`)
    }
}

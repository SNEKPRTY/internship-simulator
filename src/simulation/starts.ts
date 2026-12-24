import { isWholeOffice, roomIds, type RoomId } from '../office/office.ts'
import { oneFloor } from '../lockout/pacing.ts'
import { mindOf } from '../rivals/mind.ts'
import { survivalSlots } from '../round/round.ts'
import { layWeapons, stockShelves } from '../items/shelves.ts'
import { emptySceneQueue } from '../story/missing-file.ts'
import { copierPosition, roomOf } from './geometry.ts'
import { pick, type Random } from './random.ts'
import type { GameState, Intern, InternId, Point, StartKind } from './types.ts'

const groundRooms = roomIds.filter((room): room is RoomId => room.startsWith('G'))
const startPlaces: Record<InternId, Point> = {
  nia: { x: 4, z: 9 }, celeste: { x: 16.2, z: 6 }, aaron: { x: 6.5, z: 19 }, marisol: { x: 19.2, z: 16 },
  june: { x: 11.8, z: 2.5 }, nolan: { x: 23.5, z: 3 }, yara: { x: 15.8, z: 21.8 }, ellis: { x: 12.2, z: 19.5 },
}
/** Three on the ground floor, three upstairs and two in the basement, as in the design. */
const wholeOfficePlaces: Record<InternId, Point> = {
  nia: startPlaces.nia, celeste: startPlaces.celeste, marisol: startPlaces.marisol,
  june: { x: 82, z: 2.5 }, aaron: { x: 83, z: 14 }, ellis: { x: 67, z: 21 },
  yara: { x: 128, z: 3.1 }, nolan: { x: 141, z: 16 },
}
const healPlaces: readonly Point[] = [{ x: 9.5, z: 14 }, { x: 24, z: 14 }, { x: 16, z: 10.5 }]
/** One more heal lies in the open on each of the other floors. */
const furtherHeals: readonly (readonly Point[])[] = [
  [{ x: 62.4, z: 9.4 }, { x: 76, z: 9 }, { x: 72, z: 14 }],
  [{ x: 122.5, z: 14 }, { x: 143.5, z: 7 }, { x: 137, z: 15 }],
]

/** Somebody at the copier stands on its open side. */
const besideCopier: Point = { x: copierPosition.x, z: copierPosition.z - 1 }
const slipPlaces = { nia: { x: 20.4, z: 13.5 }, marisol: { x: 20, z: 16.5 }, facing: -0.13 }
const lastThree: ReadonlySet<InternId> = new Set(['nia', 'celeste', 'marisol'])

function newIntern(id: InternId, places: Record<InternId, Point>): Intern {
  const position = { ...places[id] }
  return {
    id, position, facing: 0, room: roomOf(position), health: 100, stamina: 100, gait: 'still', mood: 'unaware', carrying: [],
  }
}

/** The state a round begins with. Developer starts only change what came before, never what happens next. */
export function startState(seed: number, start: StartKind, random: Random): GameState {
  const roundRooms = start === 'whole-office' ? roomIds : groundRooms
  const places = isWholeOffice(roundRooms) ? wholeOfficePlaces : startPlaces
  const heals = [healPlaces, ...(isWholeOffice(roundRooms) ? furtherHeals : [])]
  const state: GameState = {
    seed, now: 0, roundRooms, open: [...roundRooms], slots: survivalSlots,
    interns: {
      nia: newIntern('nia', places), celeste: newIntern('celeste', places), aaron: newIntern('aaron', places), marisol: newIntern('marisol', places),
      june: newIntern('june', places), nolan: newIntern('nolan', places), yara: newIntern('yara', places), ellis: newIntern('ellis', places),
    },
    pickups: [
      ...heals.map((spots, index) => ({ id: `heal-${index + 1}`, item: 'heal' as const, position: { ...pick(random, spots) } })),
      ...layWeapons(seed, roundRooms),
    ],
    shelves: stockShelves(seed, roundRooms),
    offer: { state: 'none', choices: [], missionActive: false },
    scenes: emptySceneQueue, notices: [], phase: 'playing',
  }
  const { nia, celeste, aaron, marisol } = state.interns
  if (start === 'severely-injured' || start === 'before-warning-severe') Object.assign(nia, { health: 30, stamina: 0 })
  if (start === 'before-warning' || start === 'before-warning-severe') state.now = oneFloor.contractions[0].at - 2
  if (start === 'before-offer') {
    Object.assign(state.pickups[0]!, { takenBy: 'celeste', seenTakenBy: ['marisol'] })
    celeste.carrying.push('heal')
    celeste.position = { x: 7, z: 9 }
    celeste.room = roomOf(celeste.position)
    // Celeste already looks at Nia, and the one who saw her take it is within earshot of a question.
    celeste.facing = -Math.PI / 2
    aaron.position = { x: 4, z: 14 }
    marisol.position = { x: 9.5, z: 14.5 }
    for (const each of [aaron, marisol]) each.room = roomOf(each.position)
  }
  if (start === 'before-copier' || start === 'before-slip') {
    const { yara, ellis } = state.interns
    Object.assign(yara, { position: { x: 9.5, z: 9.5 } })
    Object.assign(ellis, { position: { x: 11.5, z: 6 } })
    for (const each of [yara, ellis]) each.room = roomOf(each.position)
  }
  if (start === 'before-copier') {
    // Nia stands at the copier, and nobody else is near enough to come before it has done its work.
    Object.assign(nia, { position: { ...besideCopier } })
    Object.assign(marisol, { position: { x: 4, z: 9 } })
    for (const each of [nia, marisol]) each.room = roomOf(each.position)
  }
  if (start === 'before-slip') {
    // Marisol heard something at the copier and goes to look, with her back to Nia.
    Object.assign(nia, { position: { ...slipPlaces.nia }, facing: slipPlaces.facing })
    Object.assign(marisol, { position: { ...slipPlaces.marisol }, facing: slipPlaces.facing, mood: 'investigating' })
    for (const each of [nia, marisol]) each.room = roomOf(each.position)
    mindOf(marisol, 0).lead = { at: { ...besideCopier }, from: 'sound', stage: 'go', until: Infinity }
  }
  if (start === 'last-three-active')
    for (const { id } of Object.values(state.interns))
      if (!lastThree.has(id)) state.interns[id].outcome = 'incapacitated'
  return state
}

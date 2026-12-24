import type { RoomId } from '../office/office.ts'
import { endFor } from '../round/contest.ts'
import { exitSockets, rooms } from '../simulation/geometry.ts'
import { canHear, hasClearView } from '../simulation/perception.ts'
import { distance } from '../simulation/points.ts'
import { pick } from '../simulation/random.ts'
import type { HiddenExit, Intern, Prompt } from '../simulation/types.ts'
import { canAct, notify, type System, type World } from '../simulation/world.ts'
import { canRunCopier, runCopier } from './copier.ts'

export const exitRules = {
  count: 2,
  reach: 1.4,
  lightSeenWithin: 8,
  draughtFeltWithin: 5,
  latchHeardWithin: 6,
  /** Somebody who stays close is reminded this often. */
  clueEvery: 20,
} as const

/** A light needs a clear view, a draught needs the same room, and a latch carries as far as its sound does. */
type Clue = { sense: 'light' | 'draught' | 'latch'; text: string }
export const exitClues: Partial<Record<RoomId, Clue>> = {
  G2: { sense: 'light', text: 'A thin line of light shows behind a side panel.' },
  G3: { sense: 'draught', text: 'Cool air whistles through a wall grille.' },
  G4: { sense: 'latch', text: 'A latch rattles close by.' },
  U2: { sense: 'light', text: 'A short pulse of light shows beside the side door.' },
  U4: { sense: 'light', text: 'A light moves behind the screened side path.' },
  B2: { sense: 'draught', text: 'Cool air moves through a gap near the doorway.' },
  B4: { sense: 'light', text: 'A faint light shows beyond the shelf.' },
}

/** Pick two exits in different rooms that stayed open. The open rooms are always connected, so all can be reached. */
function openExits({ state, random }: World) {
  const candidates = state.open.filter(room => exitSockets[room])
  const exits: HiddenExit[] = []
  while (exits.length < exitRules.count && candidates.length) {
    const room = pick(random, candidates)
    candidates.splice(candidates.indexOf(room), 1)
    exits.push({ room, position: { ...exitSockets[room]! }, state: 'live' })
  }
  state.exits = exits
}

/** Whether an intern perceives an exit's light, draught or latch from where they are now. */
export function canNoticeExit({ state }: World, intern: Intern, exit: HiddenExit): boolean {
  if (exit.state !== 'live' || !canAct(intern)) return false
  const sense = exitClues[exit.room]?.sense
  if (sense === 'latch') return canHear(intern, exit, exitRules.latchHeardWithin, state.open)
  if (exit.room !== intern.room) return false
  const metres = distance(intern.position, exit.position)
  if (sense === 'draught') return metres <= exitRules.draughtFeltWithin
  return metres <= exitRules.lightSeenWithin &&
    hasClearView(intern.position, { position: exit.position, isQuiet: false }, state.open)
}

const exitInReach = ({ state }: World, intern: Intern) =>
  canAct(intern) ? state.exits?.find(exit =>
    exit.state === 'live' && state.open.includes(exit.room) && exit.room === intern.room &&
    distance(exit.position, intern.position) <= exitRules.reach) : undefined

/** Cross a hidden exit. It takes one place, and the exit is spent for everyone else. */
export function claimExit(world: World, intern: Intern): boolean {
  const exit = exitInReach(world, intern)
  if (!exit || !endFor(world, intern.id, 'escaped')) return false
  exit.state = 'spent'
  // Everybody hears that a place is gone. Who took it, and where, takes evidence.
  if (intern.id !== 'nia')
    notify(world, {
      kind: 'pa',
      text: `Congratulations! A return offer has been accepted. ${world.state.slots === 1 ? 'One place is left.' : 'No places are left.'}`,
    })
  return true
}

type Offered = Extract<Prompt['action'], 'exit' | 'diversion'>
/** What the button did and offered one tick ago, so that a hold meant for something else never uses an exit. */
const buttons = new WeakMap<World['state'], { isHeld: boolean; offered?: Offered }>()
const lastClues = new WeakMap<HiddenExit, number>()

function giveClues(world: World) {
  const { exits = [], interns, now } = world.state
  for (const exit of exits) {
    const clue = exitClues[exit.room]
    const isDue = now - (lastClues.get(exit) ?? -Infinity) >= exitRules.clueEvery
    if (!clue || !isDue || !canNoticeExit(world, interns.nia, exit)) continue
    lastClues.set(exit, now)
    notify(world, { kind: clue.sense === 'light' ? 'status' : 'sound', text: clue.text, position: { ...exit.position } })
  }
}

/** Hidden exits and the copier. It runs after the player, who clears the prompt, and before rivals react. */
export const stepExits: System = (world, input) => {
  const { state } = world
  const { nia } = state.interns
  if (!state.exits && state.open.length < rooms.length) openExits(world)
  for (const exit of state.exits ?? [])
    if (exit.state === 'live' && !state.open.includes(exit.room)) exit.state = 'sealed'
  giveClues(world)

  const isFree = !state.prompt && nia.healProgress === undefined
  const offered: Offered | undefined = !isFree ? undefined
    : exitInReach(world, nia) ? 'exit' : canRunCopier(world, nia) ? 'diversion' : undefined
  const before = buttons.get(state)
  buttons.set(state, { isHeld: input.action, offered })
  if (!offered) return
  if (input.action && before && !before.isHeld && before.offered === offered) {
    if (offered === 'exit') claimExit(world, nia)
    else runCopier(world, nia)
    return
  }
  state.prompt = offered === 'exit'
    ? { action: 'exit', text: 'Leave by the hidden exit and take a place' }
    : { action: 'diversion', text: 'Run the copier to make a loud noise' }
}

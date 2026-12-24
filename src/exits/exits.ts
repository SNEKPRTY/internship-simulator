import { isWholeOffice, type RoomId } from '../office/office.ts'
import { yieldsBeforeExits } from '../combat/combat.ts'
import { endFor } from '../round/contest.ts'
import { exitSockets } from '../simulation/geometry.ts'
import { canHear, hasClearView } from '../simulation/perception.ts'
import { distance, length } from '../simulation/points.ts'
import { pick } from '../simulation/random.ts'
import type { HiddenExit, Intern, Prompt } from '../simulation/types.ts'
import { canAct, notify, type System, type World } from '../simulation/world.ts'
import { canRunCopier, runCopier } from './copier.ts'

export const exitRules = {
  count: 2,
  /** Seconds between the first seal and the exits. The office has to feel smaller before anybody can leave it. */
  opensAfter: 45,
  /** Seconds of work to get one open. Letting go or being hurt starts it again. Long enough for rivals to come. */
  holdSeconds: 10,
  heardWithin: 18,
  /** Three floors spread the rivals out, so there it takes longer and carries across a whole floor. */
  wholeOffice: { holdSeconds: 15, heardWithin: 40 },
  /** The work makes a loud noise at the start and this often after that. */
  noiseEvery: 2.5,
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
  G2: { sense: 'light', text: 'A thin line of light shows round the edge of a service door.' },
  G3: { sense: 'draught', text: 'Cool air whistles through a wall grille.' },
  G4: { sense: 'latch', text: 'A latch rattles close by.' },
  U2: { sense: 'light', text: 'A short pulse of light shows beside the side door.' },
  U4: { sense: 'light', text: 'A light moves behind the screened side path.' },
  B2: { sense: 'draught', text: 'Cool air moves through a gap near the doorway.' },
  B4: { sense: 'light', text: 'A faint light shows beyond the shelf.' },
}

/** The design has no exit here. A ground-floor round needs it, so that any three rooms that stay open have two. */
const spareRoom: RoomId = 'G3'

/** Pick two exits in different rooms that stayed open. The open rooms are always connected, so all can be reached. */
function openExits({ state, random }: World) {
  const candidates = state.open.filter(room => exitSockets[room] && !(isWholeOffice(state.roundRooms) && room === spareRoom))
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
  if (sense === 'latch') return canHear(intern, exit, exitRules.latchHeardWithin, state)
  if (exit.room !== intern.room) return false
  const metres = distance(intern.position, exit.position)
  if (sense === 'draught') return metres <= exitRules.draughtFeltWithin
  return metres <= exitRules.lightSeenWithin &&
    hasClearView(intern.position, { position: exit.position, isQuiet: false }, state)
}

/** The unlocked way out beside somebody. For Nia it comes before items and shelves, which would hide its prompt. */
export const exitInReach = ({ state }: World, intern: Intern) =>
  canAct(intern) ? state.exits?.find(exit =>
    exit.state === 'live' && state.open.includes(exit.room) && exit.room === intern.room &&
    distance(exit.position, intern.position) <= exitRules.reach) : undefined

/** What it takes to force a way out in this round. */
export const forcingRules = ({ state }: World) => (isWholeOffice(state.roundRooms) ? exitRules.wholeOffice : exitRules)

type Work = { exit: HiddenExit; health: number; at: number; done: number; nextNoise: number }
const works = new WeakMap<Intern, Work>()
const isFighting = ({ attackingUntil = 0, evadingUntil = 0 }: Intern, now: number) => attackingUntil > now || evadingUntil > now

function makeNoise(world: World, intern: Intern, exit: HiddenExit) {
  const { nia } = world.state.interns
  const position = { ...exit.position }
  const { heardWithin } = forcingRules(world)
  world.events.emit('diversion', { position, by: intern.id, from: 'exit', within: heardWithin })
  if (intern !== nia && canAct(nia) && canHear(nia, exit, heardWithin, world.state))
    notify(world, { kind: 'sound', text: 'Somebody is forcing a way out open, loudly.', position })
}

/**
 * Force a hidden exit open for one tick, and leave once the work is done. Call it on every tick of the work: a gap,
 * a wound, a fight or a step out of reach starts it again. Leaving takes one place, and the exit is spent for everyone.
 */
export function workExit(world: World, intern: Intern, seconds: number): 'left' | 'working' | 'impossible' {
  const { now } = world.state
  const { holdSeconds } = forcingRules(world)
  const exit = exitInReach(world, intern)
  if (!exit || isFighting(intern, now)) return 'impossible'
  const before = works.get(intern)
  const isSame = before?.exit === exit && now - before.at < seconds * 1.5 && intern.health >= before.health
  const work = isSame ? before : { exit, health: intern.health, at: now, done: 0, nextNoise: 0 }
  works.set(intern, work)
  if (work.done >= work.nextNoise) {
    makeNoise(world, intern, exit)
    work.nextNoise += exitRules.noiseEvery
  }
  work.done += seconds
  work.at = now
  intern.exitProgress = Math.min(1, work.done / holdSeconds)
  if (work.done < holdSeconds) return 'working'
  intern.exitProgress = undefined
  if (!endFor(world, intern.id, 'escaped')) return 'impossible'
  exit.state = 'spent'
  // Everybody hears that a place is gone. Who took it, and where, takes evidence.
  if (intern.id !== 'nia')
    notify(world, {
      kind: 'pa',
      text: `Congratulations! A return offer has been accepted. ${world.state.slots === 1 ? 'One place is left.' : 'No places are left.'}`,
    })
  return 'left'
}

/** Work that nobody carried on with in the last tick is over. */
function stopIdleWork({ state }: World, seconds: number) {
  for (const intern of Object.values(state.interns))
    if (intern.exitProgress !== undefined && state.now - (works.get(intern)?.at ?? -Infinity) > seconds * 1.5)
      intern.exitProgress = undefined
}

type Offered = Extract<Prompt['action'], 'exit' | 'diversion'>
/** What the button was held for and offered one tick ago, so that a hold meant for something else never uses an exit. */
const buttons = new WeakMap<World['state'], { isHeld: boolean; offered?: Offered; isForExit: boolean }>()
const firstSeals = new WeakMap<World['state'], number>()
const lastClues = new WeakMap<HiddenExit, number>()

function giveClues(world: World) {
  const { exits = [], interns, now } = world.state
  for (const exit of exits) {
    const clue = exitClues[exit.room]
    const isDue = now - (lastClues.get(exit) ?? -Infinity) >= exitRules.clueEvery
    // Beside it, the prompt already says what it is.
    if (!clue || !isDue || exitInReach(world, interns.nia) === exit || !canNoticeExit(world, interns.nia, exit)) continue
    lastClues.set(exit, now)
    notify(world, { kind: clue.sense === 'light' ? 'status' : 'sound', text: clue.text, position: { ...exit.position } })
  }
}

/** Tell Nia why a way out beside her does not work, and when it might. A live one has a prompt. */
const lastRead = new WeakMap<World['state'], { why: string; at: number }>()
function readBolts(world: World) {
  const { state } = world
  const { nia } = state.interns
  const socket = exitSockets[nia.room]
  if (!socket || !canAct(nia) || distance(socket, nia.position) > exitRules.reach) return
  const exit = state.exits?.find(({ room }) => room === nia.room)
  if (exit?.state === 'live') return
  const sealedAt = firstSeals.get(state)
  const why = state.exits ? exit?.state ?? 'not chosen'
    // Only rooms that are still open are chosen.
    : !state.open.includes(nia.room) ? 'not chosen' : sealedAt === undefined ? 'no seal yet' : 'waiting'
  const last = lastRead.get(state)
  if (last?.why === why && state.now - last.at < exitRules.clueEvery) return
  lastRead.set(state, { why, at: state.now })
  const texts: Record<string, string> = {
    'no seal yet': `A hidden way out, bolted. Two of these unlock ${exitRules.opensAfter} seconds after the first room shuts.`,
    waiting: `A hidden way out, bolted. Two of these unlock in ${Math.ceil((sealedAt ?? 0) + exitRules.opensAfter - state.now)} seconds.`,
    spent: 'Somebody has already used this way out.',
  }
  notify(world, { kind: 'status', text: texts[why] ?? 'This way out stays bolted. Look in another room.', position: { ...socket } })
}

/** Hidden exits and the copier. It runs after the player, who clears the prompt, and before rivals react. */
export const stepExits: System = (world, input, seconds) => {
  const { state } = world
  const { nia } = state.interns
  stopIdleWork(world, seconds)
  if (!state.exits && state.open.length < state.roundRooms.length) {
    const sealedAt = firstSeals.get(state) ?? state.now
    firstSeals.set(state, sealedAt)
    if (state.now >= sealedAt + exitRules.opensAfter) openExits(world)
  }
  for (const exit of state.exits ?? [])
    if (exit.state === 'live' && !state.open.includes(exit.room)) exit.state = 'sealed'
  giveClues(world)
  readBolts(world)

  const isFree = !state.prompt && !nia.surrender && !nia.finishing && nia.healProgress === undefined
    && !yieldsBeforeExits(world)
  const offered: Offered | undefined = !isFree ? undefined
    : exitInReach(world, nia) ? 'exit' : canRunCopier(world, nia) ? 'diversion' : undefined
  const before = buttons.get(state)
  const isFresh = input.action && before?.isHeld === false && before.offered === offered
  const isForExit = offered === 'exit' && input.action && (isFresh || before?.isForExit === true)
  buttons.set(state, { isHeld: input.action, offered, isForExit })
  const done = nia.exitProgress ?? 0
  const isWorking = isForExit && length(input.move) < 0.05 && workExit(world, nia, seconds) !== 'impossible'
  if (isWorking && !nia.outcome && (nia.exitProgress ?? 0) < done)
    notify(world, { kind: 'status', text: 'You were hurt. The way out slams shut, and you have to start again.' })
  if (!offered || nia.outcome) return
  if (offered === 'exit') {
    const left = Math.ceil(forcingRules(world).holdSeconds * (1 - (nia.exitProgress ?? 0)))
    state.prompt = {
      action: 'exit',
      text: isWorking ? `Keep holding, ${left} seconds`
        : input.action && !isForExit ? 'Let go, then hold to force the hidden exit'
          : 'Hold to force the hidden exit. It is slow and loud',
    }
  } else if (!isFresh || !runCopier(world, nia))
    state.prompt = { action: 'diversion', text: 'Run the copier to make a loud noise' }
}

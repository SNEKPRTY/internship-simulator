import { handOf } from '../items/inventory.ts'
import { length } from '../simulation/points.ts'
import type { Input, Intern } from '../simulation/types.ts'
import { canAct, internsOf, isKnockedOut, notify, type World } from '../simulation/world.ts'
import { blowOf, downedInReach, isBusy, nameOf, opponentInReach } from './fighters.ts'
import { beginFinisher, finishingOf, stopFinisher } from './finishers.ts'
import { combatRules } from './rules.ts'
import { evade, strike } from './strikes.ts'
import { hasJustYielded } from './surrender.ts'
import { aim, lower, reload, shoot } from './weapons.ts'

type Move = 'light' | 'heavy' | 'evade'
type Memory = {
  /** What Nia pressed while she was busy. */
  pressed?: { move: Move; until: number }
  wasOut: boolean
  /** The action button one tick ago: whether it was down, and whether it offered to put somebody out. */
  wasHeld: boolean
  wasOffered: boolean
}
const memories = new WeakMap<Intern, Memory>()
/** A press just before the last move ends still counts. */
const pressLasts = 0.4
/** A shot waits a little longer for the pistol to come up. */
const shotLasts = 0.8

const isYieldingToNia = ({ state: { interns: { nia }, now } }: World) => (other: Intern) => hasJustYielded(nia, other, now)

function memoryOf(nia: Intern): Memory {
  const memory = memories.get(nia) ?? { wasOut: false, wasHeld: false, wasOffered: false }
  memories.set(nia, memory)
  return memory
}

/** The button that raises a pistol is the heavy attack too, so it must not swallow a shot. */
const pressedIn = (input: Input, isPistolUp: boolean): Move | undefined =>
  input.evade ? 'evade' : input.heavy && !(isPistolUp && input.attack) ? 'heavy' : input.attack ? 'light' : undefined

/** Heavy attack hits whoever still stands in reach. Only without them does it kill somebody who is down. */
const killable = (world: World, nia: Intern) =>
  opponentInReach(world, nia, blowOf(nia, true).reach, -1)
    ? undefined : downedInReach(world, nia, combatRules.finishers.reach)

function begin(world: World, nia: Intern, move: Move, input: Input) {
  const { stamina } = move === 'evade' ? combatRules.evade : blowOf(nia, move === 'heavy')
  if (move === 'heavy') {
    const downed = killable(world, nia)
    if (downed) {
      // Another press during a kill must not start it again.
      if (finishingOf(nia)?.kind === 'kill') return
      stopFinisher(nia)
      beginFinisher(world, nia, downed, 'kill')
      return
    }
    // The same button raises a pistol.
    if (handOf(nia) === 'pistol') return
  }
  if (move === 'light' && nia.isAiming) return fire(world, nia)
  if (move !== 'light' && nia.stamina < stamina) {
    notify(world, { kind: 'status', text: `You are too tired to ${move === 'evade' ? 'evade' : 'make a heavy attack'}. Catch your breath.` })
    return
  }
  if (move === 'evade') evade(world, nia, input.move)
  else strike(world, nia, move === 'heavy', { towards: input.look })
}

/** Fire at the middle of the picture. An empty pistol reloads instead, if there is anything to load. */
function fire(world: World, nia: Intern) {
  if (shoot(world, nia, combatRules.pistol.shoulder, { spares: isYieldingToNia(world) }) || nia.loaded || nia.reloadingUntil !== undefined || reload(world, nia)) return
  if (!nia.loaded) notify(world, { kind: 'status', text: 'The pistol is empty, and you have no ammo.' })
}

/**
 * A kill needs one press. Lasting incapacitation needs the action button held to the end. The button belongs to what
 * the prompt offered when it went down, so a hold that began for a pickup or an exit does nothing here.
 */
function followUp(world: World, nia: Intern, input: Input, isOurPress: boolean) {
  const current = finishingOf(nia)
  const isMoving = length(input.move) > 0.3
  if (current && (isMoving || (current.kind === 'incapacitate' && !input.action))) stopFinisher(nia)
  if (current || !isOurPress || isMoving || world.state.prompt) return
  const downed = downedInReach(world, nia, combatRules.finishers.reach)
  if (downed) beginFinisher(world, nia, downed, 'incapacitate')
}

function offerFinisher(world: World): boolean {
  const { state } = world
  const { nia } = state.interns
  const { reach, incapacitate, kill } = combatRules.finishers
  if (state.prompt || !canAct(nia)) return false
  const current = finishingOf(nia)
  if (current) {
    const left = Math.max(1, Math.ceil(current.endsAt - state.now))
    const name = nameOf(current.target)
    state.prompt = {
      action: 'incapacitate',
      text: current.kind === 'kill' ? `Killing ${name}: ${left} s. Move to stop.` : `Keep holding: ${name} is out in ${left} s`,
    }
    return false
  }
  const downed = !isBusy(world, nia) && downedInReach(world, nia, reach)
  if (!downed) return false
  const killing = killable(world, nia) ? ` Heavy attack to kill (loud, ${kill.seconds} s).` : ''
  state.prompt = {
    action: 'incapacitate',
    text: `Hold to put ${nameOf(downed.id)} out of the round (quiet, ${incapacitate.seconds} s).${killing}`,
  }
  return true
}

/** Show what the action button would do now, unless another system already did. */
export function showFinisherPrompt(world: World, input: Input): void {
  const memory = memoryOf(world.state.interns.nia)
  memory.wasHeld = input.action
  memory.wasOffered = offerFinisher(world)
}

/** Turn the player's buttons into the same moves that the rivals use. */
export function stepPlayerCombat(world: World, input: Input): void {
  const { state } = world
  const { nia } = state.interns
  const memory = memoryOf(nia)
  const isOut = isKnockedOut(nia)
  if (memory.wasOut && !isOut && !nia.outcome) notify(world, { kind: 'status', text: 'You are awake. Get to safety.' })
  memory.wasOut = isOut
  if (!canAct(nia)) {
    memory.pressed = undefined
    return
  }
  if (!input.aim || !aim(world, nia, input.aim)) lower(nia)
  // A press meant for somebody who yields in that moment is dropped, unless somebody else is there to be hit. An aimed
  // shot looks along its own line instead.
  const isYielding = isYieldingToNia(world)
  const isSurprised = !nia.isAiming && internsOf(world).some(isYielding)
    && !opponentInReach(world, nia, combatRules.heavy.reach, -1, { spares: isYielding })
  if (isSurprised && memory.pressed?.move !== 'evade') memory.pressed = undefined
  const isPistolUp = input.aim !== undefined && handOf(nia) === 'pistol'
  const move = pressedIn(isSurprised ? { ...input, attack: false, heavy: false } : input, isPistolUp)
  if (move) memory.pressed = { move, until: state.now + (isPistolUp && move === 'light' ? shotLasts : pressLasts) }
  if (isBusy(world, nia)) return
  const { pressed } = memory
  memory.pressed = undefined
  if (input.reload) reload(world, nia)
  if (pressed && pressed.until >= state.now) begin(world, nia, pressed.move, input)
  if (!isBusy(world, nia)) followUp(world, nia, input, input.action && !memory.wasHeld && memory.wasOffered)
}

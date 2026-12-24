import { length } from '../simulation/points.ts'
import type { Input, Intern } from '../simulation/types.ts'
import { canAct, isKnockedOut, notify, type World } from '../simulation/world.ts'
import { downedInReach, isBusy, nameOf, opponentInReach } from './fighters.ts'
import { beginFinisher, finishingOf, stopFinisher } from './finishers.ts'
import { combatRules } from './rules.ts'
import { evade, strike } from './strikes.ts'

type Move = 'light' | 'heavy' | 'evade'
/** What Nia pressed while she was busy, and whether she was out a moment ago. */
type Memory = { pressed?: { move: Move; until: number }; wasOut: boolean }
const memories = new WeakMap<Intern, Memory>()
/** A press just before the last move ends still counts. */
const pressLasts = 0.25

function memoryOf(nia: Intern): Memory {
  const memory = memories.get(nia) ?? { wasOut: false }
  memories.set(nia, memory)
  return memory
}

const pressedIn = (input: Input): Move | undefined =>
  input.evade ? 'evade' : input.heavy ? 'heavy' : input.attack ? 'light' : undefined

function begin(world: World, nia: Intern, move: Move, input: Input) {
  const { stamina, reach } = { reach: 0, ...combatRules[move] }
  if (move === 'heavy' && !opponentInReach(world, nia, reach, -1)) {
    const downed = downedInReach(world, nia, combatRules.finishers.reach)
    if (downed) {
      stopFinisher(nia)
      beginFinisher(world, nia, downed, 'kill')
      return
    }
  }
  if (nia.stamina < stamina) {
    notify(world, { kind: 'status', text: `You are too tired to ${move === 'evade' ? 'evade' : 'make a heavy attack'}. Catch your breath.` })
    return
  }
  if (move === 'evade') evade(world, nia, input.move)
  else strike(world, nia, move === 'heavy')
}

/** A kill needs one press. Lasting incapacitation needs the action button held to the end. */
function followUp(world: World, nia: Intern, input: Input) {
  const current = finishingOf(nia)
  const isMoving = length(input.move) > 0.3
  if (current && (isMoving || (current.kind === 'incapacitate' && !input.action))) stopFinisher(nia)
  if (current || !input.action || isMoving || world.state.prompt) return
  const downed = downedInReach(world, nia, combatRules.finishers.reach)
  if (downed) beginFinisher(world, nia, downed, 'incapacitate')
}

export function showFinisherPrompt(world: World): void {
  const { state } = world
  const { nia } = state.interns
  const { reach, incapacitate, kill } = combatRules.finishers
  if (state.prompt || !canAct(nia)) return
  const current = finishingOf(nia)
  if (current) {
    const left = Math.max(1, Math.ceil(current.startedAt + combatRules.finishers[current.kind].seconds - state.now))
    const name = nameOf(current.target)
    state.prompt = {
      action: 'incapacitate',
      text: current.kind === 'kill' ? `Killing ${name}: ${left} s. Move to stop.` : `Keep holding: ${name} is out in ${left} s`,
    }
    return
  }
  const downed = !isBusy(world, nia) && downedInReach(world, nia, reach)
  if (downed)
    state.prompt = {
      action: 'incapacitate',
      text: `Hold to put ${nameOf(downed.id)} out of the round (quiet, ${incapacitate.seconds} s). `
        + `Heavy attack to kill (loud, ${kill.seconds} s).`,
    }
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
  const move = pressedIn(input)
  if (move) memory.pressed = { move, until: state.now + pressLasts }
  if (isBusy(world, nia)) return
  const { pressed } = memory
  memory.pressed = undefined
  if (pressed && pressed.until >= state.now) begin(world, nia, pressed.move, input)
  if (!isBusy(world, nia)) followUp(world, nia, input)
}

import type { Intern } from '../simulation/types.ts'
import { canAct, isKnockedOut, type World } from '../simulation/world.ts'
import { endFor } from '../round/contest.ts'
import { canReach, fighterOf, interrupt, isBusy } from './fighters.ts'
import { reportFinisher, reportWokeUp } from './reports.ts'
import { combatRules, type FinisherKind } from './rules.ts'

const { finishers } = combatRules
const isDown = (intern: Intern) => !intern.outcome && isKnockedOut(intern)

/**
 * Start to end a knocked-out intern's round. It runs on its own over later ticks. It stops without effect if the
 * attacker is hit, starts something else such as a heal, or leaves reach, or if the target wakes or their round ends.
 */
export function beginFinisher(world: World, attacker: Intern, target: Intern, kind: FinisherKind): boolean {
  if (attacker === target || !canAct(attacker) || isBusy(world, attacker) || attacker.finishing) return false
  if (!isDown(target) || !canReach(world, attacker, target, finishers.reach)) return false
  interrupt(world, attacker)
  // Whoever was let go gives that up by going for somebody themselves.
  fighterOf(attacker).graceUntil = undefined
  attacker.finishing = { target: target.id, kind, endsAt: world.state.now + finishers[kind].seconds }
  world.events.emit('finisher', { intern: target.id, by: attacker.id, kind, done: false })
  reportFinisher(world, attacker, target, kind, false)
  return true
}

export function stopFinisher(attacker: Intern): void {
  attacker.finishing = undefined
}

/** The finisher that somebody is in the middle of. */
export const finishingOf = (attacker: Intern): Intern['finishing'] => attacker.finishing

/** Carry on one intern's finisher for one tick. */
export function continueFinisher(world: World, attacker: Intern): void {
  if (!attacker.finishing) return
  const { kind, endsAt } = attacker.finishing
  const target = world.state.interns[attacker.finishing.target]
  // A heal needs both hands too, so starting one gives the finisher up.
  const isHealing = attacker.healProgress !== undefined
  if (isHealing || !canAct(attacker) || !isDown(target) || !canReach(world, attacker, target, finishers.reach)) {
    stopFinisher(attacker)
    if (canAct(attacker) && canAct(target)) reportWokeUp(world, attacker, target)
    return
  }
  if (world.state.now < endsAt) return
  stopFinisher(attacker)
  if (!endFor(world, target.id, kind === 'kill' ? 'dead' : 'incapacitated')) return
  target.endedBy = { by: attacker.id, kind }
  world.events.emit('finisher', { intern: target.id, by: attacker.id, kind, done: true })
  reportFinisher(world, attacker, target, kind, true)
}

import type { Intern, InternId } from '../simulation/types.ts'
import { canAct, isKnockedOut, type World } from '../simulation/world.ts'
import { endFor } from '../round/contest.ts'
import { canReach, fighterOf, interrupt, isBusy } from './fighters.ts'
import { reportFinisher, reportWokeUp } from './reports.ts'
import { combatRules, type FinisherKind } from './rules.ts'

const { finishers } = combatRules
const isDown = (intern: Intern) => !intern.outcome && isKnockedOut(intern)

/**
 * Start to end a knocked-out intern's round. It runs on its own over later ticks. It stops without effect if the
 * attacker is hit, starts something else or leaves reach, or if the target wakes or their round ends.
 */
export function beginFinisher(world: World, attacker: Intern, target: Intern, kind: FinisherKind): boolean {
  if (attacker === target || !canAct(attacker) || isBusy(world, attacker) || fighterOf(attacker).finisher) return false
  if (!isDown(target) || !canReach(world, attacker, target, finishers.reach)) return false
  interrupt(world, attacker)
  fighterOf(attacker).finisher = { target, kind, startedAt: world.state.now }
  world.events.emit('finisher', { intern: target.id, by: attacker.id, kind, done: false })
  reportFinisher(world, attacker, target, kind, false)
  return true
}

export function stopFinisher(attacker: Intern): void {
  fighterOf(attacker).finisher = undefined
}

/** The finisher that somebody is in the middle of, for the view and the prompts. */
export function finishingOf(attacker: Intern): { target: InternId; kind: FinisherKind; startedAt: number } | undefined {
  const { finisher } = fighterOf(attacker)
  return finisher && { ...finisher, target: finisher.target.id }
}

/** Carry on one intern's finisher for one tick. */
export function continueFinisher(world: World, attacker: Intern): void {
  const { finisher } = fighterOf(attacker)
  if (!finisher) return
  const { target, kind, startedAt } = finisher
  if (!canAct(attacker) || !isDown(target) || !canReach(world, attacker, target, finishers.reach)) {
    stopFinisher(attacker)
    if (canAct(attacker) && canAct(target)) reportWokeUp(world, attacker, target)
    return
  }
  if (world.state.now - startedAt < finishers[kind].seconds) return
  stopFinisher(attacker)
  if (!endFor(world, target.id, kind === 'kill' ? 'dead' : 'incapacitated')) return
  world.events.emit('finisher', { intern: target.id, by: attacker.id, kind, done: true })
  reportFinisher(world, attacker, target, kind, true)
}

import { isSqueezed, standingBeside } from '../interns/walk.ts'
import { barriersFor, crossSeam, keepClear, roomOf } from '../simulation/geometry.ts'
import { add, direction, facingOf, length, scale } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, type World } from '../simulation/world.ts'
import { blowOf, canReach, fighterOf, headingOf, interrupt, isBusy, opponentInReach, stagger } from './fighters.ts'
import { reportHit, reportKnockout } from './reports.ts'
import { combatRules } from './rules.ts'
import { refuseSurrender } from './surrender.ts'

/** Cosines. Starting an attack turns to a target almost beside you. Landing it needs them in front. */
const cones = { aim: -0.2, land: 0.5 } as const
/** Turn to somebody slightly out of reach too, since they may be stepping in. */
const aimBeyondReach = 0.6

/** Start an attack. Returns false when the attacker is busy or down, or too tired for a heavy one. */
export function strike(world: World, attacker: Intern, heavy: boolean): boolean {
  const rules = blowOf(attacker, heavy)
  const isTired = attacker.stamina < rules.stamina
  if (!canAct(attacker) || isBusy(world, attacker) || (heavy && isTired)) return false
  interrupt(world, attacker)
  const { now } = world.state
  const target = opponentInReach(world, attacker, rules.reach + aimBeyondReach, cones.aim)
  if (target) attacker.facing = facingOf(direction(attacker.position, target.position))
  const pace = isTired ? combatRules.tiredPace : 1
  attacker.stamina = Math.max(0, attacker.stamina - rules.stamina)
  attacker.attackingUntil = now + rules.seconds * pace
  attacker.attack = { heavy, landsAt: now + rules.landsAfter * pace }
  fighterOf(attacker).isBlowDue = true
  world.events.emit('swing', { intern: attacker.id, heavy })
  return true
}

/** Jump out of the way, or straight back when `towards` is zero. The way out is the only protection. */
export function evade(world: World, intern: Intern, towards: Point): boolean {
  const { stamina, seconds } = combatRules.evade
  if (!canAct(intern) || isBusy(world, intern) || intern.stamina < stamina) return false
  interrupt(world, intern)
  intern.stamina -= stamina
  fighterOf(intern).evadedFrom = opponentInReach(world, intern, combatRules.heavy.reach, -1)
  intern.evadingUntil = world.state.now + seconds
  fighterOf(intern).dash = length(towards) > 0.05
    ? direction({ x: 0, z: 0 }, towards)
    : scale(headingOf(intern.facing), -1)
  world.events.emit('evade', { intern: intern.id })
  return true
}

function hit(world: World, attacker: Intern, target: Intern, heavy: boolean) {
  const { damage, staggers } = blowOf(attacker, heavy)
  const { knockout } = combatRules
  const { now } = world.state
  target.health = Math.max(0, target.health - damage)
  target.lastHit = { by: attacker.id, at: now, heavy }
  if (attacker.id === 'yara' && !heavy) attacker.attackingUntil = now + combatRules.light.yarasRecovery
  world.events.emit('hit', { intern: target.id, by: attacker.id, damage })
  refuseSurrender(world, target)
  if (target.health > 0) {
    stagger(world, target, staggers, heavy)
    reportHit(world, attacker, target)
    return
  }
  interrupt(world, target)
  target.health = knockout.wakesWith
  target.gait = 'still'
  target.knockedOutUntil = now + knockout.seconds
  world.events.emit('knockout', { intern: target.id, by: attacker.id })
  reportKnockout(world, attacker, target)
}

/** Carry on one intern's evade, and end an attack that has recovered. */
function continueMove(world: World, intern: Intern, seconds: number): void {
  const { now } = world.state
  const fighter = fighterOf(intern)
  if (!canAct(intern)) return interrupt(world, intern)
  if (fighter.dash) {
    const step = scale(fighter.dash, (combatRules.evade.metres / combatRules.evade.seconds) * seconds)
    const next = keepClear(crossSeam(intern.position, add(intern.position, step), world.state.open), barriersFor(world.state))
    if (!isSqueezed(intern.position, next, standingBeside(world, intern))) intern.position = next
    intern.room = roomOf(intern.position)
  }
  if (intern.evadingUntil !== undefined && intern.evadingUntil <= now + seconds) {
    const { recovery, aaronsRecovery } = combatRules.evade
    const { evadedFrom } = fighter
    const gotAway = evadedFrom && !canReach(world, intern, evadedFrom, combatRules.heavy.reach)
    fighter.staggeredUntil = intern.evadingUntil + (intern.id === 'aaron' && gotAway ? aaronsRecovery : recovery)
    intern.evadingUntil = fighter.dash = fighter.evadedFrom = undefined
  }
  if (intern.attackingUntil !== undefined && intern.attackingUntil <= now) intern.attackingUntil = intern.attack = undefined
}

/** Carry on every attack and evade for one tick. */
export function continueStrikes(world: World, seconds: number): void {
  const interns = internsOf(world)
  for (const intern of interns) continueMove(world, intern, seconds)
  // Every target is chosen before anybody is hurt, so the order of the interns never decides who wins.
  const blows = interns.flatMap(attacker => {
    const { attack } = attacker
    const fighter = fighterOf(attacker)
    if (!attack || !fighter.isBlowDue || attack.landsAt > world.state.now) return []
    fighter.isBlowDue = false
    const { reach } = blowOf(attacker, attack.heavy)
    const target = opponentInReach(world, attacker, reach, cones.land)
    if (target) return [{ attacker, target, heavy: attack.heavy }]
    world.events.emit('miss', { intern: attacker.id, heavy: attack.heavy })
    return []
  })
  for (const { attacker, target, heavy } of blows) if (canAct(target)) hit(world, attacker, target, heavy)
}

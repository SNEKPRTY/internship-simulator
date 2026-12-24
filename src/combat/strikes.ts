import { barriersFor, crossSeam, keepClear, roomOf } from '../simulation/geometry.ts'
import { add, direction, facingOf, length, scale } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, type World } from '../simulation/world.ts'
import { fighterOf, headingOf, interrupt, isBusy, opponentInReach } from './fighters.ts'
import { reportHit, reportKnockout } from './reports.ts'
import { combatRules } from './rules.ts'

/** Cosines. Starting an attack turns to a target almost beside you. Landing it needs them in front. */
const cones = { aim: -0.2, land: 0.5 } as const
/** Turn to somebody slightly out of reach too, since they may be stepping in. */
const aimBeyondReach = 0.6

/** Start an attack. Returns false when the attacker is busy, down or too tired. */
export function strike(world: World, attacker: Intern, heavy: boolean): boolean {
  const rules = heavy ? combatRules.heavy : combatRules.light
  if (!canAct(attacker) || isBusy(world, attacker) || attacker.stamina < rules.stamina) return false
  interrupt(world, attacker)
  const { now } = world.state
  const target = opponentInReach(world, attacker, rules.reach + aimBeyondReach, cones.aim)
  if (target) attacker.facing = facingOf(direction(attacker.position, target.position))
  attacker.stamina -= rules.stamina
  attacker.attackingUntil = now + rules.seconds
  fighterOf(attacker).blow = { heavy, landsAt: now + rules.landsAfter }
  world.events.emit('swing', { intern: attacker.id, heavy })
  return true
}

/** Jump out of the way, or straight back when `towards` is zero. The way out is the only protection. */
export function evade(world: World, intern: Intern, towards: Point): boolean {
  const { stamina, seconds } = combatRules.evade
  if (!canAct(intern) || isBusy(world, intern) || intern.stamina < stamina) return false
  interrupt(world, intern)
  intern.stamina -= stamina
  intern.evadingUntil = world.state.now + seconds
  fighterOf(intern).dash = length(towards) > 0.05
    ? direction({ x: 0, z: 0 }, towards)
    : scale(headingOf(intern.facing), -1)
  world.events.emit('evade', { intern: intern.id })
  return true
}

function hit(world: World, attacker: Intern, target: Intern, heavy: boolean) {
  const { damage, staggers } = heavy ? combatRules.heavy : combatRules.light
  const { knockout } = combatRules
  const { now } = world.state
  interrupt(world, target)
  target.health = Math.max(0, target.health - damage)
  world.events.emit('hit', { intern: target.id, by: attacker.id, damage })
  if (target.health > 0) {
    fighterOf(target).staggeredUntil = now + staggers
    reportHit(world, attacker, target)
    return
  }
  target.health = knockout.wakesWith
  target.gait = 'still'
  target.knockedOutUntil = now + knockout.seconds
  world.events.emit('knockout', { intern: target.id, by: attacker.id })
  reportKnockout(world, attacker, target)
}

/** Carry on one intern's attack or evade for one tick. */
export function continueStrike(world: World, intern: Intern, seconds: number): void {
  const { now, open } = world.state
  const fighter = fighterOf(intern)
  if (!canAct(intern)) return interrupt(world, intern)
  if (fighter.dash) {
    const step = scale(fighter.dash, (combatRules.evade.metres / combatRules.evade.seconds) * seconds)
    intern.position = keepClear(crossSeam(intern.position, add(intern.position, step), open), barriersFor(open))
    intern.room = roomOf(intern.position)
  }
  if (intern.evadingUntil !== undefined && intern.evadingUntil <= now + seconds)
    intern.evadingUntil = fighter.dash = undefined
  if (intern.attackingUntil !== undefined && intern.attackingUntil <= now) intern.attackingUntil = undefined
  if (!fighter.blow || fighter.blow.landsAt > now) return
  const { heavy } = fighter.blow
  fighter.blow = undefined
  const { reach } = heavy ? combatRules.heavy : combatRules.light
  const target = opponentInReach(world, intern, reach, cones.land)
  if (target) hit(world, intern, target, heavy)
}

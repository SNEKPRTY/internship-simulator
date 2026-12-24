import { isSqueezed, standingBeside } from '../interns/walk.ts'
import { barriersFor, crossSeam, keepClear, roomOf } from '../simulation/geometry.ts'
import { canSee } from '../simulation/perception.ts'
import { add, direction, facingOf, length, scale } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, type World } from '../simulation/world.ts'
import { blowOf, canReach, fighterOf, hasGrace, headingOf, interrupt, isBusy, opponentInReach, stagger, type Aim } from './fighters.ts'
import { reportHit, reportKnockout } from './reports.ts'
import { combatRules } from './rules.ts'
import { hasJustYielded, refuseSurrender } from './surrender.ts'

/** Cosines. Starting an attack turns to a target almost beside you. Landing it needs them in front. */
const cones = { aim: -0.2, land: 0.5 } as const
/** Turn to somebody slightly out of reach too, since they may be stepping in. */
const aimBeyondReach = 0.6
/** How far out of reach somebody still counts as whoever the swing was meant for. */
const tellsMissWithin = 1.5
/** Nia can see for herself whom she swings at, so she hears about people further ahead. */
const tellsNiaWithin = 4.5

/** Tapping gets slower: each light attack that follows on at once counts towards the row. */
function paceOf(attacker: Intern, now: number, seconds: number): number {
  const { quick, endsAfter, pace } = combatRules.chain
  const fighter = fighterOf(attacker)
  const { chain } = fighter
  const inRow = chain && now - chain.endsAt < endsAfter ? chain.length + 1 : 1
  const slowed = inRow > quick ? pace : 1
  fighter.chain = { length: inRow, endsAt: now + seconds * slowed }
  return slowed
}

/** The same aim, which also spares whoever put their hands up too late for the attacker to have seen it, or has a moment's grace. */
const sparingYielders = (world: World, attacker: Intern, struckAt: number, { at, spares }: Aim = {}): Aim => ({
  at, spares: other => hasJustYielded(attacker, other, struckAt) || hasGrace(world, attacker, other) || (spares?.(other) ?? false),
})

/** Whoever is in front, or else whoever touches the attacker on some side. A jump gets away from that. */
const strikeable = (world: World, attacker: Intern, reach: number, cone: number, touchCone: number, aim: Aim) =>
  opponentInReach(world, attacker, reach, cone, aim)
  ?? opponentInReach(world, attacker, combatRules.touching, touchCone, { ...aim, spares: other => other.evadingUntil !== undefined || (aim.spares?.(other) ?? false) })

/** Nothing to say when nobody was near enough to be the target, or when Nia could not see them. */
function whyMissed(world: World, attacker: Intern, reach: number, { spares }: Aim): NonNullable<Intern['lastMiss']>['why'] | undefined {
  const isUnseen = ({ position, gait }: Intern) => attacker.id === 'nia'
    && !canSee(attacker.position, headingOf(attacker.facing), { position, isQuiet: gait === 'quiet' }, world.state)
  const seen: Aim = { spares: other => isUnseen(other) || (spares?.(other) ?? false) }
  if (opponentInReach(world, attacker, reach, cones.land, { spares: other => isUnseen(other) || !hasGrace(world, attacker, other) })) return 'hands up'
  if (opponentInReach(world, attacker, reach, -1, seen)) return 'missed'
  const further = attacker.id === 'nia' ? tellsNiaWithin : tellsMissWithin
  return opponentInReach(world, attacker, reach + further, cones.land, seen) && 'out of reach'
}

/** Start an attack. Without an `aim` it goes to the nearest opponent. Returns false when the attacker is busy, down or too tired. */
export function strike(world: World, attacker: Intern, heavy: boolean, aim?: Aim): boolean {
  const rules = blowOf(attacker, heavy)
  if (!canAct(attacker) || isBusy(world, attacker) || attacker.stamina < rules.stamina) return false
  interrupt(world, attacker)
  const { now } = world.state
  const spared = sparingYielders(world, attacker, now, aim)
  const inView = (metres: number) => aim?.towards && opponentInReach(world, attacker, metres, cones.land, { ...spared, towards: aim.towards })
  const target = inView(rules.reach + aimBeyondReach)
    ?? strikeable(world, attacker, rules.reach + aimBeyondReach, cones.aim, -1, spared)
    ?? inView(rules.reach + tellsNiaWithin)
  if (target) attacker.facing = facingOf(direction(attacker.position, target.position))
  attacker.stamina -= rules.stamina
  attacker.attackingUntil = now + rules.seconds * (heavy ? 1 : paceOf(attacker, now, rules.seconds))
  attacker.attack = { heavy, landsAt: now + rules.landsAfter }
  Object.assign(fighterOf(attacker), { isBlowDue: true, aim, struckAt: now, target: target?.id, graceUntil: undefined })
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
  fighterOf(intern).evadedAt = world.state.now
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
    const aim = sparingYielders(world, attacker, fighter.struckAt ?? 0, fighter.aim)
    const target = strikeable(world, attacker, reach, cones.land, cones.aim, aim)
    if (target) return [{ attacker, target, heavy: attack.heavy }]
    const why = whyMissed(world, attacker, reach, aim)
    if (why) attacker.lastMiss = { at: world.state.now, why }
    const meantFor = fighter.aim?.at
    if (meantFor && canAct(meantFor) && (fighterOf(meantFor).evadedAt ?? -1) >= (fighter.struckAt ?? 0)) meantFor.lastEvade = { at: world.state.now }
    world.events.emit('miss', { intern: attacker.id, heavy: attack.heavy })
    return []
  })
  for (const { attacker, target, heavy } of blows) if (canAct(target)) hit(world, attacker, target, heavy)
}

import { handOf, loseItem } from '../items/inventory.ts'
import { endFor } from '../round/contest.ts'
import { barriersFor } from '../simulation/geometry.ts'
import { hasClearView, hasOpenWay } from '../simulation/perception.ts'
import { add, dot, facingOf, scale, segmentTouches, subtract } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, type World } from '../simulation/world.ts'
import { fighterOf, hasGrace, headingOf, interrupt, isBusy, stagger, type Aim } from './fighters.ts'
import { reportShot } from './reports.ts'
import { combatRules } from './rules.ts'
import { refuseSurrender } from './surrender.ts'

const { pistol } = combatRules

/** Raise the pistol and face along `heading`. Call it every tick, because walking turns the body. */
export function aim(world: World, intern: Intern, heading: Point): boolean {
  if (handOf(intern) !== 'pistol' || !canAct(intern) || intern.finishing || intern.healProgress !== undefined) return false
  if (isBusy(world, intern) && !intern.isAiming) return false
  intern.isAiming = true
  intern.facing = facingOf(heading)
  return true
}

export function lower(intern: Intern): void {
  intern.isAiming = undefined
}

/** Where a round stops when it meets nobody. Glass stops it, and low furniture is below the line. */
function endOfLine(from: Point, heading: Point, world: World): Point {
  const { tall, glazed } = barriersFor(world.state)
  const solid = [...tall, ...glazed]
  let [clear, blocked] = [0, pistol.range as number]
  const isBlocked = (metres: number) => solid.some(box => segmentTouches(from, add(from, scale(heading, metres)), box))
  if (!isBlocked(blocked)) return add(from, scale(heading, blocked))
  while (blocked - clear > 0.05) {
    const middle = (clear + blocked) / 2
    if (isBlocked(middle)) blocked = middle
    else clear = middle
  }
  return add(from, scale(heading, clear))
}

/**
 * Fire along the facing. Returns false unless the pistol is raised, ready and loaded. `aside` moves the line to the
 * shoulder that the player's camera looks over. A round stops at the first person, so whoever has somebody they spare
 * first in the line holds their fire.
 */
export function shoot(world: World, shooter: Intern, aside = 0, { spares }: Aim = {}): boolean {
  if (!shooter.isAiming || !canAct(shooter) || isBusy(world, shooter)) return false
  if (!shooter.loaded) {
    world.events.emit('empty', { intern: shooter.id })
    return false
  }
  const heading = headingOf(shooter.facing)
  const from = add(shooter.position, { x: -heading.z * aside, z: heading.x * aside })
  const reached = internsOf(world).flatMap(other => {
    const gap = subtract(other.position, from)
    const ahead = dot(gap, heading)
    const beside = Math.abs(gap.x * heading.z - gap.z * heading.x)
    const isInLine = other !== shooter && canAct(other) && ahead > 0 && ahead <= pistol.range && beside <= pistol.halfWidth
    const target = { position: other.position, isQuiet: other.gait === 'quiet' }
    return isInLine && hasClearView(shooter.position, target, world.state) && hasOpenWay(shooter.position, other.position, world.state) ? [{ other, ahead }] : []
  })
  const target = reached.toSorted((left, right) => left.ahead - right.ahead)[0]?.other
  if (target && hasGrace(world, shooter, target)) {
    shooter.lastMiss = { at: world.state.now, why: 'hands up' }
    return false
  }
  if (target && spares?.(target)) return false
  stopReload(world, shooter)
  shooter.loaded -= 1
  Object.assign(fighterOf(shooter), { staggeredUntil: world.state.now + pistol.secondsBetweenShots, graceUntil: undefined })
  const to = target ? { ...target.position } : endOfLine(from, heading, world)
  world.events.emit('shot', { intern: shooter.id, from, to, ...(target && { hit: target.id }) })
  if (target) wound(world, shooter, target)
  reportShot(world, shooter, target)
  return true
}

function wound(world: World, shooter: Intern, target: Intern) {
  refuseSurrender(world, target)
  target.health = Math.max(0, target.health - pistol.damage)
  target.lastHit = { by: shooter.id, at: world.state.now, heavy: true }
  world.events.emit('hit', { intern: target.id, by: shooter.id, damage: pistol.damage })
  if (target.health > 0) return stagger(world, target, pistol.staggers, true)
  interrupt(world, target)
  if (endFor(world, target.id, 'dead')) target.endedBy = { by: shooter.id, kind: 'shot' }
}

/** Start to load what fits. The rounds only move at the end. */
export function reload(world: World, intern: Intern): boolean {
  if (handOf(intern) !== 'pistol' || !canAct(intern) || isBusy(world, intern) || intern.reloadingUntil !== undefined) return false
  if (!intern.reserve || (intern.loaded ?? 0) >= pistol.capacity) return false
  interrupt(world, intern)
  intern.reloadingUntil = world.state.now + pistol.reloadSeconds
  world.events.emit('reload', { intern: intern.id, stage: 'started' })
  return true
}

function stopReload(world: World, intern: Intern) {
  if (intern.reloadingUntil === undefined) return
  intern.reloadingUntil = undefined
  world.events.emit('reload', { intern: intern.id, stage: 'stopped' })
}

/** Carry on one intern's reload for one tick, and lower a pistol that has left the hand. */
export function continueReload(world: World, intern: Intern): void {
  if (handOf(intern) !== 'pistol') lower(intern)
  if (intern.reloadingUntil === undefined) return
  if (handOf(intern) !== 'pistol' || intern.healProgress !== undefined || !canAct(intern)) return stopReload(world, intern)
  if (world.state.now < intern.reloadingUntil) return
  const moved = Math.min(pistol.capacity - (intern.loaded ?? 0), intern.reserve ?? 0)
  intern.loaded = (intern.loaded ?? 0) + moved
  intern.reserve = (intern.reserve ?? 0) - moved
  intern.reloadingUntil = undefined
  if (!intern.reserve) {
    intern.reserve = undefined
    loseItem(intern, 'ammo')
  }
  world.events.emit('reload', { intern: intern.id, stage: 'finished' })
}

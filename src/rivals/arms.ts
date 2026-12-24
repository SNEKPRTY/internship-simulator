import { aim, combatRules, reload, shoot } from '../combat/combat.ts'
import { handOf, isWeapon } from '../items/inventory.ts'
import { itemRules } from '../items/rules.ts'
import { direction, distance } from '../simulation/points.ts'
import type { Intern, Item } from '../simulation/types.ts'
import type { World } from '../simulation/world.ts'
import type { Mind } from './mind.ts'
import { isFinalStand, sparedBy, type Focus } from './stance.ts'
import type { Temperament } from './temperaments.ts'

export const armRules = {
  /** The least and most seconds they hold somebody in their sights, so there is time to break the line. */
  aimsFor: [1.2, 1.9],
  /** Closer than this they fight hand to hand, and further away they walk up first. */
  shootsBetween: [2, 10],
  /** How far beside somebody a shot can go, in metres: always, for each metre away, and at a runner. */
  strays: { always: 0.35, perMetre: 0.09, runner: 0.5 },
  /** A break this long, and they take aim from the start. */
  steadyFor: 1,
} as const

export const weaponOf = ({ carrying }: Intern) => carrying.find(isWeapon)

/** One weapon is enough, unless they find one they like better. Rounds only help somebody whose pistol is empty. */
export function wantsArm(rival: Intern, { weapons }: Temperament, item: Item): boolean {
  const hasRoom = rival.carrying.length < itemRules.slots
  if (item === 'ammo') return hasRoom && rival.carrying.includes('pistol') && !rival.loaded && !rival.reserve
  const current = weaponOf(rival)
  if (!weapons.includes(item)) return false
  return current ? weapons.indexOf(item) < weapons.indexOf(current) : hasRoom
}

/**
 * Hold somebody in the sights, then shoot. Returns whether that used the tick. A shot ends a contest outright, so they
 * keep it from somebody it could kill until they have beaten them before, as with a finisher.
 */
export function takeShot(world: World, rival: Intern, mind: Mind, { id, contact }: Focus): boolean {
  const { now, interns } = world.state
  const other = interns[id]
  const metres = distance(rival.position, contact.position)
  const [nearest, furthest] = armRules.shootsBetween
  if (handOf(rival) !== 'pistol' || metres < nearest) return false
  if (!rival.loaded) return rival.reloadingUntil !== undefined || reload(world, rival)
  if (!contact.isVisible || metres > furthest) return false
  if (contact.health <= combatRules.pistol.damage && !mind.beaten.has(id) && !isFinalStand(world)) return false
  if (mind.aim?.id !== id || now - mind.aim.at > armRules.steadyFor) {
    const [least, most] = armRules.aimsFor
    const { always, perMetre, runner } = armRules.strays
    const widest = always + perMetre * metres + (other.gait === 'sprint' ? runner : 0)
    mind.aim = { id, at: now, firesAt: now + least + world.random() * (most - least), stray: (world.random() * 2 - 1) * widest }
  }
  mind.aim.at = now
  const ahead = direction(rival.position, contact.position)
  const { stray } = mind.aim
  const target = { x: contact.position.x - ahead.z * stray, z: contact.position.z + ahead.x * stray }
  if (!aim(world, rival, direction(rival.position, target))) return false
  if (now >= mind.aim.firesAt && shoot(world, rival, 0, { spares: sparedBy(world, rival, mind, id) })) mind.aim = undefined
  return true
}

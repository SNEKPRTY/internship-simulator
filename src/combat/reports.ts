import { canHear, canSee } from '../simulation/perception.ts'
import type { Intern } from '../simulation/types.ts'
import { canAct, notify, type World } from '../simulation/world.ts'
import { headingOf, nameOf, placeOf } from './fighters.ts'
import { combatRules, type FinisherKind } from './rules.ts'

/** A long fight is one sound to the player, not one for each blow. */
const secondsBetweenSounds = 6
const lastSounds = new WeakMap<World['state'], number>()

/** Nia knows what happened when she took part or saw it. */
function isKnownToNia({ state }: World, ...involved: Intern[]): boolean {
  const { nia } = state.interns
  if (involved.includes(nia)) return true
  return canAct(nia) && involved.some(({ position }) =>
    canSee(nia.position, headingOf(nia.facing), { position, isQuiet: false }, state.open))
}

/** A sound gives a place and never a name. */
function reportSound(world: World, from: Intern, heardWithin: number, text: string, isUrgent = false) {
  const { state } = world
  const { nia } = state.interns
  if (!canAct(nia) || !canHear(placeOf(nia), placeOf(from), heardWithin, state.open)) return
  if (!isUrgent && state.now - (lastSounds.get(state) ?? -Infinity) < secondsBetweenSounds) return
  lastSounds.set(state, state.now)
  notify(world, { kind: 'sound', text, position: { ...from.position } })
}

export function reportHit(world: World, attacker: Intern, target: Intern): void {
  if (!isKnownToNia(world, attacker, target)) reportSound(world, target, combatRules.hitHeardWithin, 'You hear a fight.')
}

export function reportKnockout(world: World, attacker: Intern, target: Intern): void {
  const { seconds } = combatRules.knockout
  if (target.id === 'nia')
    notify(world, { kind: 'status', text: `${nameOf(attacker.id)} knocked you out. You will wake in ${seconds} seconds.` })
  else if (isKnownToNia(world, attacker, target))
    notify(world, { kind: 'status', text: `${nameOf(target.id)} is knocked out and will wake in ${seconds} seconds.` })
  else reportHit(world, attacker, target)
}

export function reportFinisher(world: World, attacker: Intern, target: Intern, kind: FinisherKind, done: boolean): void {
  if (target.id === 'nia') {
    const text = kind === 'kill' ? 'is about to kill you' : 'is putting you out of the round'
    if (!done) notify(world, { kind: 'status', text: `${nameOf(attacker.id)} ${text}.` })
    return
  }
  if (!isKnownToNia(world, attacker, target)) {
    const text = kind === 'kill' ? 'You hear a loud blow.' : 'You hear a quiet scuffle.'
    return reportSound(world, target, combatRules.finishers[kind].heardWithin, text, kind === 'kill' && done)
  }
  if (done)
    notify(world, {
      kind: 'status', text: `${nameOf(target.id)} is ${kind === 'kill' ? 'dead' : 'alive, but out of the round'}.`,
    })
}

export function reportShot(world: World, shooter: Intern, target?: Intern): void {
  if (!isKnownToNia(world, shooter, ...(target ? [target] : [])))
    return reportSound(world, shooter, combatRules.pistol.heardWithin, 'You hear a gunshot.', true)
  if (target?.outcome === 'dead' && target.id !== 'nia') notify(world, { kind: 'status', text: `${nameOf(target.id)} is dead.` })
}

export function reportWokeUp(world: World, attacker: Intern, target: Intern): void {
  if (attacker.id === 'nia') notify(world, { kind: 'status', text: `${nameOf(target.id)} woke up.` })
}

import { headingOf, isBusy } from '../combat/fighters.ts'
import { offerAction } from '../player/action.ts'
import { barriersFor, internRadius, keepClear, roomOf, solids, type Solid } from '../simulation/geometry.ts'
import { distance, dot, facingOf } from '../simulation/points.ts'
import type { GameState, Intern, Point, Vault } from '../simulation/types.ts'
import { canAct, internsOf, type System, type World } from '../simulation/world.ts'

export const vaultRules = {
  /** From the near edge to the middle of the body. */
  reach: 1,
  seconds: 0.6,
  landingHeardWithin: 6,
  lift: 0.62,
} as const

/** The only things made for vaulting. Each one is long from side to side, so people cross it along Z. */
const names: Record<string, string> = { gate: 'gate', counter: 'counter' }
export const vaultables: readonly Solid[] = solids.filter(({ id }) => names[id])

/** What an intern could vault from here if they went this way, and where they would come down. */
export function vaultFrom(state: GameState, { position: from }: Intern, heading: Point): { over: Solid; to: Point } | undefined {
  for (const over of vaultables) {
    const { minX, maxX, minZ, maxZ } = over.bounds
    const isBefore = from.z < minZ
    const gap = isBefore ? minZ - from.z : from.z - maxZ
    if (gap < 0 || gap > vaultRules.reach || from.x < minX || from.x > maxX) continue
    if (dot(heading, { x: 0, z: isBefore ? 1 : -1 }) < 0.7) continue
    const clear = internRadius + 0.05
    const to = {
      x: Math.min(maxX - internRadius, Math.max(minX + internRadius, from.x)), z: isBefore ? maxZ + clear : minZ - clear,
    }
    if (distance(to, keepClear(to, barriersFor(state))) < 0.01) return { over, to }
  }
  return undefined
}

/** Start over an obstacle. Once started, nothing stops it before the landing. */
export function beginVault(world: World, intern: Intern, heading: Point): boolean {
  if (!canAct(intern) || isBusy(world, intern) || intern.finishing || intern.healProgress !== undefined) return false
  const { state } = world
  const way = vaultFrom(state, intern, heading)
  if (!way) return false
  intern.vault = { from: { ...intern.position }, to: way.to, startedAt: state.now, endsAt: state.now + vaultRules.seconds }
  intern.facing = facingOf({ x: 0, z: way.to.z > intern.position.z ? 1 : -1 })
  world.events.emit('vault', { intern: intern.id, position: { ...intern.position }, hasLanded: false, within: 0 })
  return true
}

const shareOf = ({ startedAt, endsAt }: Vault, now: number) =>
  Math.min(1, Math.max(0, (now - startedAt) / (endsAt - startedAt)))

/** How far the body is off the floor. */
export function liftAt(vault: Vault | undefined, now: number): number {
  if (!vault) return 0
  const share = shareOf(vault, now)
  return 4 * share * (1 - share) * vaultRules.lift
}

function carryOver(world: World) {
  const { now } = world.state
  for (const intern of internsOf(world)) {
    const { vault } = intern
    if (!vault) continue
    const share = shareOf(vault, now)
    intern.position = {
      x: vault.from.x + (vault.to.x - vault.from.x) * share, z: vault.from.z + (vault.to.z - vault.from.z) * share,
    }
    intern.room = roomOf(intern.position)
    if (share < 1) continue
    intern.position = { ...vault.to }
    intern.vault = undefined
    world.events.emit('vault', {
      intern: intern.id, position: { ...intern.position }, hasLanded: true, within: vaultRules.landingHeardWithin,
    })
  }
}

/** Vaults in progress, then what Nia could vault now. It shows the landing and its noise before she commits. */
export const stepVault: System = (world, { look }) => {
  const { state } = world
  const { nia } = state.interns
  carryOver(world)
  state.vaultLanding = undefined
  if (!canAct(nia) || isBusy(world, nia) || nia.finishing || nia.healProgress !== undefined || state.offer.state === 'open') return
  const heading = look ?? headingOf(nia.facing)
  const way = vaultFrom(state, nia, heading)
  if (!way || state.prompt) return
  const isPressed = offerAction(
    world, { action: 'vault', text: `Vault the ${names[way.over.id]}. The landing is loud.`, label: 'Vault' }, way.over.id)
  if (isPressed) beginVault(world, nia, heading)
  else state.vaultLanding = way.to
}

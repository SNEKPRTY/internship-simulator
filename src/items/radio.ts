import { headingOf } from '../combat/fighters.ts'
import { barriersFor, roomOf } from '../simulation/geometry.ts'
import { canHear } from '../simulation/perception.ts'
import { add, scale } from '../simulation/points.ts'
import type { GameState, Intern, Point } from '../simulation/types.ts'
import { canAct, notify, type World } from '../simulation/world.ts'
import { loseItem } from './inventory.ts'
import { itemRules } from './rules.ts'

const { radio: rules } = itemRules
const halfWidth = 0.15
const stepMetres = 0.1

/** Where a radio slid along the floor stops: at full reach, or against the first thing in its way. */
export function landingFrom({ open }: Pick<GameState, 'open'>, { position, facing }: Intern, towards = headingOf(facing)): Point {
  const { standing } = barriersFor(open)
  const step = scale(towards, stepMetres)
  let at = position
  for (let metres = stepMetres; metres <= rules.metres + 1e-6; metres += stepMetres) {
    const next = add(at, step)
    const isBlocked = standing.some(({ minX, maxX, minZ, maxZ }) =>
      next.x > minX - halfWidth && next.x < maxX + halfWidth && next.z > minZ - halfWidth && next.z < maxZ + halfWidth)
    if (isBlocked) break
    at = next
  }
  return { ...at }
}

/** Send a carried radio off ahead. It is used up, and it gives rivals a place to look and nothing else. */
export function placeRadio(world: World, intern: Intern, towards?: Point): boolean {
  if (!canAct(intern) || !loseItem(intern, 'radio')) return false
  const { state } = world
  const playsAt = state.now + rules.waits
  state.radios = [...(state.radios ?? []), {
    from: { ...intern.position }, position: landingFrom(state, intern, towards),
    placedAt: state.now, playsAt, endsAt: playsAt + rules.plays, sounds: 0,
  }]
  return true
}

/** Play each radio, then clear it away. */
export function playRadios(world: World): void {
  const { state, events } = world
  const { now, interns: { nia } } = state
  for (const radio of state.radios ?? []) {
    const { position, playsAt, sounds } = radio
    const isDue = sounds * rules.every < rules.plays && now >= playsAt + sounds * rules.every - 1e-6
    if (!isDue) continue
    radio.sounds += 1
    events.emit('diversion', { position: { ...position }, within: rules.heardWithin, from: 'radio' })
    if (sounds === 0 && canAct(nia) && canHear(nia, { position, room: roomOf(position) }, rules.heardWithin, state.open))
      notify(world, { kind: 'sound', text: 'The radio starts to play.', position: { ...position } })
  }
  if (state.radios) state.radios = state.radios.filter(({ endsAt }) => endsAt > now)
}

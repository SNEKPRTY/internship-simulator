import { walk } from '../interns/walk.ts'
import { rooms } from '../simulation/geometry.ts'
import { findPath } from '../simulation/navigation.ts'
import { direction, distance } from '../simulation/points.ts'
import type { Intern, Point } from '../simulation/types.ts'
import { canAct, internsOf, type System, type World } from '../simulation/world.ts'

const idle: Point = { x: 0, z: 0 }

function placeInside(intern: Intern, world: World): Point | undefined {
  const { warning } = world.state
  const goal = warning?.routes[intern.room]?.at(-1)
  const room = rooms.find(each => each.id === goal)
  // Each rival stops at its own spot, so they do not stand inside one another.
  const share = 0.3 + 0.13 * Object.keys(world.state.interns).indexOf(intern.id)
  return room && {
    x: room.bounds.minX + (room.bounds.maxX - room.bounds.minX) * share,
    z: room.bounds.minZ + (room.bounds.maxZ - room.bounds.minZ) * 0.5,
  }
}

/** Stand-in: rivals only leave a closing room. The rivals thread replaces this with perception and decisions. */
export const stepRivals: System = (world, _input, seconds) => {
  for (const rival of internsOf(world)) {
    if (rival.id === 'nia' || !canAct(rival)) continue
    const goal = placeInside(rival, world)
    const next = goal && findPath(rival.position, goal, world.state.open)?.[0]
    const isThere = !next || distance(rival.position, next) < 0.1
    walk(world, rival, isThere ? idle : direction(rival.position, next), 'walk', seconds)
  }
}

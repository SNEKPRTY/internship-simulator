import { walk } from '../interns/walk.ts'
import type { Warning } from '../lockout/lockout.ts'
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

const plans = new WeakMap<Intern, { warning: Warning | undefined; path: Point[] }>()

/** Finding a path is slow, so each rival keeps one until the warning changes. */
function pathTo(rival: Intern, goal: Point, { state }: World): Point[] {
  const known = plans.get(rival)
  if (known && known.warning === state.warning) return known.path
  const path = findPath(rival.position, goal, state.open) ?? []
  plans.set(rival, { warning: state.warning, path })
  return path
}

/** Stand-in: rivals only leave a closing room. The rivals thread replaces this with perception and decisions. */
export const stepRivals: System = (world, _input, seconds) => {
  for (const rival of internsOf(world)) {
    if (rival.id === 'nia') continue
    if (!canAct(rival)) {
      rival.gait = 'still'
      continue
    }
    const goal = placeInside(rival, world)
    const path = goal ? pathTo(rival, goal, world) : []
    if (path[0] && distance(rival.position, path[0]) < 0.1) path.shift()
    walk(world, rival, path[0] ? direction(rival.position, path[0]) : idle, 'walk', seconds)
  }
}

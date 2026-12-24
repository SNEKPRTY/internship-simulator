import type { Intern } from '../../simulation/types.ts'
import type { Motion, PoseInput } from './pose.ts'

const severeHealth = 35
const heavySeconds = 0.5

/** Turns what the rules say about an intern into what their body should be doing. It only reads the state. */
export function createMotionReader() {
  let last: { x: number; z: number } | undefined
  let speed = 0
  let health: number | undefined
  let hurtUntil = -1
  let action: { motion: Motion; until: number; length: number } | undefined

  return function read(intern: Intern, now: number, seconds: number): PoseInput {
    const { position, gait, outcome, knockedOutUntil, attackingUntil = 0, evadingUntil = 0, healProgress } = intern
    if (seconds > 0) {
      const travelled = last ? Math.hypot(position.x - last.x, position.z - last.z) : 0
      // Rules tick at their own rate, so smooth over frames. A restart or respawn is not a sprint.
      const measured = travelled > 1 ? 0 : travelled / seconds
      speed += (measured - speed) * Math.min(1, seconds * 14)
      last = { x: position.x, z: position.z }
    }
    if (health !== undefined && intern.health < health - 0.5) hurtUntil = now + 0.4
    health = intern.health

    const injured = intern.health < severeHealth
    if (knockedOutUntil !== undefined || outcome === 'dead' || outcome === 'incapacitated') {
      action = undefined
      return { motion: 'knockedOut', speed: 0, injured }
    }
    const until = Math.max(evadingUntil, attackingUntil)
    if (until > now) {
      if (action?.until !== until) {
        const length = until - now
        action = { motion: evadingUntil === until ? 'evade' : (intern.attack?.heavy ?? length > heavySeconds) ? 'heavy' : 'light', until, length }
      }
      return { motion: action.motion, speed, injured, length: action.length, action: until }
    }
    action = undefined
    if (hurtUntil > now && hurtUntil - now < 0.5) return { motion: 'hurt', speed, injured }
    if (healProgress !== undefined) return { motion: 'use', speed, injured }
    if (intern.reloadingUntil !== undefined) return { motion: 'use', speed, injured }
    if (intern.isAiming) return { motion: 'aim', speed, injured }
    if (gait === 'quiet') return { motion: 'quiet', speed, injured }
    if (speed < 0.05) return { motion: 'idle', speed: 0, injured }
    return { motion: gait === 'sprint' ? 'sprint' : 'walk', speed, injured }
  }
}

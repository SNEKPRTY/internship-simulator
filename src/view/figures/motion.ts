import type { Intern, Point } from '../../simulation/types.ts'
import type { Motion, PoseInput } from './pose.ts'

const severeHealth = 35
const hurtSeconds = 0.45

/**
 * Turns what the rules say about an intern into what their body should be doing. It only reads the state.
 * `attacker` is where the last person to hit them stands.
 */
export function createMotionReader() {
  let last: { x: number; z: number } | undefined
  let speed = 0
  let action: { motion: Motion; until: number; length: number; landsAfter?: number } | undefined

  return function read(intern: Intern, now: number, seconds: number, attacker?: Point): PoseInput {
    const { position, facing, gait, outcome, knockedOutUntil, attackingUntil = 0, evadingUntil = 0, vault, attack, finishing, lastHit, healProgress } = intern
    if (seconds > 0) {
      const travelled = last ? Math.hypot(position.x - last.x, position.z - last.z) : 0
      // Rules tick at their own rate, so smooth over frames. A restart or respawn is not a sprint.
      const measured = travelled > 1 ? 0 : travelled / seconds
      speed += (measured - speed) * Math.min(1, seconds * 14)
      last = { x: position.x, z: position.z }
    }
    const injured = intern.health < severeHealth
    const down = outcome === 'dead' || outcome === 'incapacitated' ? outcome
      : knockedOutUntil !== undefined ? 'knockedOut' : undefined
    if (down) {
      action = undefined
      return { motion: down, speed: 0, injured }
    }
    const until = Math.max(evadingUntil, attackingUntil, vault?.endsAt ?? 0, finishing?.kind === 'kill' ? finishing.endsAt : 0)
    if (until > now) {
      if (action?.until !== until) {
        const motion = vault?.endsAt === until ? 'vault' : finishing ? 'finish' : evadingUntil === until ? 'evade' : attack?.heavy ? 'heavy' : 'light'
        action = { motion, until, length: until - now, landsAfter: attack && attack.landsAt - now }
      }
      return { motion: action.motion, speed, injured, length: action.length, landsAfter: action.landsAfter, action: until }
    }
    action = undefined
    if (lastHit && now >= lastHit.at && now - lastHit.at < hurtSeconds) {
      const towards = attacker ? { x: attacker.x - position.x, z: attacker.z - position.z } : { x: 0, z: 0 }
      const isFromBehind = towards.x * Math.sin(facing) + towards.z * Math.cos(facing) < 0
      return { motion: isFromBehind ? 'shoved' : 'hurt', speed, injured, action: lastHit.at }
    }
    if (intern.surrender) return { motion: 'surrender', speed: 0, injured }
    if (finishing) return { motion: 'restrain', speed: 0, injured: false }
    if (healProgress !== undefined) return { motion: 'use', speed, injured }
    if (intern.reloadingUntil !== undefined) return { motion: 'use', speed, injured }
    if (intern.isAiming) return { motion: 'aim', speed, injured }
    if (gait === 'quiet') return { motion: 'quiet', speed, injured }
    if (speed < 0.05) return { motion: 'idle', speed: 0, injured }
    return { motion: gait === 'sprint' ? 'sprint' : 'walk', speed, injured }
  }
}

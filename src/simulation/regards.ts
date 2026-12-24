import type { Intern, InternId } from './types.ts'

/** What the story decided. It stays in force when a truce runs out or an accusation fades. */
const lasting = new WeakMap<Intern, Set<InternId>>()

export const isLastingRegard = (holder: Intern, about: InternId): boolean => lasting.get(holder)?.has(about) ?? false

/** Set what somebody thinks of somebody else. An opinion that does not last never replaces one that does. */
export function setRegard(holder: Intern, about: InternId, opinion: 'trusts' | 'blames' | undefined, isLasting = false): void {
  if (!isLasting && isLastingRegard(holder, about)) return
  if (isLasting) lasting.set(holder, (lasting.get(holder) ?? new Set()).add(about))
  const { [about]: _old, ...rest } = holder.regards ?? {}
  holder.regards = opinion ? { ...rest, [about]: opinion } : rest
}

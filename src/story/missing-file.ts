/** The name of Nia's playable memory in the scene queue. */
export const missingFile = 'the missing file'
/** Short scenes, filmed where the interns stand. Each plays at most once in a round. */
export const offerScene = 'the offer'
export const witnessScene = 'the witness'
export const answerScene = 'the answer'
export const accusedScene = 'the accused'
export const partnerScene = 'another partner'
export const coverScene = 'from cover'
/** Short memories. */
export const handoffScene = 'the messy handoff'
export const saturdayScene = 'the saturday shift'

/** Something said within earshot. */
export type HealOffer = {
  offeredBy: string
  accused: string
  heardBy: readonly string[]
  /** Who actually holds the heal now. */
  healHeldBy: string | undefined
  /** The heal is only given for backing the accusation. */
  needsBacking: boolean
  /** Interns who saw the accused take it first hand. */
  witnesses: readonly string[]
}

/** The one condition for The Missing File, with or without the optional mission. */
export const triggersMissingFile = (offer: HealOffer, intern: string) =>
  intern === 'nia' && offer.needsBacking && offer.healHeldBy === offer.offeredBy &&
  offer.heardBy.includes(intern) && !offer.witnesses.includes(intern)

export type SceneQueue = { waiting: readonly string[]; playing?: string; played: readonly string[] }
export const emptySceneQueue: SceneQueue = { waiting: [], played: [] }

export function queueScene(queue: SceneQueue, scene: string): SceneQueue {
  if (queue.playing === scene || queue.waiting.includes(scene) || queue.played.includes(scene)) return queue
  return { ...queue, waiting: [...queue.waiting, scene] }
}

/** A queued scene waits for a safe break. Only playback pauses the round clock. */
export function playNext(queue: SceneQueue, isSafe: boolean): SceneQueue {
  const [next, ...waiting] = queue.waiting
  return queue.playing || !next || !isSafe ? queue : { ...queue, waiting, playing: next }
}

/** Play a scene now, ahead of what waits, or not at all. For moments that would be stale later. */
export function playAtOnce(queue: SceneQueue, scene: string, isSafe: boolean): SceneQueue {
  return isSafe && !queue.playing && !queue.played.includes(scene) ? { ...queue, playing: scene } : queue
}

export function finishScene(queue: SceneQueue): SceneQueue {
  return queue.playing ? { waiting: queue.waiting, played: [...queue.played, queue.playing] } : queue
}

export const isClockPaused = (queue: SceneQueue) => queue.playing !== undefined

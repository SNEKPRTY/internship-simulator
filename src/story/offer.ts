import type { System } from '../simulation/world.ts'
import { finishScene, playNext } from './missing-file.ts'

/** Stand-in: scenes can play, but nobody makes the offer yet. The story piece owns the offer and its choices. */
export const stepStory: System = ({ state }) => {
  const isSafe = !state.warning && state.open.includes(state.interns.nia.room)
  state.scenes = playNext(state.scenes, isSafe)
}

export const stepScene: System = ({ state }, input) => {
  if (input.sceneFinished) state.scenes = finishScene(state.scenes)
}

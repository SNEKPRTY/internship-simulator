<script lang="ts">
  import { onMount } from 'svelte'
  import { openFilm } from '../../view/story/film.ts'
  import { filmLive, stageRound, type LiveBeat } from '../../view/story/live-scenes.ts'
  import type { Session } from '../session.svelte.ts'
  import Cutscene from './Cutscene.svelte'

  let { session }: { session: Session } = $props()
  let beat = $state.raw<LiveBeat>()
  let next = $state.raw(() => {})

  onMount(() => {
    const direct = () => filmLive(session.scene ?? '', session.state, innerWidth / innerHeight)
    const beats = direct()
    // A scene that cannot be filmed must not leave the clock frozen.
    if (!beats) return session.finishScene()
    let live = beats
    let film = openFilm(live, session.settings.lessMotion)
    next = () => film.next()
    // A turned phone gets shots of its own, from the same line on.
    const refilm = () => {
      const { index } = film
      live = direct()!
      film = openFilm(live, session.settings.lessMotion)
      for (let passed = 0; passed < index; passed++) film.next()
    }
    window.addEventListener('resize', refilm)
    let before = performance.now()
    let isFirst = true
    const frame = (now: number) => {
      const seconds = document.hidden ? 0 : Math.min(0.1, (now - before) / 1000)
      before = now
      film.update(seconds)
      if (film.isDone) return session.finishScene()
      request = requestAnimationFrame(frame)
      beat = live[film.index]!
      const { poses, healHeldBy } = beat
      const state = stageRound(session.state, beat, session.settings.lessMotion ? 1 : film.progress)
      session.film(state, isFirst ? 0 : seconds, { shot: film.shot, poses, healHeldBy })
      isFirst = false
    }
    let request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      window.removeEventListener('resize', refilm)
    }
  })
</script>

<Cutscene speaker={beat?.speaker} line={beat?.line} isThought={beat?.speaker?.endsWith('thinking')} onnext={next} onskip={() => session.finishScene()} />

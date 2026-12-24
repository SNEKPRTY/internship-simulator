<script lang="ts">
  import { onMount } from 'svelte'
  import { handoffScene } from '../../story/missing-file.ts'
  import { openFilm, type Beat } from '../../view/story/film.ts'
  import { openNightStage, type NightShots } from '../../view/story/night-stage.ts'
  import type { Session } from '../session.svelte.ts'
  import Cutscene from './Cutscene.svelte'

  let { session }: { session: Session } = $props()
  const isHandoff = $derived(session.scene === handoffScene)
  let beat = $state.raw<Beat>()
  let next = $state.raw(() => {})

  const messyHandoff = (shots: NightShots): Beat[] => [
    { place: 'Two months ago, 5:45 pm', shot: shots.arrive, to: shots.arriveNear, speaker: 'Teammate', line: "It's all there. Mostly. I have to run.", cue: 'looks up', seconds: 3.6 },
    { shot: shots.alone, to: shots.aloneFar, cue: 'visitor leaves', seconds: 3 },
    { shot: shots.mess, seconds: 1.6, cue: 'reads' },
    { shot: shots.mess, cue: 'straightens', seconds: 1.6 },
    { shot: shots.signature, cue: 'checks the signature', speaker: 'Nia, thinking', line: 'Nobody signed the last page.' },
    { shot: shots.nia, to: shots.niaNear, speaker: 'Nia, thinking', line: 'I fixed it, and I never said a word.', cue: 'looks up' },
  ]
  const saturdayShift = (shots: NightShots): Beat[] => [
    { place: 'Six weeks ago, 9:40 pm', shot: shots.late, to: shots.lateNear, seconds: 3.2, cue: 'on the phone' },
    { shot: shots.nia, to: shots.niaNear, speaker: 'Mom', line: 'Can I give up one Saturday shift, baby? Just the one.' },
    { shot: shots.niaNear, speaker: 'Nia', line: 'Yes, of course. We can manage.' },
    { shot: shots.monitor, speaker: 'Nia, thinking', line: 'I said yes before I looked at my own.' },
    { shot: shots.niaNear, to: shots.nia, seconds: 2.4, cue: 'tired' },
  ]

  onMount(() => {
    const stage = openNightStage(isHandoff ? 'handoff' : 'saturday')
    session.filmStage(stage, 0)
    const beatsOf = isHandoff ? messyHandoff : saturdayShift
    const film = openFilm(beatsOf(stage.shots), session.settings.lessMotion)
    next = () => film.next()
    let before = performance.now()
    const frame = (now: number) => {
      const seconds = document.hidden ? 0 : Math.min(0.1, (now - before) / 1000)
      before = now
      film.update(seconds)
      if (film.isDone) return session.finishScene()
      request = requestAnimationFrame(frame)
      if (beat !== film.beat) {
        beat = film.beat
        if (beat.cue) stage.cue(beat.cue)
      }
      stage.film(film.shot)
      session.filmStage(stage, seconds)
    }
    let request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      stage.dispose()
    }
  })
</script>

<Cutscene speaker={beat?.speaker} line={beat?.line} isThought={beat?.speaker?.endsWith('thinking')}
  place={beat?.place} onnext={next} onskip={() => session.finishScene()} />

<script lang="ts">
  import { announcedFor, openWakeUp } from '../view/story/wake-up.ts'
  import { everyFrame } from './film-clock.ts'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'
  import Cutscene from './story/Cutscene.svelte'

  let { session }: { session: Session } = $props()
  // The round stands still behind this screen, so one reading of it is enough.
  // svelte-ignore state_referenced_locally
  const opening = openWakeUp(session.state, session.settings.lessMotion)
  const { film } = opening
  let beat = $state.raw(film.beat)
  let age = $state(0)
  /** Getting up early must not cut the subtitle off while the PA still talks. */
  const line = $derived(beat.cue === 'rising' && age > announcedFor ? undefined : beat.line)
  const canRise = $derived(beat.cue === 'lying')

  $effect(() => everyFrame(seconds => {
    age += seconds
    film.update(seconds)
    beat = film.beat
    const look = opening.look(seconds)
    session.film(opening.state, seconds, look)
    if (film.isDone) session.play()
  }))
  function next() {
    film.next()
    beat = film.beat
  }
</script>

{#if beat.cue === 'eyes'}<div class="eyes" aria-hidden="true"><i></i><i></i></div>{/if}
<Cutscene
  speaker={beat.speaker} {line} onskip={() => session.play()} onnext={beat.cue === 'eyes' ? next : undefined}
  task={canRise ? 'You are Nia Brooks. Be one of the last two inside, or find another way out.' : undefined}>
  {#if canRise}<button class="button rise" {@attach takeFocus} onclick={next}>Get up</button>{/if}
</Cutscene>

<style>
  .eyes i {
    position: fixed; left: -20%; width: 140%; height: 62%; background: #050706; filter: blur(12px);
    animation: open 5s cubic-bezier(0.6, 0, 0.3, 1) forwards;
  }
  .eyes i:first-child { top: 0; border-radius: 0 0 50% 50%; --away: -88%; }
  .eyes i:last-child { bottom: 0; border-radius: 50% 50% 0 0; --away: 88%; }
  @keyframes open {
    0%, 12% { transform: none; }
    30% { transform: translateY(calc(var(--away) * 0.45)); }
    42% { transform: translateY(calc(var(--away) * 0.12)); }
    100% { transform: translateY(var(--away)); }
  }
  .rise { position: absolute; left: 50%; top: 58%; min-width: 10rem; translate: -50% 0; text-align: center; }
</style>

<script lang="ts">
  import { openHrFilm } from '../view/story/hr-film.ts'
  import { everyFrame } from './film-clock.ts'
  import Mark from './Mark.svelte'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'
  import Cutscene from './story/Cutscene.svelte'
  import { internNames } from './words.ts'

  let { session }: { session: Session } = $props()
  // The round is over, so its result can no longer change.
  // svelte-ignore state_referenced_locally
  const { beside, parting } = session.result?.won ? session.result : {}
  // svelte-ignore state_referenced_locally
  const { film, stage } = openHrFilm(beside, parting, session.settings.lessMotion)
  let beat = $state.raw(film.beat)
  let isSigned = $state(false)
  const chair = beside ? `${internNames[beside].split(' ')[0]} sits in the chair next to yours.` : 'The chair next to yours is empty.'

  $effect(() => {
    const stop = everyFrame(seconds => {
      film.update(seconds)
      beat = film.beat
      session.filmStage(stage, seconds)
      if (film.isDone) session.finishEnding()
    })
    return () => {
      stop()
      stage.dispose()
    }
  })
  function next() {
    film.next()
    beat = film.beat
  }
</script>

<div class="dark" aria-hidden="true"></div>
<Cutscene place="Human Resources" speaker={beat.speaker} line={beat.line} onnext={beat.waits ? undefined : next} onskip={() => session.finishEnding()}>
  <p class="said">Human Resources. {chair}</p>
  {#if beat.cue === 'envelope'}
    <button class="button open" {@attach takeFocus} onclick={next}>Open the envelope</button>
  {:else if beat.cue === 'letter'}
    <div class="sheet letter">
      <Mark />
      <h2>Your return offer</h2>
      <p>Dear Nia,</p>
      <p>We are delighted to invite you back. Everyone loved having you, and we hope the trip was a highlight of your summer.</p>
      <p>Please sign below.</p>
      <div class="signature push">
        {#if isSigned}
          <svg viewBox="0 0 280 70" role="img" aria-label="Signed, Nia Brooks">
            <path pathLength="1" d="M10 54C14 36 20 18 24 12C26 28 34 46 40 52C43 36 48 20 54 8M62 34C60 44 60 52 66 50C71 48 73 40 75 33M65 24l1 1M94 34C84 30 77 42 81 49C86 54 94 42 96 34C94 44 95 52 102 49C108 46 112 40 116 34M134 10C130 26 126 42 125 54M129 14C144 4 156 14 140 27C158 26 156 50 126 52M164 34C163 42 162 48 161 53C164 42 170 33 178 34M190 34C180 34 178 50 188 51C198 50 199 35 190 34C196 38 202 36 206 34M212 34C202 34 200 50 210 51C220 50 221 35 212 34C217 37 222 34 226 28C231 18 231 6 227 12C223 24 222 40 221 52C225 42 232 34 236 36C238 42 228 43 229 43C234 46 236 52 242 50C249 46 254 38 256 33C256 39 264 43 261 49C257 53 250 52 248 49M261 50C267 50 271 47 275 43" />
          </svg>
        {/if}
        <span>Nia Brooks</span>
      </div>
      {#if isSigned}
        <button class="button" {@attach takeFocus} onclick={next}>Take your copy and leave</button>
      {:else}
        <button class="button" {@attach takeFocus} onclick={() => (isSigned = true)}>Sign the offer</button>
      {/if}
    </div>
  {/if}
</Cutscene>

<style>
  /* The round goes dark before the next room comes up. */
  .dark { position: fixed; inset: 0; background: #050706; pointer-events: none; animation: lift 1.8s ease-in forwards; }
  @keyframes lift { 0%, 35% { opacity: 1; } 100% { opacity: 0; } }
  /* For screen readers. Everybody else sees who is in the chair. */
  .said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .open { position: absolute; left: 50%; top: 66%; translate: -50% 0; }
  .letter { inset: 0; margin: auto; width: min(100%, 34rem); height: fit-content; max-height: calc(100% - 7rem); }
  .signature { position: relative; padding-top: 4rem; }
  .signature span { display: block; border-top: 2px solid var(--ink); padding-top: 0.3rem; color: var(--ink-soft); }
  .signature svg { position: absolute; left: 0.5rem; bottom: 1.3rem; width: 16rem; }
  .signature path {
    fill: none; stroke: var(--pen); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round;
    stroke-dasharray: 1; animation: sign 1.8s ease-in-out both;
  }
  @keyframes sign { from { stroke-dashoffset: 1; } }
  @media (max-height: 42rem) and (min-width: 40rem) {
    /* A phone on its side or a low window has the words on the left and the signature on the right. */
    .letter { display: grid; grid-template-columns: 1.3fr 1fr; gap: 0.5rem 2.5rem; width: min(100%, 46rem); max-height: calc(100% - 2 * clamp(2.9rem, 9.5vh, 6rem)); padding: 1rem 1.75rem; }
    .letter > :global(*) { grid-column: 1; }
    .letter .signature { grid-area: 1 / 2 / 5 / 3; align-self: end; margin: 0; }
    .letter .button { grid-area: 5 / 2; align-self: end; }
    .signature svg { width: 13rem; }
  }
</style>

<script lang="ts">
  import { onMount } from 'svelte'
  import Ending from './Ending.svelte'
  import Help from './Help.svelte'
  import { takeFocus } from './menus.ts'
  import Pause from './Pause.svelte'
  import PlayScreen from './PlayScreen.svelte'
  import Result from './Result.svelte'
  import { Session } from './session.svelte.ts'
  import Settings from './Settings.svelte'
  import Title from './Title.svelte'
  import WakeUp from './WakeUp.svelte'

  let canvas: HTMLCanvasElement
  let session = $state.raw<Session>()
  onMount(() => {
    const opened = new Session(canvas)
    session = opened
    // A phone should read about thumbs before the first tap.
    if (matchMedia('(pointer: coarse)').matches) opened.controls.use('touch')
    return opened.open(new URLSearchParams(location.search))
  })
</script>

<canvas bind:this={canvas} tabindex="-1" aria-label="The office"></canvas>

{#if session}
  <div class:less-motion={session.settings.lessMotion}>
    {#if session.panel === 'settings'}<Settings {session} />
    {:else if session.panel === 'help'}<Help {session} />
    {:else if session.phase === 'title'}<Title {session} />
    {:else if session.phase === 'opening'}<WakeUp {session} />
    {:else if session.phase === 'playing'}{#key session.round}<PlayScreen {session} />{/key}
    {:else if session.phase === 'paused'}<Pause {session} />
    {:else if session.phase === 'memory'}
      <div class="sheet" data-menu>
        <h2>The Missing File</h2>
        <button class="button push" {@attach takeFocus} onclick={() => session?.finishMemory()}>Come back to the office</button>
      </div>
    {:else if session.phase === 'ending'}<Ending {session} />
    {:else if session.phase === 'result'}<Result {session} />{/if}
  </div>
{/if}

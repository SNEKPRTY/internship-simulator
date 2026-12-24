<script lang="ts">
  import { internNames, lossWords } from './words.ts'
  import Mark from './Mark.svelte'
  import { takeFocusSoon } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
  const result = $derived(session.result)
</script>

{#if result}
  <div class="sheet" class:lost={!result.won} data-menu>
    <Mark />
    {#if result.won}
      <h2>Return offer signed</h2>
      {#if result.way === 'escaped'}<p>You found another way out and left alone.</p>
      {:else if result.beside}<p>You were released with {internNames[result.beside]}. Both offers are taken.</p>
      {:else}<p>You were released through the main doors.</p>{/if}
    {:else}
      {@const words = lossWords(result.loss)}
      <h2>Your internship has ended</h2>
      <p>{words.cause}</p>
      <p class="soft">{words.advice}</p>
    {/if}
    <p class="soft">Your shift lasted {result.minutes}.</p>
    <div class="actions push">
      <button class="button" {@attach takeFocusSoon} onclick={() => session.restart()}>{result.won ? 'Start another shift' : 'Try again'}</button>
      <button class="button quiet" onclick={() => session.leave()}>Main menu</button>
    </div>
  </div>
{/if}

<style>
  /* A dismissal comes on the carbon copy. */
  .lost { --paper: #d9c3bb; }
  .lost .soft { color: #5b3f37; }
</style>

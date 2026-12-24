<script lang="ts">
  import Mark from './Mark.svelte'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
</script>

<main class="sheet" data-menu>
  <Mark />
  <h1>Internship Simulator</h1>
  <p>Four interns wake in a sealed office. Its rooms fill with gas one by one, and the last two interns inside get a return offer. Hide, bargain or fight. You are Nia Brooks.</p>
  <div class="actions push">
    {#if session.view === 'failed'}
      <p role="alert">This browser could not open the 3D view. Try a browser with WebGL 2.</p>
    {:else}
      {#key session.view}<button class="button start" {@attach takeFocus} disabled={session.view !== 'ready'} onclick={() => session.start('normal')}>
        {session.view === 'ready' ? 'Start your shift' : 'Opening the office…'}
      </button>{/key}
    {/if}
    <button class="button quiet" onclick={() => (session.panel = 'help')}>How to play</button>
    <button class="button quiet" onclick={() => (session.panel = 'settings')}>Settings</button>
  </div>
</main>

<style>
  .start { min-height: 3.75rem; font-size: 1.25rem; }
</style>

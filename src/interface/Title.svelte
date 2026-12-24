<script lang="ts">
  import Mark from './Mark.svelte'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
</script>

<main class="sheet" data-menu>
  <Mark />
  <h1>Internship Simulator</h1>
  <p>Eight interns wake in a sealed office. Its rooms fill with gas one by one, and the last two interns inside get a return offer. Hide, bargain or fight. You are Nia Brooks.</p>
  <div class="actions push">
    {#if session.view === 'failed'}
      <p role="alert">This browser could not open the 3D view. Try a browser with WebGL 2.</p>
    {:else}
      {#key session.view}<button class="button start" data-shift {@attach takeFocus} disabled={session.view !== 'ready'} onclick={() => session.start('normal')}>
        {session.view === 'ready' ? 'Start your shift' : 'Opening the office…'}
        <small>Ground floor, about 6 minutes</small>
      </button>{/key}
      <button class="button quiet" data-shift disabled={session.view !== 'ready'} onclick={() => session.start('whole-office')}>
        Start a long shift
        <small>All three floors, about 36 minutes</small>
      </button>
    {/if}
    <button class="button quiet" onclick={() => (session.panel = 'help')}>How to play</button>
    <button class="button quiet" onclick={() => (session.panel = 'settings')}>Settings</button>
  </div>
</main>

<style>
  .start { min-height: 3.75rem; font-size: 1.25rem; }
  small { display: block; text-wrap: balance; margin-top: 0.15rem; font-size: 0.9375rem; font-weight: 450; }
  @media (max-height: 30rem) {
    .button { padding: 0.4rem 0.75rem; }
    .start { min-height: 0; font-size: 1.0625rem; }
    small { margin: 0; font-size: 0.8125rem; line-height: 1.2; }
  }
</style>

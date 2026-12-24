<script lang="ts">
  import { clock } from './hud.ts'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
  const closing = $derived(session.hud?.closing)
</script>

<div class="sheet" data-menu role="dialog" aria-label="Paused">
  <h2>Paused</h2>
  <p>
    {#if closing}{closing.rooms} will close in {clock(closing.seconds)}. The clock is stopped until you resume.
    {:else}The clock is stopped until you resume.{/if}
  </p>
  <div class="actions push">
    <button class="button" {@attach takeFocus} onclick={() => session.resume()}>Resume</button>
    <button class="button quiet" onclick={() => (session.panel = 'help')}>How to play</button>
    <button class="button quiet" onclick={() => (session.panel = 'settings')}>Settings</button>
    <button class="button quiet" onclick={() => session.leave()}>Leave the shift</button>
  </div>
</div>

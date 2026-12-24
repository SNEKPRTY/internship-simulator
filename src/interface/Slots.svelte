<script lang="ts">
  import { nameOf } from './controls.ts'
  import type { Hud } from './hud.ts'
  import type { Session } from './session.svelte.ts'

  let { session, slots }: { session: Session; slots: Hud['slots'] } = $props()
  const isTouch = $derived(session.device === 'touch')
  const carried = $derived(slots.filter(({ name }) => name).length)
</script>

<div class="slots" class:touch={isTouch} role="group" aria-label="Carried items">
  {#each slots as { name, isInHand }, index (index)}
    {#if name && isTouch && !isInHand}
      <button class="slot" tabindex="-1" onclick={() => session.controls.press('next', 'slot')}>{name}</button>
    {:else}
      <span class="slot" class:hand={isInHand} class:free={!name}>{name ?? 'free'}{#if isInHand}<span class="words">, in your hand</span>{/if}</span>
    {/if}
  {/each}
  {#if carried && isTouch}
    <button class="down" tabindex="-1" onclick={() => session.controls.press('drop', 'slot')}>Put down</button>
  {:else if carried}
    <small>{#if carried > 1}<kbd>{nameOf('next', session.device)}</kbd> change{/if} <kbd>{nameOf('drop', session.device)}</kbd> put down</small>
  {/if}
</div>

<style>
  .slots { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .slot {
    min-width: 4.5rem; padding: 0.25rem 0.6rem; border: 2px solid var(--line); background: var(--glass); color: var(--paper);
    font: 500 0.95rem/1.2 Archivo, system-ui, sans-serif; text-align: center; text-transform: capitalize; text-shadow: none;
  }
  .hand { border-color: var(--paper); font-weight: 700; }
  .free { color: var(--muted); border-style: dashed; }
  .down { min-height: 2.75rem; border: 0; background: none; color: var(--paper); font: 600 0.875rem/1 Archivo, system-ui, sans-serif; text-decoration: underline; }
  /* The screen around this lets touches through to the thumb controls, and its styles do not reach in here. */
  button { pointer-events: auto; }
  button.slot { min-height: 2.75rem; }
  .words { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  small { flex-basis: 100%; color: var(--muted); font-size: 0.85rem; }
  /* One low row, so nothing reaches down to the walking thumb. */
  .touch { flex-wrap: nowrap; gap: 0.3rem; }
  .touch .slot { min-width: 0; font-size: 0.85rem; }
  .touch .down { padding: 0 0.3rem; font-size: 0.8rem; }
  @media (max-height: 30rem) {
    .slot { min-width: 0; padding-inline: 0.5rem; font-size: 0.85rem; }
    .touch .slot { padding-inline: 0.4rem; }
    small { font-size: 0.75rem; }
  }
  kbd { font: inherit; font-weight: 700; color: var(--paper); }
</style>

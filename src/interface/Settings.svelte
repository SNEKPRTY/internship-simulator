<script lang="ts">
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
  const { settings } = $derived(session)
</script>

<div class="sheet" data-menu role="dialog" aria-label="Settings">
  <h2>Settings</h2>
  <label class="range">
    <span>Volume</span><output>{Math.round(settings.volume * 100)}%</output>
    <input type="range" min="0" max="1" step="0.05" bind:value={settings.volume} oninput={() => session.changed()} {@attach takeFocus} />
  </label>
  <label class="range">
    <span>Look speed</span><output>{Math.round(settings.sensitivity * 100)}%</output>
    <input type="range" min="0.3" max="2.5" step="0.1" bind:value={settings.sensitivity} oninput={() => session.changed()} />
  </label>
  <label class="check">
    <span>Captions<small>Shows what the PA, interns and nearby sounds say.</small></span>
    <input type="checkbox" bind:checked={settings.captions} onchange={() => session.changed()} />
  </label>
  <label class="check">
    <span>Less motion<small>Stops camera sway, fades and drifting views.</small></span>
    <input type="checkbox" bind:checked={settings.lessMotion} onchange={() => session.changed()} />
  </label>
  <label class="check">
    <span>Tap to stay quiet or sprint<small>Tap once to start and again to stop. Off means hold.</small></span>
    <input
      type="checkbox" checked={settings.gaitButtons === 'tap'}
      onchange={event => { settings.gaitButtons = event.currentTarget.checked ? 'tap' : 'hold'; session.changed() }}
    />
  </label>
  <button class="button push" onclick={() => (session.panel = undefined)}>Done</button>
</div>

<style>
  label { display: grid; align-items: center; column-gap: 1rem; font-weight: 600; min-height: 2.75rem; }
  .range { grid-template-columns: 1fr auto; }
  .range input { grid-column: 1 / -1; width: 100%; height: 2rem; margin: 0; accent-color: var(--pen); }
  output { font-weight: 400; font-variant-numeric: tabular-nums; }
  .check { grid-template-columns: 1fr auto; border-top: 1px solid var(--paper-shade); padding-top: 1rem; cursor: pointer; }
  .check input { appearance: none; width: 2rem; height: 2rem; margin: 0; border: 2px solid var(--ink); border-radius: 2px; cursor: pointer; }
  /* The box is ticked with a pen, like any form. */
  .check input:checked {
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'%3E%3Cpath d='M5 14c3 2 5 5 6 8C14 14 18 8 25 3' fill='none' stroke='%232744a0' stroke-width='4' stroke-linecap='round'/%3E%3C/svg%3E") center / 100%;
  }
  small { display: block; font-size: 0.875rem; font-weight: 400; color: var(--ink-soft); max-width: 34ch; }
</style>

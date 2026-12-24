<script lang="ts">
  import { nameOf } from './controls.ts'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
  const actions = [
    ['move', 'Move'], ['look', 'Look'], ['quiet', 'Move quietly'], ['sprint', 'Sprint'], ['light', 'Strike'],
    ['heavy', 'Heavy strike'], ['evade', 'Evade'], ['heal', 'Use a heal'], ['action', 'Take or use'], ['map', 'Floor plan'], ['pause', 'Pause'],
  ] as const
</script>

<div class="sheet wide" data-menu role="dialog" aria-label="How to play">
  <h2>How to play</h2>
  <ul>
    <li>Rooms close one after another. When the PA names yours, leave before the clock runs out. Closed rooms fill with gas.</li>
    <li>You win when only two interns are left. That means two others have to fall, to the gas, to each other or to you. A hidden way out also counts, if you find one first.</li>
    <li>Strike to knock somebody out, then stand over them to finish it. They can do the same to you.</li>
    <li>Others can hear you. Quiet steps carry two metres. Sprinting carries fourteen.</li>
  </ul>
  <dl>
    {#each actions as [action, label] (action)}
      <div><dt>{label}</dt><dd>{nameOf(action, session.device)}</dd></div>
    {/each}
  </dl>
  <button class="button push" {@attach takeFocus} onclick={() => (session.panel = undefined)}>Done</button>
</div>

<style>
  ul { display: grid; gap: 0.6rem; max-width: 60ch; }
  dl { columns: 17rem; column-gap: 2.5rem; }
  dl div { break-inside: avoid; display: flex; justify-content: space-between; gap: 1rem; padding: 0.3rem 0; border-bottom: 1px solid var(--paper-shade); }
  dd { font-weight: 650; text-align: end; }
</style>

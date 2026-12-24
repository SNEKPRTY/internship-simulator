<script lang="ts">
  import { nameOf } from './controls.ts'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
  const actions = [
    ['move', 'Move'], ['look', 'Look'], ['quiet', 'Move quietly'], ['sprint', 'Sprint'], ['light', 'Strike'],
    ['heavy', 'Heavy strike'], ['aim', 'Aim a pistol'], ['reload', 'Reload'], ['evade', 'Evade'], ['heal', 'Use a heal'], ['action', 'Take, search, use, surrender or offer a deal'], ['next', 'Change item in hand'], ['drop', 'Put item down'], ['place', 'Slide a radio ahead'], ['map', 'Floor plan'], ['pause', 'Pause'],
  ] as const
</script>

<div class="sheet wide" data-menu role="dialog" aria-label="How to play">
  <h2>How to play</h2>
  <ul>
    <li>Rooms close one after another. When the PA names yours, leave before the clock runs out. Closed rooms fill with gas.</li>
    <li>You win when only two interns are left. The rest have to fall first, to the gas, to each other or to you. A hidden way out also counts, if you find one first. Each person who leaves that way takes one of the two offers, so then only one intern inside can win.</li>
    <li>The last open room only has clean air inside a circle, which shrinks. The floor plan shows it.</li>
    <li>Strike to knock somebody out, then stand over them to finish it. They can do the same to you. A heavy strike hurts more, but it is slow and tiring.</li>
    <li>Sprinting, heavy attacks and evading use stamina. It comes back when you stop. Without it you cannot evade or strike hard.</li>
    <li>When you are badly hurt, you can surrender to whoever just hit you. It may cost you the item in your hand, and they may refuse. Others can surrender to you.</li>
    <li>Once the first warning sounds, stand close to somebody who has seen you to ask for a truce until the next room shuts. If they refuse, they may still take the item in your hand for it. Hit them and the truce is over.</li>
    <li>Others can hear you. Quiet steps carry two metres. Sprinting carries fourteen.</li>
    <li>You carry two items. Search shelves for more. A radio slid ahead draws others to its sound.</li>
    <li>A stapler is quick and an umbrella is long. A pistol is heard across the whole floor.</li>
    <li>Stop beside a door, a shelf or the copier to tell how lately somebody used it.</li>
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

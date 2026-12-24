<script lang="ts">
  import type { OfferWords } from '../story/words.ts'
  import { nameOf, type Device } from './controls.ts'
  import type { OfferChoice } from '../simulation/types.ts'

  let { words, device, onchoose }: { words: OfferWords; device: Device; onchoose: (choice: OfferChoice) => void } = $props()
</script>

<!-- The shift keeps running, so this never takes the focus or the walking keys. -->
<div class="offer" role="dialog" tabindex="-1" aria-labelledby="offer-title">
  <h2 id="offer-title">{words.title}</h2>
  <p>{words.detail}</p>
  <ul>
    {#each words.choices as { id, label, effect, isOver } (id)}
      <li>
        <button disabled={isOver} onclick={() => onchoose(id)}>
          {#if nameOf(id, device)}<kbd>{nameOf(id, device)}</kbd>{/if}
          <span><b>{label}</b><small>{effect}</small></span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .offer {
    width: 100%; padding: 1rem 1.1rem; display: grid; gap: 0.5rem; text-align: start; pointer-events: auto;
    background: var(--paper); color: var(--ink); box-shadow: 0 0.6rem 2.5rem rgb(0 0 0 / 0.6);
  }
  h2 { font-size: 1.25rem; font-weight: 780; font-stretch: 118%; line-height: 1.1; letter-spacing: -0.01em; }
  ul { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  button {
    display: flex; gap: 0.7rem; width: 100%; height: 100%; min-height: 2.75rem; padding: 0.5rem 0.7rem; text-align: start; cursor: pointer;
    border: 2px solid var(--pen); border-radius: 2px; background: transparent; color: var(--pen); font: inherit; line-height: 1.25;
    touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  }
  button:disabled { border-style: dashed; border-color: var(--ink-soft); color: var(--ink-soft); cursor: default; }
  button:enabled:hover, button:enabled:active { background: var(--pen); color: #fff; }
  b { display: block; font-weight: 700; }
  small { font-size: 0.9rem; color: var(--ink-soft); }
  button:enabled:hover small, button:enabled:active small { color: inherit; }
  kbd { font: inherit; font-weight: 750; }
  @media (max-width: 40rem) and (orientation: portrait) { ul { grid-template-columns: 1fr; } }
  @media (max-height: 30rem) {
    .offer { padding: 0.6rem 0.7rem; gap: 0.3rem; font-size: 0.9rem; line-height: 1.3; }
    h2 { font-size: 1.05rem; }
    button { padding: 0.3rem 0.5rem; }
    small { font-size: 0.8rem; }
  }
</style>

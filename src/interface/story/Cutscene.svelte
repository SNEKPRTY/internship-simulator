<script lang="ts">
  import type { Snippet } from 'svelte'
  import { takeFocus } from '../menus.ts'

  type Props = {
    speaker?: string
    line?: string
    /** Said in Nia's head, not out loud. */
    isThought?: boolean
    /** Where and when, shown while the scene opens. */
    place?: string
    /** What the player has to do now. */
    task?: string
    /** Go on before the line is over. Leave it out while the player has something to do. */
    onnext?: () => void
    onskip: () => void
    /** Buttons over things in the picture, or a sheet of paper on top of it. */
    children?: Snippet
  }
  const { speaker, line, isThought, place, task, onnext, onskip, children }: Props = $props()
</script>

<!-- The picture behind this is the 3D view. -->
<section class="film on-dark" data-menu aria-label="Cutscene">
  <i class="fade" aria-hidden="true"></i><i class="bar top" aria-hidden="true"></i><i class="bar" aria-hidden="true"></i>
  {@render children?.()}
  {#if place}<p class="place" class:raised={line}>{place}</p>{/if}
  <div class="live" class:asks={task} aria-live="polite">
    {#if task}<p class="task">{task}</p>{/if}
  </div>
  <div class="words" aria-live="polite">
    {#if line}{#key line}
      <p class:thought={isThought}>{#if speaker}<b>{speaker}</b>{/if}{line}</p>
    {/key}{/if}
  </div>
  <div class="ways">
    {#if onnext}<button {@attach takeFocus} onclick={onnext}>Next</button>{/if}
    <button onclick={onskip}>Skip scene</button>
  </div>
</section>

<style>
  .film { --bar: clamp(2.9rem, 9.5vh, 6rem); position: fixed; inset: 0; overflow: hidden; touch-action: none; }
  .fade { position: absolute; inset: 0; background: #000; pointer-events: none; animation: fade 0.8s ease-out both; }
  @keyframes fade { 0%, 25% { opacity: 1; } 100% { opacity: 0; } }
  .bar { position: absolute; inset: auto 0 0; height: var(--bar); background: #000; animation: close 0.7s ease-out both; }
  .bar.top { inset: 0 0 auto; }
  @keyframes close { from { height: 0; } }
  .place { position: absolute; left: var(--edge-left); bottom: calc(var(--bar) + 1rem); padding: 0.2rem 0.6rem 0.3rem; background: rgb(4 7 6 / 0.7); font-size: 1.35rem; font-weight: 650; animation: place 0.7s 0.5s both; }
  .place.raised { bottom: auto; top: calc(var(--bar) + 1rem); }
  @keyframes place { from { opacity: 0; } }
  :global(.less-motion) .place { animation: none !important; }
  @media (prefers-reduced-motion: reduce) { .place { animation: none !important; } }
  .live, .ways { position: absolute; top: 0; min-height: var(--bar); display: flex; align-items: center; }
  .live { left: var(--edge-left); right: calc(var(--edge-right) + 13rem); }
  .task { font-weight: 600; line-height: 1.2; text-wrap: balance; }
  .ways { right: var(--edge-right); gap: 0.25rem; }
  .ways button {
    min-width: 2.75rem; min-height: 2.75rem; padding: 0 0.8rem; border: 0; background: none; color: var(--paper); cursor: pointer;
    font: 600 1rem Archivo, system-ui, sans-serif; touch-action: none; -webkit-tap-highlight-color: transparent;
  }
  .ways button:hover { text-decoration: underline; text-underline-offset: 0.3em; }
  .ways button:focus-visible { outline-offset: -4px; }
  .words {
    position: absolute; inset: auto var(--edge-right) calc(var(--bar) * 0.45) var(--edge-left); display: grid; justify-items: center;
    pointer-events: none; text-align: center;
  }
  .words p {
    max-width: 36rem; padding: 0.35rem 0.8rem 0.45rem; background: rgb(4 7 6 / 0.82); font-size: clamp(1.1rem, 1.9vw, 1.5rem); font-weight: 520;
    line-height: 1.3; text-wrap: balance;
  }
  .words b { display: block; color: var(--muted); font-size: 0.8em; font-weight: 650; }
  .thought { font-style: italic; }
  @media (max-width: 40rem) {
    .film { --bar: clamp(4rem, 11vh, 6rem); }
    .live.asks { top: var(--bar); right: var(--edge-right); min-height: 0; padding: 0.6rem 0; }
  }
  @media (max-height: 30rem) { .words p { font-size: 1.05rem; } .words { bottom: 0.3rem; } }
</style>

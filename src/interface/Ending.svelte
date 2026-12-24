<script lang="ts">
  import HrRoom from './HrRoom.svelte'
  import Mark from './Mark.svelte'
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'
  import { internNames } from './words.ts'

  let { session }: { session: Session } = $props()
  let step = $state<'welcome' | 'offer' | 'signed' | 'asking' | 'answer'>('welcome')
  const beside = $derived(session.result?.won ? session.result.beside : undefined)
  const firstName = $derived(beside && internNames[beside].split(' ')[0])
</script>

<HrRoom envelopes={beside ? 2 : 1} />
{#if step === 'welcome'}
  <section class="talk on-dark" data-menu aria-label="Human Resources">
    <p>
      {#if firstName}{firstName} sits down in the chair next to yours. Neither of you says anything.
      {:else}The chair next to yours is empty.{/if}
    </p>
    <p class="line"><b>HR</b> There you are, Nia! I hope you enjoyed the trip. I just need one signature.</p>
    <button class="button" {@attach takeFocus} onclick={() => (step = 'offer')}>Open the envelope</button>
  </section>
{:else if step === 'offer' || step === 'signed'}
  <section class="sheet letter" data-menu aria-label="Return offer">
    <Mark />
    <h2>Your return offer</h2>
    <p>Dear Nia,</p>
    <p>We are delighted to invite you back. Everyone loved having you, and we hope the trip was a highlight of your summer.</p>
    <p>Please sign below.</p>
    <div class="signature push">
      {#if step === 'signed'}
        <svg viewBox="0 0 280 70" role="img" aria-label="Signed, Nia Brooks">
          <path pathLength="1" d="M10 54C14 36 20 18 24 12C26 28 34 46 40 52C43 36 48 20 54 8M62 34C60 44 60 52 66 50C71 48 73 40 75 33M65 24l1 1M94 34C84 30 77 42 81 49C86 54 94 42 96 34C94 44 95 52 102 49C108 46 112 40 116 34M134 10C130 26 126 42 125 54M129 14C144 4 156 14 140 27C158 26 156 50 126 52M164 34C163 42 162 48 161 53C164 42 170 33 178 34M190 34C180 34 178 50 188 51C198 50 199 35 190 34C196 38 202 36 206 34M212 34C202 34 200 50 210 51C220 50 221 35 212 34C217 37 222 34 226 28C231 18 231 6 227 12C223 24 222 40 221 52C225 42 232 34 236 36C238 42 228 43 229 43C234 46 236 52 242 50C249 46 254 38 256 33C256 39 264 43 261 49C257 53 250 52 248 49M261 50C267 50 271 47 275 43" />
        </svg>
      {/if}
      <span>Nia Brooks</span>
    </div>
    {#if step === 'offer'}
      <button class="button" {@attach takeFocus} onclick={() => (step = 'signed')}>Sign the offer</button>
    {:else}
      <button class="button" {@attach takeFocus} onclick={() => (step = 'asking')}>Take your copy and leave</button>
    {/if}
  </section>
{:else}
  <section class="call on-dark" data-menu aria-label="A phone call">
    <p class="line"><b>Nia</b> Mama? Can you come and sit with me for a while?</p>
    {#if step === 'asking'}
      <button class="button" {@attach takeFocus} onclick={() => (step = 'answer')}>Wait for her answer</button>
    {:else}
      <p class="line"><b>Her mother</b> I’m getting my keys. Stay right there.</p>
      <button class="button" {@attach takeFocus} onclick={() => session.finishEnding()}>End the shift</button>
    {/if}
  </section>
{/if}
<button class="button quiet skip on-dark" tabindex="-1" onclick={() => session.finishEnding()}>Skip</button>

<style>
  .talk {
    position: fixed; inset: auto 0 0; display: grid; gap: 0.75rem; justify-items: center; text-align: center;
    padding: 5rem var(--edge-right) max(1.75rem, var(--edge-bottom)) var(--edge-left);
    background: linear-gradient(transparent, rgb(10 14 12 / 0.92) 38%);
  }
  .talk p, .call p { max-width: 42rem; text-wrap: balance; }
  .line { font-size: clamp(1.2rem, 3vw, 1.6rem); font-weight: 550; line-height: 1.3; }
  .line b { display: block; font-size: 1rem; color: var(--muted); }
  @media (max-height: 30rem) {
    /* Short screens put the words beside the desk instead of over it. */
    .talk { inset: 0 50% 0 0; align-content: center; justify-items: start; text-align: start; padding-block: 1rem; background: linear-gradient(to right, rgb(10 14 12 / 0.94) 70%, transparent); }
  }
  .letter { inset: 0; margin: auto; width: min(100%, 34rem); height: fit-content; max-height: 100%; }
  .signature { position: relative; padding-top: 4rem; }
  .signature span { display: block; border-top: 2px solid var(--ink); padding-top: 0.3rem; color: var(--ink-soft); }
  .signature svg { position: absolute; left: 0.5rem; bottom: 1.3rem; width: 16rem; }
  .signature path {
    fill: none; stroke: var(--pen); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round;
    stroke-dasharray: 1; animation: sign 1.8s ease-in-out both;
  }
  @keyframes sign { from { stroke-dashoffset: 1; } }
  .call {
    position: fixed; inset: 0; display: grid; gap: 1.5rem; align-content: center; justify-items: center; text-align: center;
    padding: 1.5rem; background: #0c110f;
  }
  .button.skip { position: fixed; z-index: 1; top: var(--edge-top); right: var(--edge-right); background: var(--glass); color: var(--paper); }
</style>

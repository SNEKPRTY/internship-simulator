<script lang="ts">
  import { onMount } from 'svelte'
  import { nameOf, offerChoices } from './controls.ts'
  import { clock } from './hud.ts'
  import { takeFocus } from './menus.ts'
  import { Session } from './session.svelte.ts'
  import MissingFile from './story/MissingFile.svelte'

  // Plain stand-in screens. The interface piece replaces them with the designed ones.
  let canvas: HTMLCanvasElement
  let session = $state.raw<Session>()
  const choiceNames = {
    'back-accusation': 'Back the accusation', 'limited-account': 'Say only what you saw',
    'ask-witness': 'Ask who saw it', 'walk-away': 'Walk away',
  }
  onMount(() => {
    const opened = new Session(canvas)
    session = opened
    return opened.open(new URLSearchParams(location.search))
  })
  const focus = (item: HTMLElement) => takeFocus(item)
</script>

<canvas bind:this={canvas} tabindex="-1" aria-label="The office"></canvas>

{#if session}
  {@const { phase, hud, device } = session}
  {#if phase === 'title'}
    <main class="menu" data-menu>
      <h1>Internship Simulator</h1>
      <p>Four interns. Two return offers. Follow the PA before the rooms fill with gas.</p>
      {#if session.view === 'failed'}
        <p role="alert">This browser could not open the 3D view. Try one with WebGL 2.</p>
      {:else}
        <button {@attach focus} disabled={session.view !== 'ready'} onclick={() => session?.start('normal')}>Start your shift</button>
      {/if}
      <p>Move: {nameOf('move', device)}. Look: {nameOf('look', device)}. Sprint: {nameOf('sprint', device)}. Quiet: {nameOf('quiet', device)}.</p>
    </main>
  {:else if phase === 'opening'}
    <div class="menu" data-menu>
      <p>“Good morning, interns! Two of you will receive return offers today. Have a productive shift!”</p>
      <button {@attach focus} onclick={() => session?.play()}>Get up</button>
    </div>
  {:else if phase === 'paused'}
    <div class="menu" data-menu>
      <h2>Paused</h2>
      <button {@attach focus} onclick={() => session?.resume()}>Resume</button>
      <button onclick={() => session?.leave()}>Leave the shift</button>
    </div>
  {:else if phase === 'memory'}
    <MissingFile device={session.device} lessMotion={session.settings.lessMotion} onfinish={() => session?.finishMemory()} />
  {:else if phase === 'ending'}
    <div class="menu" data-menu>
      <h2>Human Resources</h2>
      <p>“Congratulations, Nia. Please sign here.”</p>
      <button {@attach focus} onclick={() => session?.finishEnding()}>Sign the offer</button>
    </div>
  {:else if phase === 'result' && session.result}
    <div class="menu" data-menu>
      <h2>{session.result.won ? 'Return offer received' : 'Your internship has ended'}</h2>
      <p>{session.result.won ? `You were ${session.result.way}.` : `Cause: ${session.result.cause}.`} {session.result.minutes}</p>
      <button {@attach focus} onclick={() => session?.restart()}>Start again</button>
      <button onclick={() => session?.leave()}>Main menu</button>
    </div>
  {/if}

  {#if hud && phase === 'playing'}
    <section class="hud" aria-label="Status">
      <p>Health {Math.ceil(hud.health)}{hud.severe ? ', severely injured' : ''}. Stamina {Math.ceil(hud.stamina)}. Heals {hud.heals}.</p>
      <p>{hud.internsLeft} interns, {hud.placesLeft} places.</p>
      {#if hud.inGas}<p role="alert">You are breathing gas. Get out.</p>{/if}
    </section>
    {#if hud.closing}
      <section class="warning" role="status" aria-label="Lockout warning">
        <strong>{hud.closing.rooms} closing in {clock(hud.closing.seconds)}</strong>
        {#if hud.closing.inside && hud.closing.next}<span>Go to {hud.closing.next}</span>{/if}
      </section>
    {/if}
    {#if hud.prompt}<p class="prompt">{nameOf('action', device)}: {hud.prompt.text}</p>{/if}
    {#if hud.offerChoices}
      <section class="offer" aria-label="Offer">
        {#each offerChoices.filter(choice => hud.offerChoices?.includes(choice)) as choice (choice)}
          <button onclick={() => session?.choose(choice)}>{nameOf(choice, device)} {choiceNames[choice]}</button>
        {/each}
      </section>
    {/if}
  {/if}
  {#if phase === 'playing' && session.settings.captions}
    <section class="captions" aria-live="polite" aria-label="Captions">
      {#each session.captions as caption (caption.id)}
        <p>{caption.speaker ? `${caption.speaker}: ` : ''}{caption.text}</p>
      {/each}
    </section>
  {/if}
{/if}

<style>
  .menu, .hud, .warning, .prompt, .offer, .captions { position: fixed; }
  .menu { inset: auto 0 12% 6%; max-width: 32rem; display: grid; gap: 0.75rem; justify-items: start; }
  .menu p, .menu h1, .menu h2, .hud p, .captions p { margin: 0; }
  button { font: inherit; min-height: 44px; padding: 0.5rem 1.1rem; background: #edf0ea; color: #101614; border: 0; cursor: pointer; }
  button:focus-visible { outline: 3px solid #e8a33d; outline-offset: 3px; }
  button:disabled { opacity: 0.5; }
  .hud { left: 1rem; top: 1rem; }
  .warning { top: 1rem; left: 50%; translate: -50%; display: grid; text-align: center; padding: 0.5rem 1rem; background: #7a2f27; }
  .prompt { bottom: 30%; left: 50%; translate: -50%; }
  .offer { right: 1rem; bottom: 1rem; display: grid; gap: 0.5rem; }
  .captions { bottom: 1rem; left: 50%; translate: -50%; width: min(90vw, 36rem); text-align: center; text-shadow: 0 1px 3px #000; }
</style>

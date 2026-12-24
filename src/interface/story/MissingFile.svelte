<script lang="ts">
  import { tick } from 'svelte'
  import {
    acceptWork, askForHelp, canAnswer, canWorkAlone, causes, goToCause, handoffLog, hasMotherWritten, nameCause,
    newMemory, pagesDone, pagesInFile, pagesOnDesk, placePage, readEntry, timeOf, workAlone, type Memory,
  } from '../../story/memory.ts'
  import { nameOf, type Device } from '../controls.ts'

  type Props = { device: Device; lessMotion: boolean; onfinish(): void }
  const { device, lessMotion, onfinish }: Props = $props()

  let memory = $state.raw(newMemory)
  let desk: HTMLElement
  const tasks = {
    log: 'Read every line of the handoff log.',
    cause: 'Fill in the cause. Write only what the log shows.',
    accept: 'The cause stays unknown, so the work stays with you.',
    rebuild: 'Put the pages back in date order.',
    done: 'You asked. Nobody had to be blamed for it.',
  }
  const task = $derived(memory.step === 'ask' ? `It is ${timeOf(memory)}. Pages left: ${pagesInFile - pagesDone(memory)}.` : tasks[memory.step])
  const confirmKey = $derived(device === 'gamepad' ? nameOf('action', 'gamepad') : 'Enter')

  /** Keep the focus on the desk when the pressed button goes away, so keys and gamepads never get lost. */
  async function keepFocus() {
    await tick()
    const current = document.activeElement
    if (current instanceof HTMLElement && desk?.contains(current) && !current.matches(':disabled')) return
    const first = desk?.querySelector<HTMLElement>('button:not(:disabled)')
    first?.focus({ preventScroll: true })
    first?.scrollIntoView({ block: 'nearest' })
  }
  function change(next: Memory) {
    memory = next
    void keepFocus()
  }
  $effect(() => void keepFocus())
</script>

<section class="memory" class:still={lessMotion} data-menu aria-labelledby="memory-title">
  <header>
    <div>
      <h2 id="memory-title">The Missing File</h2>
      <p>Three weeks ago, {timeOf(memory)}</p>
    </div>
  </header>

  <p class="task" aria-live="polite">{task}</p>

  <div class="desk" bind:this={desk}>
    {#if memory.step === 'log'}
      <div class="sheet">
        <h3>Handoff log: Harlan file</h3>
        <ol class="log">
          {#each handoffLog as entry (entry.id)}
            <li>
              <button class="row" aria-label={`${entry.time}, ${entry.who}. ${entry.note}${memory.read.includes(entry.id) ? ' Read.' : ''}`}
                onclick={() => change(readEntry(memory, entry.id))}>
                <span class="time">{entry.time}</span>
                <span class="who">{entry.who}</span>
                <span class="note">{entry.note}</span>
                <span class="tick" aria-hidden="true">{memory.read.includes(entry.id) ? '✓' : ''}</span>
              </button>
            </li>
          {/each}
        </ol>
        <button class="act" disabled={!canAnswer(memory)} onclick={() => change(goToCause(memory))}>Answer the manager</button>
      </div>
    {:else if memory.step === 'cause' || memory.step === 'accept'}
      <div class="sheet">
        <h3>Incident report: Harlan file</h3>
        <p class="field">Cause</p>
        {#if memory.step === 'cause'}
          <div class="options">
            {#each causes as cause (cause.id)}
              <button class="option" onclick={() => change(nameCause(memory, cause.id))}>{cause.label}</button>
            {/each}
          </div>
        {:else}
          <p class="written">Unknown</p>
          <button class="act" onclick={() => change(acceptWork(memory))}>Start on the pages</button>
        {/if}
      </div>
    {:else if memory.step === 'rebuild'}
      <div class="pages">
        {#each pagesOnDesk as page (page.id)}
          {#if memory.placed.includes(page.id)}
            <div class="page gone" aria-hidden="true"></div>
          {:else}
            <button class="page" onclick={() => change(placePage(memory, page.id))}>
              <span class="date">{page.date}</span>
              <span class="name">{page.title}</span>
              <span class="lines" aria-hidden="true"></span>
            </button>
          {/if}
        {/each}
      </div>
    {:else if memory.step === 'ask'}
      <div class="sheet">
        <h3>Message to Priya</h3>
        <p>“I'm rebuilding the Harlan file. Can you take half of what's left?”</p>
        <button class="act" onclick={() => change(askForHelp(memory))}>Send it</button>
        {#if canWorkAlone(memory)}
          <button class="option" onclick={() => change(workAlone(memory))}>Do one more page alone</button>
        {/if}
      </div>
    {:else}
      <div class="sheet">
        <h3>Priya</h3>
        <p role="status">“{memory.reply}”</p>
        <button class="act" onclick={onfinish}>Back to the office</button>
      </div>
    {/if}
  </div>

  <div class="voices">
    {#if memory.step === 'log' || memory.step === 'cause'}
      <p class="message"><strong>Manager</strong> I want to close this tonight. Give me a name.</p>
    {/if}
    <div aria-live="polite">
      {#if memory.step === 'accept'}<p class="message"><strong>Manager</strong> {memory.reply}</p>{/if}
      {#if memory.reply && memory.step !== 'accept' && memory.step !== 'done'}
        {#key memory.reply}<p class="thought">{memory.reply}</p>{/key}
      {/if}
      {#if hasMotherWritten(memory) && memory.step !== 'done'}
        <p class="message phone"><strong>Mom</strong> Can I give away my shift next Saturday, baby? Or do we need it?</p>
      {/if}
    </div>
    {#if memory.placed.length}
      <p class="progress">
        <span class="file" aria-hidden="true">
          {#each { length: pagesInFile } as _, index (index)}<i class:filled={index < pagesDone(memory)}></i>{/each}
        </span>
        {pagesDone(memory)} of {pagesInFile} pages back in the file
      </p>
    {/if}
  </div>

  <footer>
    {#if device !== 'touch'}<p>{confirmKey} to choose. {device === 'gamepad' ? 'Left stick' : 'Arrow keys'} to move.</p>{/if}
    <button class="skip" onclick={onfinish}>Skip this memory</button>
  </footer>
</section>

<style>
  .memory {
    --sheet: var(--paper, #e6e8e0); --text: var(--ink, #17211d); --blue: var(--pen, #2744a0);
    position: fixed; inset: 0; overflow: auto; font-size: clamp(1rem, 1.45vw, 1.6rem); padding: clamp(1em, 3vw, 2.5em);
    display: grid; grid-template: auto auto 1fr auto / minmax(0, 1.7fr) minmax(15em, 1fr);
    grid-template-areas: 'title title' 'task task' 'desk voices' 'foot foot'; gap: 1em clamp(1em, 3vw, 3em);
    color: #edf0ea; background: radial-gradient(75vw 70vh at 32% 45%, #3d4640, var(--concrete, #262d29) 45%, #0f1412);
  }
  :is(h2, h3, p, ol) { margin: 0; }
  header { grid-area: title; }
  h2 { font-size: clamp(1.5em, 4vw, 2.5em); line-height: 1.1; }
  h3 { font-size: 1.15em; }
  .task { grid-area: task; font-size: 1.15em; font-weight: 600; }
  .desk { grid-area: desk; align-self: start; padding-top: 0.5em; }
  .voices { grid-area: voices; display: grid; gap: 1em; align-content: start; }
  footer { grid-area: foot; display: flex; flex-wrap: wrap; gap: 0.5em 1.5em; align-items: center; justify-content: space-between; }

  .sheet { display: grid; gap: 1em; padding: clamp(1em, 2.5vw, 2em); background: var(--sheet); color: var(--text); box-shadow: 0 1em 2.5em #0008; }
  .log { list-style: none; padding: 0; border-top: 2px solid; }
  .log li { border-bottom: 1px solid #17211d40; }
  button { font: inherit; min-height: 44px; border: 0; border-radius: 0; cursor: pointer; }
  button:focus-visible { outline: 3px solid var(--blue); outline-offset: 2px; }
  .row {
    display: grid; grid-template-columns: 5em 5.5em 1fr 1.5em; gap: 0.5em; width: 100%; padding: 0.6em 0.25em;
    align-items: baseline; text-align: left; background: none; color: inherit;
  }
  .row:hover, .option:hover { background: #2744a01c; }
  .row:focus-visible { outline-offset: -3px; }
  .time { font-variant-numeric: tabular-nums; }
  .who { font-weight: 700; }
  .tick, .written { color: var(--blue); font-weight: 700; }
  .written { font-size: 1.5em; border-bottom: 2px solid; }
  .field { font-weight: 700; }
  .options { display: grid; gap: 0.5em; }
  .option { padding: 0.6em 1em; text-align: left; background: none; color: inherit; box-shadow: inset 0 0 0 2px #17211d80; }
  .act { justify-self: start; padding: 0.6em 1.25em; background: var(--blue); color: #fff; font-weight: 600; }
  .act:focus-visible { outline-color: var(--text); }
  .act:disabled { background: #17211d26; color: #17211db3; cursor: default; }

  .pages { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 1.25em; max-width: 46em; padding: 0.5em; }
  .page {
    display: grid; align-content: start; gap: 0.35em; aspect-ratio: 3 / 4; padding: 1em; text-align: left;
    background: var(--sheet); color: var(--text); box-shadow: 0 0.6em 1.5em #0007;
  }
  .page:nth-child(odd) { rotate: -2deg; }
  .page:nth-child(even) { rotate: 1.5deg; }
  .page:focus-visible { outline: 4px solid #fff; outline-offset: 3px; }
  .page.gone { background: none; box-shadow: inset 0 0 0 1px #edf0ea40; }
  .date { font-weight: 700; font-size: 1.1em; }
  .lines { height: 100%; min-height: 3em; background: repeating-linear-gradient(#17211d33 0 2px, #0000 2px 0.8em); }

  .message { padding: 0.8em 1em; background: #0d1210; }
  .message strong { display: block; }
  .phone { margin-top: 1em; border-radius: 0.9em; background: #dfe7f5; color: #17211d; }
  .thought { font-size: 1.1em; font-style: italic; }
  .progress { display: grid; gap: 0.4em; }
  .file { display: flex; gap: 0.25em; }
  .file i { width: 1.1em; height: 1.5em; box-shadow: inset 0 0 0 1px #edf0ea80; }
  .file i.filled { background: var(--sheet); }
  .skip { padding: 0.5em 1em; background: none; color: inherit; box-shadow: inset 0 0 0 1px #edf0ea99; margin-left: auto; }
  .skip:focus-visible { outline-color: #fff; }

  .memory:not(.still) :is(.thought, .message) { animation: arrive 0.25s ease-out; }
  @keyframes arrive { from { opacity: 0; translate: 0 0.4em; } }

  @media (max-width: 46rem) and (not ((max-height: 30rem) and (orientation: landscape))) {
    .memory { grid-template: auto auto auto auto 1fr / minmax(0, 1fr); grid-template-areas: 'title' 'task' 'voices' 'desk' 'foot'; }
    .voices { gap: 0.6em; }
    /* The desk must not jump under a thumb when a thought appears. */
    .voices > [aria-live] { min-height: 3.3em; }
    .row { grid-template-columns: 4.5em 1fr 1.5em; }
    .note { grid-column: 1 / 3; grid-row: 2; }
    .pages { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75em; }
    .page { aspect-ratio: 5 / 4; }
    footer { align-self: end; }
  }

  /* A phone on its side: one line for the title, and four pages in a row. */
  @media (max-height: 30rem) and (orientation: landscape) {
    .memory { font-size: 0.9rem; gap: 0.6em 1.5em; padding: 0.8em 1.2em; grid-template-columns: minmax(0, 2fr) minmax(12em, 1fr); }
    header > div { display: flex; gap: 1em; align-items: baseline; }
    h2 { font-size: 1.4em; }
    .sheet { gap: 0.5em; padding: 0.8em 1em; }
    .row { padding-block: 0.2em; }
    .pages { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.8em; }
    .page { aspect-ratio: auto; min-height: 11em; padding: 0.7em; overflow: hidden; }
    .options { grid-template-columns: repeat(3, 1fr); }
    .phone { margin-top: 0.5em; }
    footer { grid-area: title; justify-self: end; }
    footer p { display: none; }
  }
</style>

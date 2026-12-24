<script lang="ts">
  import { nameOf } from './controls.ts'
  import { floorOf, floorsWith } from './floor-plan.ts'
  import FloorMap from './FloorMap.svelte'
  import { nameOfIntern } from '../story/words.ts'
  import { bearing, clock, isInFight, sideOf } from './hud.ts'
  import { isShown, mostUseful } from './moments.ts'
  import OfferPanel from './OfferPanel.svelte'
  import type { Session } from './session.svelte.ts'
  import Slots from './Slots.svelte'
  import TouchControls from './TouchControls.svelte'
  import Warning from './Warning.svelte'

  let { session }: { session: Session } = $props()
  const { hud, device, yaw } = $derived(session)
  const verb = $derived(session.settings.gaitButtons === 'tap' ? 'Tap' : 'Hold')
  const missWords = { missed: 'You missed', 'out of reach': 'Out of reach', 'hands up': 'They have surrendered' }
  const isFighting = $derived(hud !== undefined && isInFight(hud))
  const floors = $derived(hud && session.isMapLarge ? floorsWith(hud.rooms) : [])
  const hint = $derived.by(() => {
    if (!hud || isFighting || hud.demand || hud.prompt || hud.offer || hud.knockedOutFor) return undefined
    if (!session.learned.moved && session.playedFor < 25) return device === 'touch' ? 'Drag on the left to walk. Drag on the right to look.'
      : `${nameOf('move', device)} to walk. ${nameOf('look', device)} to look.`
    if (hud.health < 100 && hud.heals && !hud.isTrapped && hud.healProgress === undefined) return device === 'touch' ? 'Hold the Heal button to use your heal.' : `Hold ${nameOf('heal', device)} to use your heal.`
    if (hud.pistol && !session.learned.aimed) return device === 'touch' ? 'Tap Aim to raise the pistol. Strike fires it.' : `${nameOf('aim', device)} to aim. ${nameOf('light', device)} fires.`
    if (hud.hasRadio && !session.learned.radio) return device === 'touch' ? 'Tap Slide to send your radio ahead. Its sound draws others.' : `${nameOf('place', device)} slides your radio ahead. Its sound draws others.`
    if (!session.learned.quiet && session.playedFor < 30) return `${verb} ${nameOf('quiet', device)} to move quietly.`
    return undefined
  })
  /** On a phone the lesson takes the room of sounds and voices. */
  const isTouchLesson = $derived(session.teachesFighting && device === 'touch')
  /** What the player has to know shows even when captions of sounds and voices are off. */
  const captions = $derived(mostUseful(
    session.captions.filter(caption => isShown(caption, session.settings.captions && !isTouchLesson)), isTouchLesson || isFighting || hud?.demand || hud?.prompt || hud?.offer || hint ? 1 : 2))
  const watchWords = { attacks: 'is fighting you', watches: 'sees you', helps: 'is with you' }
  const promptText = $derived(hud?.prompt?.action === 'exit' && verb === 'Tap' ? hud.prompt.text.replace(/^Hold/, 'Tap once') : hud?.prompt?.text)
  function giveIn() {
    // The rules change the hand before they put anything down.
    if (!hud?.demand?.item || hud.demand.isGiven) return
    if (!hud.demand.isInHand) session.controls.press('next', 'demand')
    session.controls.press('drop', 'demand')
  }
  const hitTurn = $derived(hud?.hitBy && bearing(hud.player.position, hud.hitBy.from, yaw))
  const cueTurn = $derived(session.cue && hud && bearing(hud.player.position, session.cue.from, yaw))
</script>

{#if hud}
  {#if hud.inGas}<div class="gas" aria-hidden="true"></div>{/if}
  {#if hud.hitBy}{#key hud.hitBy.at}<div class="flash" aria-hidden="true"></div>{/key}{/if}
  {#if hud.severe}<div class="hurt" aria-hidden="true"></div>{/if}
  {#if device === 'touch'}<TouchControls {session} />{/if}

  <div class="play on-dark" class:touch={device === 'touch'} class:offered={hud.offer}>
    <section class="status" aria-label="Status">
      <div class="bar health" class:severe={hud.severe}>
        <span>Health <b>{Math.ceil(hud.health)}</b></span>
        <i><i style:width="{hud.health}%"></i></i>
        {#if hud.severe}<em>Severely injured<span class="more">. You are slower and louder.</span></em>{/if}
      </div>
      <div class="bar stamina" class:empty={hud.stamina < 20}>
        <span>Stamina <b>{Math.ceil(hud.stamina)}</b></span>
        <i><i style:width="{hud.stamina}%"></i></i>
      </div>
      <p class="counts">
        <span><b>{hud.internsLeft}</b> {hud.internsLeft === 1 ? 'intern' : 'interns'} left</span>
        <span><b>{hud.placesLeft}</b> {hud.placesLeft === 1 ? 'offer' : 'offers'} open</span>
      </p>
      <Slots {session} slots={hud.slots} />
      {#if hud.pistol}
        <p class="rounds" class:empty={!hud.pistol.loaded}>
          <span><b>{hud.pistol.loaded}</b> loaded</span> <span><b>{hud.pistol.reserve}</b> spare</span>
          {#if !hud.pistol.loaded && hud.pistol.reserve && device !== 'touch' && hud.pistol.reloading === undefined}<small><kbd>{nameOf('reload', device)}</kbd>reload</small>{/if}
        </p>
      {/if}
    </section>

    <div class="alerts">
      <Warning {hud} {yaw} />
      {#if hud.inGas}<p class="breathing" role="alert">{hud.isTrapped ? 'The doors are shut and the gas is in. There is no way out.' : 'You are breathing gas. Get out.'}</p>{/if}
      {#if hud.hasEvaded}<p class="word" role="status">You evaded the blow</p>
      {:else if hud.hitBy && hitTurn !== undefined}<p class="word danger" role="status">{nameOfIntern[hud.hitBy.id]} hit you, {sideOf(hitTurn)}{#if hud.struck}. You hit {hud.struck.id === hud.hitBy.id ? 'them too' : nameOfIntern[hud.struck.id]}{/if}</p>
      {:else if hud.missed}<p class="word">{missWords[hud.missed]}</p>
      {:else if hud.struck}<p class="word" role="status">You hit {nameOfIntern[hud.struck.id]}</p>
      {:else if hud.watcher && !hud.offer && !hud.knockedOutFor}
        <p class="word" class:danger={hud.watcher.manner === 'attacks'}>
          <svg viewBox="0 0 28 18" aria-hidden="true"><path d="M1 9C7 0 21 0 27 9C21 18 7 18 1 9Z" /><circle cx="14" cy="9" r="4.5" /></svg>
          {nameOfIntern[hud.watcher.id]} {watchWords[hud.watcher.manner]}, {sideOf(bearing(hud.player.position, hud.watcher.position, yaw))}
        </p>
      {/if}
    </div>

    <button class="map" aria-label="Open the floor plan" tabindex="-1" onclick={() => (session.isMapLarge = true)}>
      <FloorMap {hud} {yaw} />
      <span>{device === 'touch' ? 'Floor plan' : `${nameOf('map', device)} for floor plan`}</span>
    </button>

    {#if hud.hitBy && hitTurn !== undefined}
      {#key hud.hitBy.at}
        <svg class="cue blow" viewBox="-100 -100 200 200" style:rotate="{hitTurn}deg" aria-hidden="true"><path d="M-46 -76A89 89 0 0 1 46 -76L0 -98Z" /></svg>
      {/key}
    {/if}
    {#if hud.struck}
      {#key hud.struck.at}
        <svg class="cue landed" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-14 -14L-6 -6M14 -14L6 -6M-14 14L-6 6M14 14L6 6" /></svg>
      {/key}
    {/if}
    {#if cueTurn !== undefined && !hud.hitBy}
      <svg class="cue" viewBox="-100 -100 200 200" style:rotate="{cueTurn}deg" aria-hidden="true">
        <path d="M-26 -84A88 88 0 0 1 26 -84" /><path d="M-15 -70A72 72 0 0 1 15 -70" />
      </svg>
    {/if}

    {#if hud.pistol?.isAiming && !hud.offer}
      <svg class="sight" class:empty={!hud.pistol.loaded} viewBox="-20 -20 40 40" aria-hidden="true">
        <path d="M0 -16V-7M0 16V7M-16 0H-7M16 0H7" /><circle r="1.4" />
      </svg>
    {/if}

    {#snippet action()}<p class="prompt">{#if device !== 'touch'}<kbd>{nameOf('action', device)}</kbd>{/if}{promptText}</p>{/snippet}
    <div class="centre">
      {#if hud.knockedOutFor}
        <p class="out" role="status">Knocked out. You wake in {Math.ceil(hud.knockedOutFor)}.</p>
      {:else if hud.handsUp !== undefined}
        <div class="healing" role="status">Your hands are up. Move again to lower them.<i><i style:width="{hud.handsUp * 100}%"></i></i></div>
      {:else if hud.healProgress !== undefined}
        <div class="healing" role="status">Healing. Keep holding.<i><i style:width="{hud.healProgress * 100}%"></i></i></div>
      {:else if hud.searchProgress !== undefined}
        <div class="healing" role="status">Searching. Keep holding.<i><i style:width="{hud.searchProgress * 100}%"></i></i></div>
      {:else if hud.pistol?.reloading !== undefined}
        <div class="healing" role="status">Reloading<i><i style:width="{hud.pistol.reloading * 100}%"></i></i></div>
      {:else if hud.exitProgress !== undefined}
        <div class="healing" role="status">Getting out. {session.settings.gaitButtons === 'tap' ? 'Move to stop' : 'Keep holding'}.<i><i style:width="{hud.exitProgress * 100}%"></i></i></div>
      {:else if hud.demand}
        {@const { by, item, isInHand, isGiven, seconds, passed } = hud.demand}
        <div class="demand">
          <p>{isGiven ? `${nameOfIntern[by]} has not seen that the ${item} is gone. ` : item && device === 'touch' ? '' : item ? `Put the ${item} down, or ` : 'Leave this room, or '}{nameOfIntern[by]} attacks in {seconds}</p>
          <i><i style:width="{(1 - passed) * 100}%"></i></i>
          {#if isGiven}<p>Let them see it, or get away</p>
          {:else if item && device === 'touch'}<button class="button" tabindex="-1" onclick={giveIn}>Put the {item} down</button>
          {:else if item}<p><kbd>{nameOf(isInHand ? 'drop' : 'next', device)}</kbd>{isInHand ? 'Put it down' : `Change to the ${item} first`}</p>{/if}
        </div>
        {#if hud.prompt}{@render action()}{/if}
      {:else if hud.prompt}{@render action()}
      {:else if hint}<p class="hint">{hint}</p>{/if}
      {#if session.teachesFighting}
        <p class="lesson" role="status">
          {#if device === 'touch'}<span><b>{hud.pistol?.isAiming ? 'Fire' : 'Strike'}</b> to hit back</span> <span><b>Evade</b> to dodge</span>
          {:else}<span><kbd>{nameOf('light', device)}</kbd>{hud.pistol?.isAiming ? 'Fire' : 'Strike'}</span> <span><kbd>{nameOf('evade', device)}</kbd>Evade</span>{/if}
        </p>
      {/if}
      {#if hud.reading && !isFighting && !hud.demand && !hud.offer && !hud.knockedOutFor}
        <p class="reading" class:fresh={hud.reading.isFresh} role={hud.reading.isFresh ? 'status' : undefined}>{hud.reading.text}</p>
      {/if}
      {#if hud.offer}<OfferPanel words={hud.offer} {device} onchoose={choice => session.choose(choice)} />{/if}
      {#if captions.length}
        <section class="captions" aria-live="polite" aria-label="Captions">
          {#each captions as caption (caption.id)}
            <p class:sound={caption.kind === 'sound'}>{#if caption.speaker}<b>{caption.speaker}</b>{/if}{caption.text}</p>
          {/each}
        </section>
      {/if}
    </div>
  </div>

  {#if hud.knockedOutFor}<div class="dark" aria-hidden="true"></div>{/if}
  {#if session.isMapLarge}
    <section class="plan" class:whole={floors.length > 1} aria-label="Floor plan">
      <header>
        <h2>{floors.length > 1 ? 'Every floor' : floors[0]?.name}</h2>
        <button class="button quiet" tabindex="-1" onclick={() => (session.isMapLarge = false)}>
          Close{device === 'touch' ? '' : ` (${nameOf('map', device)})`}
        </button>
      </header>
      <div class="floors">
        {#each floors as floor (floor.name)}
          {@const isHere = floor === floorOf(hud.player.position)}
          <div class="floor" class:here={isHere}>
            {#if floors.length > 1}<h3>{floor.name}{#if isHere}<b>You are here</b>{/if}</h3>{/if}
            <FloorMap {hud} {yaw} {floor} large />
          </div>
        {/each}
      </div>
      {#if hud.closing}<p class="closes">{hud.closing.rooms} {hud.closing.isOne ? 'closes' : 'close'} in {clock(hud.closing.seconds)}.</p>{/if}
      <p>The blue arrow is you. The shift keeps running while you read.</p>
    </section>
  {/if}
{/if}

<style>
  .play {
    position: fixed; inset: 0; pointer-events: none; display: grid; gap: 0.75rem 1.25rem;
    grid-template: 'status alerts map' auto '. . .' 1fr / minmax(11rem, 1fr) minmax(0, 30rem) minmax(8rem, 1fr);
    padding: var(--edge-top) var(--edge-right) var(--edge-bottom) var(--edge-left);
  }
  .play button { pointer-events: auto; }
  .status { grid-area: status; grid-template-columns: minmax(0, 1fr); place-self: start; width: 15rem; display: grid; gap: 0.6rem; padding: 0.7rem 0.8rem; background: var(--glass); }
  .bar > span { display: flex; justify-content: space-between; line-height: 1.2; }
  .bar > i, .healing > i { display: block; margin-top: 0.2rem; background: rgb(10 14 12 / 0.75); box-shadow: 0 0 0 1px var(--line); }
  .bar > i { height: 0.85rem; }
  .stamina > i { height: 0.4rem; }
  .bar > i > i, .healing > i > i { display: block; height: 100%; background: var(--paper); }
  .stamina > i > i { background: var(--muted); }
  .severe { color: var(--stop-light); }
  .severe > i > i { background: #d4523c; }
  .empty b { color: var(--stop-light); }
  em { display: block; font-style: normal; font-size: 0.9rem; line-height: 1.25; margin-top: 0.3rem; }
  .touch .more { display: none; }
  .counts { display: flex; flex-wrap: wrap; gap: 0.1rem 0.9rem; font-size: 0.95rem; }
  .counts b { font-size: 1.15rem; }
  .rounds { display: flex; flex-wrap: wrap; gap: 0.1rem 0.9rem; font-size: 0.95rem; }
  .rounds b { font-size: 1.15rem; }
  .rounds small { flex-basis: 100%; color: var(--muted); }
  .sight { position: fixed; inset: 0; margin: auto; width: 2.5rem; fill: #fff; stroke: #fff; stroke-width: 2; filter: drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000); }
  .sight circle { stroke: none; }
  .sight.empty { fill: var(--stop-light); stroke: var(--stop-light); }
  /* Who looks at the player and who struck. It stays at the top, clear of Nia and of the thumbs. */
  .word { justify-self: center; display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0.7rem; font-weight: 650; background: var(--glass); }
  .word.danger { background: var(--stop); }
  .word svg { width: 1.6rem; fill: currentColor; }
  .word circle { fill: #17211d; }
  .alerts { grid-area: alerts; display: grid; gap: 0.5rem; align-content: start; }
  .breathing { padding: 0.5rem 0.9rem; background: var(--gas); color: #1c2204; font-weight: 700; text-align: center; }
  .map {
    grid-area: map; justify-self: end; align-self: start; width: 10.5rem; padding: 0.5rem; border: 0; cursor: pointer;
    background: var(--glass); color: var(--muted); font: 450 0.85rem/1.2 Archivo, system-ui, sans-serif;
  }
  .map span { display: block; margin-top: 0.4rem; text-align: center; }
  /* Words stay on top of the direction cue. */
  .centre, .alerts { position: relative; z-index: 1; }
  .cue { position: absolute; inset: 22% 0 0; margin: auto; width: min(56vmin, 30rem); fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; animation: cue 2.6s ease-out forwards; }
  .cue.blow { inset: 6% 0 0; width: min(46vmin, 26rem); fill: #ff5b42; stroke: #2a0803; stroke-width: 1.5; animation-duration: 1.5s; }
  .cue.landed { stroke-width: 3.5; animation: cue 0.45s ease-out forwards; }
  /* Without movement the cues hold still until they go. */
  :global(.less-motion) .cue { animation: none !important; }
  @media (prefers-reduced-motion: reduce) { .cue { animation: none !important; } }
  @keyframes cue { 70% { opacity: 1; } 100% { opacity: 0; } }
  .centre { grid-area: 1 / 2 / -1 / 3; display: grid; gap: 0.75rem; justify-items: center; align-content: end; text-align: center; }
  .prompt, .hint, .out, .healing { padding: 0.5rem 0.9rem; background: var(--glass); }
  .prompt { font-size: 1.15rem; font-weight: 600; }
  /* Most things show no sign, so only a real one gets a box. */
  .reading { color: var(--muted); font-size: 0.85rem; text-shadow: 0 1px 3px #000; }
  .reading.fresh { padding: 0.35rem 0.8rem; background: var(--glass); color: var(--paper); border-left: 3px solid var(--paper); font-size: inherit; font-weight: 600; }
  .lesson { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.35rem 1.25rem; padding: 0.5rem 0.9rem; background: var(--glass); font-weight: 600; }
  .lesson span { white-space: nowrap; }
  .out { font-size: 1.4rem; font-weight: 700; }
  .healing > i { height: 0.5rem; width: 14rem; margin-top: 0.4rem; }
  .demand { display: grid; gap: 0.5rem; padding: 0.6rem 0.9rem; background: var(--glass); border-left: 3px solid var(--stop-light); font-weight: 600; }
  .demand > i { display: block; height: 0.4rem; background: rgb(10 14 12 / 0.75); }
  .demand > i > i { display: block; height: 100%; background: var(--stop-light); }
  .demand .button { text-align: center; }
  kbd {
    display: inline-block; min-width: 1.7em; margin-right: 0.6rem; padding: 0.05rem 0.4rem; border: 1px solid currentColor;
    border-radius: 3px; font: inherit; font-weight: 700; text-align: center;
  }
  .captions { display: grid; gap: 0.3rem; justify-items: center; font-size: 1.125rem; line-height: 1.35; }
  .captions p { width: fit-content; max-width: 30rem; padding: 0.2rem 0.6rem; background: rgb(8 12 10 / 0.82); }
  .captions b { margin-right: 0.5rem; color: var(--muted); }
  .captions .sound { color: var(--muted); }
  .flash { background: radial-gradient(ellipse at center, transparent 35%, rgb(190 30 10 / 0.7)); animation: flash 0.5s ease-out forwards; }
  @keyframes flash { to { opacity: 0; } }
  .gas, .hurt, .dark, .flash { position: fixed; inset: 0; pointer-events: none; }
  .gas { background: radial-gradient(ellipse at center, rgb(150 175 50 / 0.12) 30%, rgb(140 165 40 / 0.62)); }
  .hurt { box-shadow: inset 0 0 9rem 1rem rgb(120 25 12 / 0.6); }
  .dark { background: rgb(4 6 5 / 0.72); }
  .play:has(.out) { z-index: 1; }
  .plan {
    position: fixed; z-index: 2; inset: 0; margin: auto; width: min(94vw, 40rem, 100dvh - 3rem); height: fit-content;
    max-height: 96dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 0.75rem; padding: 1.25rem;
    background: var(--paper); color: var(--ink); box-shadow: 0 1rem 4rem rgb(0 0 0 / 0.7);
  }
  .floors { min-height: 0; }
  .whole { width: min(94vw, 84rem, (100dvh - 11rem) * 3.2); }
  .whole .floors { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem 1.25rem; }
  .floor h3 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 0.6rem; margin-bottom: 0.3rem; font-size: 1rem; font-weight: 700; line-height: 1.3; }
  .floor h3 b { color: var(--pen); }
  .plan header { white-space: nowrap; gap: 1rem; display: flex; justify-content: space-between; align-items: center; }
  .plan h2 { font-size: 1.5rem; font-weight: 780; font-stretch: 118%; letter-spacing: -0.02em; }
  .plan p { color: var(--ink-soft); }
  .plan .closes { padding: 0.4rem 0.7rem; background: var(--lamp); color: #1d1503; font-weight: 650; }

  @media (max-height: 30rem) {
    .play { gap: 0.4rem 1rem; padding-top: max(0.6rem, env(safe-area-inset-top)); }
    .status { width: 12rem; padding: 0.5rem; gap: 0.35rem; font-size: 0.875rem; }
    .counts { gap: 0.1rem 0.6rem; font-size: 0.8rem; }
    .counts b { font-size: 1rem; }
    .map { width: 6.5rem; padding: 0.35rem; }
    .map span { font-size: 0.8rem; margin-top: 0.2rem; }
    .centre { gap: 0.35rem; }
    .prompt, .hint, .healing { padding: 0.25rem 0.7rem; font-size: 0.95rem; }
    .captions { gap: 0.2rem; font-size: 0.875rem; }
    .word { font-size: 0.875rem; }
    .plan { padding: 0.75rem; gap: 0.4rem; width: min(94vw, 100dvh - 2rem); }
    .plan p:not(.closes) { display: none; }
    .whole { width: min(94vw, (100dvh - 7rem) * 3.2); }
    .whole h2 { font-size: 1.1rem; }
    .whole .floors { gap: 0.6rem; }
    .floor h3 { flex-wrap: nowrap; gap: 0.3rem; font-size: 0.75rem; white-space: nowrap; }
  }
  @media (max-width: 40rem) and (orientation: portrait) {
    .play { grid-template: 'status map' max-content 'alerts alerts' auto 'centre centre' 1fr / minmax(0, 1fr) auto; }
    .status { width: auto; place-self: stretch; }
    .map { width: 6.5rem; }
    /* The pause button sits under the map. */
    .touch:not(.offered) .map { margin-bottom: 3.4rem; }
    .status { align-content: start; }
    .centre { grid-area: centre; }
  }
  @media (orientation: landscape) and (max-height: 30rem) and (max-width: 44rem) {
    .play { column-gap: 0.6rem; grid-template-columns: 10.5rem minmax(0, 1fr) 5.5rem; }
    .status { width: 10.5rem; padding: 0.4rem; }
    .counts { gap: 0.5rem; font-size: 0.75rem; white-space: nowrap; }
    .more { display: none; }
    .map { width: 5.5rem; }
    /* With the keyboard nothing else is down there, so the words get the whole width. */
    .play:not(.touch, .offered) .centre { grid-area: 2 / 1 / -1 / -1; }
    /* The answers need the room of the plan, and they say what the voice says. */
    .offered .centre { grid-column: 2 / -1; }
    .offered .map, .offered .captions { display: none; }
  }
  /* Thumbs own the bottom corners, so words move to the middle or above them. */
  .touch .centre { padding-inline: 0; }
  @media (max-width: 40rem) and (orientation: portrait) {
    .touch .centre { padding-bottom: 15.2rem; }
    /* The button already says it, and a blow matters more. */
    .touch .alerts:has(.danger) ~ .centre .prompt { display: none; }
  }
  /* The two people the offer is about stay in the picture. */
  @media (min-width: 64rem) { .offered .centre { grid-column: 2 / -1; justify-self: end; width: 28rem; } }
  /* An offer needs reading, so the fighting buttons step aside for it and the words say it once. */
  .touch.offered .captions, .touch .demand ~ .captions { display: none; }
  @media (max-width: 40rem) and (orientation: portrait) { .touch.offered .centre { padding-bottom: 7.5rem; } .touch.offered .map { visibility: hidden; } }
  @media (orientation: landscape) and (max-height: 30rem) {
    .touch.play { grid-template-columns: 12rem minmax(0, 1fr) 11rem; }
    .touch .centre { margin-inline: 0 3.5rem; }
    .touch.offered .centre { grid-column: 2 / -1; margin: 0; z-index: 1; }
    .touch.offered .map { visibility: hidden; }
  }
  @media (orientation: landscape) and (max-height: 30rem) and (max-width: 44rem) { .touch.play { grid-template-columns: 10.5rem minmax(0, 1fr) 10.3rem; } }
  @media (orientation: landscape) and (max-height: 21rem) {
    /* The round button already says what the prompt does. */
    .touch .alerts:has(.danger) ~ .centre .prompt, .touch .demand ~ .prompt { display: none; }
    .touch .demand { gap: 0.3rem; padding: 0.35rem 0.5rem; font-size: 0.8rem; line-height: 1.2; }
    .touch .demand .button { padding: 0.3rem; font-size: 0.9rem; }
  }
  /* Upright, the floor she is on takes the whole width and the others share the row below. */
  @media (orientation: portrait) {
    .whole { width: min(94vw, (100dvh - 12rem) * 0.72); padding: 0.75rem; gap: 0.5rem; }
    .whole > p:not(.closes) { display: none; }
    .whole .floors { grid-template-columns: 1fr 1fr; gap: 0.4rem 0.75rem; }
    .floor.here { order: -1; grid-column: 1 / -1; }
  }
</style>

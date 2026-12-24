<script lang="ts">
  import { crossingBetween } from '../simulation/geometry.ts'
  import { bearing, clock, sideOf, type Hud } from './hud.ts'

  let { hud, yaw }: { hud: Hud; yaw: number } = $props()
  const closing = $derived(hud.closing)
  const turn = $derived.by(() => {
    if (hud.pocket) return bearing(hud.player.position, hud.pocket.centre, yaw)
    const next = hud.rooms.find(room => room.isNext)?.id
    const crossing = closing?.inside && next && crossingBetween(hud.player.room, next)
    return crossing ? bearing(hud.player.position, crossing.near, yaw) : undefined
  })
</script>

{#if hud.pocket}
  {@const { pocket } = hud}
  <section class="sign inside" class:urgent={pocket.isShrinking} aria-label="Lockout warning">
    <div class="lamp" aria-hidden="true"></div>
    <div role="alert" class="words">
      <strong>{pocket.room}</strong>
      <span>{pocket.isShrinking ? 'The safe area is shrinking' : 'The safe area is about to shrink'}</span>
    </div>
    <div class="time" role="timer" aria-label={pocket.isShrinking ? 'Time until it is gone' : 'Time until it shrinks'}>{clock(pocket.seconds)}</div>
    {#if !hud.isTrapped}{@render way('Go to', 'the clean air', '')}{/if}
  </section>
{:else if closing}
  <section class="sign" class:inside={closing.inside} class:urgent={closing.inside && closing.seconds <= 15} aria-label="Lockout warning">
    <div class="lamp" aria-hidden="true"></div>
    <div role="alert" class="words">
      <strong>{closing.rooms}</strong>
      <span>{closing.inside ? closing.isOne ? 'This room is closing' : 'Your room is closing' : closing.isOne ? 'You are not in this room. Stay out of it' : 'You are not in these rooms. Stay out of them'}</span>
    </div>
    <div class="time" role="timer" aria-label="Time until it closes">{clock(closing.seconds)}</div>
    {#if closing.inside && closing.next}{@render way('Go to', closing.next, closing.final ? `, then ${closing.final}` : '')}{/if}
  </section>
{/if}

{#snippet way(verb: string, place: string, after: string)}
  <p class="way">
    {#if turn !== undefined}
      <svg viewBox="-12 -12 24 24" style:rotate="{turn}deg" aria-hidden="true"><path d="M0 -10L8 1H3V10H-3V1H-8Z" /></svg>
    {/if}
    <span>{verb} <b>{place}</b>{turn === undefined ? '' : `, ${sideOf(turn)}`}{after}</span>
  </p>
{/snippet}

<style>
  /* An enamel plate under a caged lamp, the way the building marks a door. */
  .sign {
    position: relative; display: grid; grid-template-columns: 1fr auto; column-gap: 1.25rem; align-items: center;
    width: 100%; background: var(--glass); color: var(--paper); border: 2px solid var(--lamp);
  }
  .lamp {
    grid-column: 1 / -1; height: 0.4rem; background: var(--lamp); box-shadow: 0 0 1.6rem 0.2rem rgb(242 165 49 / 0.55);
    animation: lamp 1.6s ease-in-out infinite;
  }
  .urgent .lamp { animation-duration: 0.7s; }
  @keyframes lamp { 50% { opacity: 0.45; } }
  .words { padding: 0.55rem 0 0.55rem 0.9rem; line-height: 1.25; }
  strong { display: block; font-size: 1.125rem; font-weight: 700; }
  .time {
    padding-right: 0.9rem; font-size: 2.6rem; line-height: 1; font-weight: 750; font-stretch: 85%;
    font-variant-numeric: tabular-nums; color: var(--lamp);
  }
  .way {
    grid-column: 1 / -1; display: flex; align-items: center; gap: 0.7rem; padding: 0.5rem 0.9rem;
    background: var(--lamp); color: #1d1503; font-weight: 550; line-height: 1.25;
  }
  .way svg { width: 1.9rem; height: 1.9rem; flex: none; }
  .way path { fill: currentColor; }
  @media (max-height: 30rem), (max-width: 40rem) and (orientation: portrait) {
    .words { padding-block: 0.3rem; font-size: 0.875rem; }
    strong { font-size: 0.95rem; }
    .time { font-size: 1.9rem; }
    .way { padding-block: 0.3rem; font-size: 0.9rem; }
    .way svg { width: 1.5rem; height: 1.5rem; }
  }
  /* The smallest phones on their side. The lamp and the clock already say that it is closing. */
  @media (orientation: landscape) and (max-height: 21rem) {
    .inside .words span { display: none; }
    .words { padding-left: 0.5rem; }
    .way { gap: 0.4rem; padding-inline: 0.5rem; font-size: 0.8rem; }
  }
</style>

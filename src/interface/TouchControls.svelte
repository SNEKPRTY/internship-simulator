<script lang="ts">
  import type { PlayAction } from './controls.ts'
  import type { Session } from './session.svelte.ts'
  import type { Prompt } from '../simulation/types.ts'

  let { session }: { session: Session } = $props()
  const reach = 56
  let thumb = $state<{ id: number; x: number; y: number; right: number; down: number }>()
  let looking: { id: number; x: number; y: number } | undefined
  /** Which walking style is on, for the pressed look. Tapping one turns the other off. */
  let gait = $state<'quiet' | 'sprint'>()

  const prompt = $derived(session.hud?.prompt)
  const isDown = $derived(session.hud?.knockedOutFor !== undefined)
  /** Nia must not walk on by herself after a knockout, with a thumb that has long gone. */
  function letGo() {
    thumb = undefined
    looking = undefined
    session.controls.releaseAll()
    gait = undefined
  }
  $effect(() => {
    if (isDown) letGo()
    return letGo
  })
  /** The rules name most actions. The rest get the word that fits how this player holds buttons. */
  const words: Partial<Record<Prompt['action'], string>> = $derived({
    take: 'Take', diversion: 'Start', talk: 'Talk', incapacitate: 'Finish',
    exit: session.settings.gaitButtons === 'tap' ? 'Force' : 'Hold',
  })
  const canHeal = $derived(Boolean(session.hud?.heals && session.hud.health < 100))

  function touch(event: PointerEvent) {
    if (event.pointerType === 'mouse' || isDown) return
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    if (event.clientX < box.width * 0.45) {
      if (thumb) return
      thumb = { id: event.pointerId, x: event.clientX, y: event.clientY, right: 0, down: 0 }
    } else {
      if (looking) return
      looking = { id: event.pointerId, x: event.clientX, y: event.clientY }
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  function drag(event: PointerEvent) {
    if (thumb?.id === event.pointerId) {
      const across = event.clientX - thumb.x
      const down = event.clientY - thumb.y
      const scale = Math.min(1, reach / Math.max(1, Math.hypot(across, down)))
      thumb.right = across * scale
      thumb.down = down * scale
      // The first few pixels are a resting thumb.
      const isResting = Math.hypot(across, down) < 7
      session.controls.stick = isResting ? { right: 0, forward: 0 } : { right: thumb.right / reach, forward: -thumb.down / reach }
      return
    }
    if (looking?.id !== event.pointerId) return
    session.controls.look(event.clientX - looking.x, event.clientY - looking.y, 0.0062)
    looking = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  function lift(event: PointerEvent) {
    if (thumb?.id === event.pointerId) {
      thumb = undefined
      session.controls.stick = { right: 0, forward: 0 }
      if (gait === 'sprint') readGait()
    }
    if (looking?.id === event.pointerId) looking = undefined
  }
  /** Read after the next tick, because letting go of the stick also ends a sprint there. */
  const readGait = () => setTimeout(() => {
    const { controls } = session
    gait = controls.isOn('sprint') ? 'sprint' : controls.isOn('quiet') ? 'quiet' : undefined
  }, 60)
  /** One tap raises the pistol and the next lowers it, so the thumb is free to look around and to fire. */
  const toggleAim = (button: HTMLElement) => {
    const { controls } = session
    const flip = (event: PointerEvent) => {
      event.preventDefault()
      if (controls.isOn('heavy')) controls.release('heavy', 'touch-aim')
      else controls.press('heavy', 'touch-aim')
    }
    button.addEventListener('pointerdown', flip)
    return () => {
      controls.release('heavy', 'touch-aim')
      button.removeEventListener('pointerdown', flip)
    }
  }
  const hold = (action: PlayAction) => (button: HTMLElement) => {
    const { controls } = session
    const source = `touch-${action}`
    const down = (event: PointerEvent) => {
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      controls.press(action, source)
      readGait()
    }
    const up = () => {
      controls.release(action, source)
      readGait()
    }
    button.addEventListener('pointerdown', down)
    button.addEventListener('pointerup', up)
    button.addEventListener('pointercancel', up)
    return () => {
      controls.release(action, source)
      button.removeEventListener('pointerdown', down)
      button.removeEventListener('pointerup', up)
      button.removeEventListener('pointercancel', up)
    }
  }
</script>

<div class="field" aria-hidden="true" onpointerdown={touch} onpointermove={drag} onpointerup={lift} onpointercancel={lift}>
  <div class="stick" class:held={thumb} style:left={thumb && `${thumb.x}px`} style:top={thumb && `${thumb.y}px`}>
    <i style:translate="{thumb?.right ?? 0}px {thumb?.down ?? 0}px"></i>
  </div>
</div>
<div class="pad" class:offered={session.hud?.offer} role="group" aria-label="Touch controls">
  <button class="pause" tabindex="-1" {@attach hold('pause')}>Pause</button>
  {#if !session.hud?.offer && !isDown}
    <button class="quiet" tabindex="-1" aria-pressed={gait === 'quiet'} {@attach hold('quiet')}>Quiet</button>
    <button class="sprint" tabindex="-1" aria-pressed={gait === 'sprint'} {@attach hold('sprint')}>Sprint</button>
    <button class="evade" class:taught={session.teachesFighting} tabindex="-1" {@attach hold('evade')}>Evade</button>
    {#if session.hud?.pistol}
      <button class="heavy" tabindex="-1" aria-pressed={session.hud.pistol.isAiming} {@attach toggleAim}>Aim</button>
    {:else}
      <button class="heavy" tabindex="-1" {@attach hold('heavy')}>Heavy</button>
    {/if}
    <button class="strike" class:taught={session.teachesFighting} tabindex="-1" {@attach hold('light')}>{session.hud?.pistol?.isAiming ? 'Fire' : 'Strike'}</button>
    {#if session.hud?.pistol?.canReload}<button class="reload" tabindex="-1" {@attach hold('reload')}>Reload</button>{/if}
    {#if session.hud?.hasRadio}<button class="radio" tabindex="-1" aria-label="Slide the radio ahead" {@attach hold('place')}>Slide</button>{/if}
    {#if canHeal}<button class="heal" tabindex="-1" {@attach hold('heal')}>Heal<small>hold</small></button>{/if}
  {/if}
  {#if prompt && !session.hud?.offer && !isDown}<button class="action" tabindex="-1" {@attach hold('action')}>{prompt.label ?? words[prompt.action] ?? 'Hold'}</button>{/if}
</div>

<style>
  .field { position: fixed; inset: 0; touch-action: none; }
  .stick {
    position: absolute; left: calc(var(--edge-left) + 5rem); top: calc(100% - var(--edge-bottom) - 5rem); translate: -50% -50%;
    width: 7rem; height: 7rem; border: 2px solid var(--line); border-radius: 50%; display: grid; place-items: center;
  }
  .stick i { width: 3rem; height: 3rem; border-radius: 50%; background: rgb(230 232 224 / 0.35); }
  .stick.held i { background: var(--paper); }
  button {
    position: fixed; width: 3.75rem; height: 3.75rem; border-radius: 50%; border: 2px solid var(--line); padding: 0;
    right: calc(var(--edge-right) + var(--x)); bottom: calc(var(--edge-bottom) + var(--y));
    background: var(--glass); color: var(--paper); font: 600 0.875rem/1 Archivo, system-ui, sans-serif;
    touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
  }
  button:active, [aria-pressed='true'] { background: var(--paper); color: var(--ink); }
  .taught { border-color: #fff; border-width: 4px; background: var(--ink); }
  small { display: block; margin-top: 0.15rem; font-size: 0.75rem; font-weight: 500; }
  .strike { --x: 0rem; --y: 0rem; width: 5rem; height: 5rem; font-size: 1rem; }
  .heavy { --x: 5.5rem; --y: 0rem; }
  .evade { --x: 4.6rem; --y: 4.25rem; }
  .sprint { --x: 0.4rem; --y: 5.5rem; }
  .quiet { --x: 8.85rem; --y: 4.25rem; }
  .heal { --x: 9.75rem; --y: 0rem; background: var(--pen); }
  .radio { --x: 0.4rem; --y: 9.75rem; }
  .reload { --x: 9.1rem; --y: 8.45rem; }
  .action { --x: 4.9rem; --y: 8.45rem; background: var(--pen); border-color: #fff; }
  .pause { z-index: 1; bottom: auto; --x: 11.25rem; top: var(--edge-top); width: 3.75rem; height: 2.75rem; border-radius: 2px; }
  @media (max-height: 30rem) { .pause { --x: 7.1rem; top: max(0.6rem, env(safe-area-inset-top)); } }
  @media (max-height: 30rem) {
    .stick { top: calc(100% - var(--edge-bottom) - 4rem); }
    /* The map is above the thumb here. */
    .radio { --x: 9.1rem; --y: 8.45rem; }
    .reload { --x: 13.3rem; --y: 8.45rem; }
  }
  /* The smallest phones on their side. */
  @media (orientation: landscape) and (max-height: 21rem) { .pad button:not(.pause), .stick { zoom: 0.85; } }
  /* Below the small floor plan. */
  @media (max-width: 40rem) and (orientation: portrait) { .pause { --x: 0rem; top: calc(var(--edge-top) + 7.75rem); width: 6.5rem; } .offered .pause { top: var(--edge-top); } }
</style>

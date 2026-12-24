<script lang="ts">
  import { takeFocus } from './menus.ts'
  import type { Session } from './session.svelte.ts'

  let { session }: { session: Session } = $props()
</script>

<!-- Nia's eyes open on the office while the voice from her onboarding course talks. -->
<div class="eyes" aria-hidden="true"><i></i><i></i></div>
<div class="scene on-dark" data-menu>
  <div class="voice">
    <b>PA</b>
    <p style:--after="1.2s">Good morning, interns! Thank you for completing your onboarding.</p>
    <p style:--after="5.1s">Two of you will receive return offers today. Have a productive shift!</p>
  </div>
  <div class="foot">
    <p>You are Nia Brooks. Be one of the last two inside, or find another way out.</p>
    <button class="button" {@attach takeFocus} onclick={() => session.play()}>Get up</button>
  </div>
</div>

<style>
  .eyes i {
    position: fixed; left: -20%; width: 140%; height: 62%; background: #050706; filter: blur(12px);
    animation: open 5s cubic-bezier(0.6, 0, 0.3, 1) forwards;
  }
  .eyes i:first-child { top: 0; border-radius: 0 0 50% 50%; --away: -88%; }
  .eyes i:last-child { bottom: 0; border-radius: 50% 50% 0 0; --away: 88%; }
  @keyframes open {
    0%, 12% { transform: none; }
    30% { transform: translateY(calc(var(--away) * 0.45)); }
    42% { transform: translateY(calc(var(--away) * 0.12)); }
    100% { transform: translateY(var(--away)); }
  }
  .scene {
    position: fixed; inset: 0; display: flex; flex-direction: column; justify-content: end; align-items: center; gap: 1.5rem;
    padding: var(--edge-top) var(--edge-right) max(2rem, var(--edge-bottom)) var(--edge-left); text-align: center;
  }
  .voice { max-width: 40rem; font-size: clamp(1.25rem, 3vw, 1.7rem); font-weight: 550; line-height: 1.3; text-shadow: 0 2px 8px #000; text-wrap: balance; }
  .voice b { color: var(--muted); font-size: 1rem; }
  .voice p { animation: speak 0.5s var(--after) both; }
  @keyframes speak { from { opacity: 0; } }
  .foot { display: grid; gap: 0.9rem; justify-items: center; }
  .foot p { max-width: 34rem; padding: 0.4rem 0.8rem; background: var(--glass); }
  .foot .button { min-width: 12rem; text-align: center; }
</style>

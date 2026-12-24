<script lang="ts">
  import { onMount, tick } from 'svelte'
  import {
    acceptWork, askForHelp, canAnswer, canWorkAlone, causes, goToCause, handoffLog, hasMotherWritten, motherWritesAfter, nameCause,
    newMemory, pages, pagesDone, pagesInFile, placePage, readEntry, timeOf, workAlone, type Cause, type Memory,
  } from '../../story/memory.ts'
  import { openFilm, type Beat, type Film } from '../../view/story/film.ts'
  import { openNightStage, type NightShots, type NightStage, type ScreenSpot } from '../../view/story/night-stage.ts'
  import type { Device } from '../controls.ts'
  import type { Session } from '../session.svelte.ts'
  import Cutscene from './Cutscene.svelte'

  let { session }: { session: Session } = $props()

  type Line = { speaker?: string; line: string }
  let memory = $state.raw(newMemory)
  let beat = $state.raw<Beat>()
  /** Something said while the player is busy. */
  let aside = $state.raw<Line>()
  let spots = $state.raw<ScreenSpot[]>([])
  let film: Film | undefined
  let stage: NightStage | undefined
  let after: () => void = () => {}
  let isLeaving = false

  const mother = { speaker: 'Mom', line: 'Can I give away my shift next Saturday, baby? Or do we need it?' }
  const tasks: Partial<Record<Memory['step'], string>> = {
    cause: 'Fill in the cause. Write only what the log shows.',
    rebuild: 'Pick the pages in date order, the oldest first.',
  }
  const isBusy = $derived(beat?.waits === true)
  /** The first thing to press in the scene, so this task also says how. */
  const readTheLog: Record<Device, string> = {
    keyboard: 'Read every line of the handoff log. Click a line, or use the arrows and Enter.',
    gamepad: 'Read every line of the handoff log. Move to a line and press A.',
    touch: 'Read every line of the handoff log. Tap a line.',
  }
  const task = $derived(!isBusy ? undefined
    : memory.step === 'ask' ? `${timeOf(memory)}. ${pagesInFile - pagesDone(memory)} pages to go.` : memory.step === 'log' ? readTheLog[session.device] : tasks[memory.step])
  const spoken = $derived(isBusy ? aside : beat?.line ? { speaker: beat.speaker, line: beat.line } : undefined)

  const labels: Record<string, string> = {
    ...Object.fromEntries(handoffLog.map(({ id, time, who, note }) => [id, `${time}, ${who}. ${note}`])),
    ...Object.fromEntries(causes.map(({ id, label }) => [id, label])),
    ...Object.fromEntries(pages.map(({ id, date, title }) => [id, `${date}. ${title}`])),
    send: "Send it: I'm rebuilding the Harlan file. Can you take half of what's left?", alone: 'One more page alone',
  }

  function play(beats: (shots: NightShots) => Beat[], then: () => void) {
    film = openFilm(beats(stage!.shots), session.settings.lessMotion)
    after = then
    aside = undefined
    begin()
  }
  function begin() {
    beat = film!.beat
    if (beat.cue) stage!.cue(beat.cue)
  }
  /** Give the player the desk. The shot follows the screen when it turns. */
  const hand = (name: 'log' | 'pages' | 'monitor') => play(shots => [{ shot: shots[name], waits: true }], () => {})

  function change(to: Memory) {
    memory = to
    stage!.show(to)
    void keepFocus()
  }

  function open() {
    play(shots => [
      { place: 'Three weeks ago, 8:20 pm', shot: shots.arrive, to: shots.arriveNear, speaker: 'Nia, thinking', line: 'Somebody wanted a name from me before.', seconds: 4.6, cue: 'reads' },
      { place: 'Three weeks ago, 8:20 pm', shot: shots.overNia, to: shots.overNiaNear, speaker: 'Manager', line: 'The Harlan file is gone.', cue: 'looks up' },
      { shot: shots.nia, to: shots.niaNear, seconds: 2.2 },
      { shot: shots.manager, to: shots.managerNear, speaker: 'Manager', line: 'I want to close this tonight. Give me a name.' },
    ], () => hand('log'))
  }
  function answerManager() {
    play(shots => [
      { shot: shots.manager, to: shots.managerNear, speaker: 'Manager', line: 'Well? Who lost it?' },
      { shot: shots.nia, to: shots.niaNear, seconds: 2, cue: 'looks up' },
    ], () => {
      change(goToCause(memory))
      hand('log')
    })
  }
  function refuse(reply: string) {
    play(shots => [
      { shot: shots.log, seconds: 1.4 },
      { shot: shots.nia, to: shots.niaNear, speaker: 'Nia', line: "I don't know. I won't write a name I can't prove.", cue: 'looks up' },
      { shot: shots.manager, to: shots.managerNear, speaker: 'Manager', line: reply },
      { shot: shots.alone, to: shots.aloneFar, seconds: 5.6, cue: 'visitor leaves' },
    ], () => {
      change(acceptWork(memory))
      hand('pages')
    })
  }
  function growLate() {
    play(shots => [
      { shot: shots.pages, seconds: 1.6 },
      { place: timeOf(memory), shot: shots.late, to: shots.lateNear, speaker: 'PA', line: 'Good evening! Remember, great interns finish what they start!', cue: 'tired' },
      { shot: shots.nia, to: shots.niaNear, speaker: 'Nia, thinking', line: 'Four more pages. Priya is still here.' },
    ], () => hand('monitor'))
  }
  function goOnAlone() {
    change(workAlone(memory))
    play(shots => [{ shot: shots.niaNear, to: shots.nia, speaker: 'Nia, thinking', line: memory.reply }], () => hand('monitor'))
  }
  function send() {
    change(askForHelp(memory))
    play(shots => [
      { shot: shots.monitor, speaker: 'Priya', line: memory.reply },
      { shot: shots.across, to: shots.acrossNear, seconds: 2.6, cue: 'priya answers' },
      { shot: shots.friend, to: shots.friendNear, seconds: 2.8 },
      { shot: shots.nia, to: shots.niaNear, speaker: 'Nia, thinking', line: 'I asked. Nobody had to be blamed for it.', cue: 'looks up' },
    ], () => session.finishScene())
  }

  function press(id: string) {
    if (!isBusy || isLeaving) return
    if (memory.step === 'log') {
      change(readEntry(memory, id))
      aside = { speaker: 'Nia, thinking', line: memory.reply }
      if (canAnswer(memory)) leaveIn(3.4, answerManager)
    } else if (memory.step === 'cause') {
      change(nameCause(memory, id as Cause))
      if (memory.step === 'cause') aside = { speaker: 'Nia, thinking', line: memory.reply }
      else refuse(memory.reply)
    } else if (memory.step === 'rebuild') {
      const before = memory.placed.length
      change(placePage(memory, id))
      aside = { speaker: 'Nia, thinking', line: memory.reply }
      if (memory.step !== 'rebuild') growLate()
      else if (hasMotherWritten(memory) && before < motherWritesAfter) aside = mother
    } else if (memory.step === 'ask') {
      if (id === 'send') send()
      else goOnAlone()
    }
  }
  /** The open folder invites a drag, so letting go of a page anywhere else puts it away too. */
  let grabbed: { id: string; from: EventTarget | null } | undefined
  function letGo({ clientX, clientY }: PointerEvent) {
    const held = grabbed
    grabbed = undefined
    if (!held || memory.step !== 'rebuild' || document.elementFromPoint(clientX, clientY) === held.from) return
    press(held.id)
  }

  /** Leave time to read the last thought, or go on as soon as the player wants. */
  let waited = 0
  function leaveIn(seconds: number, then: () => void) {
    isLeaving = true
    waited = seconds
    after = then
  }
  function next() {
    if (isLeaving) {
      isLeaving = false
      return after()
    }
    film!.next()
    move()
  }
  let shown = -1
  function move() {
    if (film!.isDone) {
      shown = -1
      return after()
    }
    if (shown !== film!.index) begin()
    shown = film!.index
  }

  /** Keep the focus on a button when the pressed one goes away, so keys and gamepads never get lost. */
  let buttons: HTMLElement
  async function keepFocus() {
    await tick()
    const current = document.activeElement
    if (!isBusy || (current instanceof HTMLElement && buttons?.contains(current))) return
    buttons?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }
  // The buttons only have a place once the camera has shown them.
  const isReady = $derived(isBusy && spots.length > 0)
  $effect(() => {
    if (isReady) void keepFocus()
  })

  onMount(() => {
    const opened = openNightStage()
    stage = opened
    let before = performance.now()
    // The first frame gives the stage the shape of the screen.
    session.filmStage(opened, 0)
    open()
    const frame = (now: number) => {
      request = requestAnimationFrame(frame)
      const seconds = document.hidden ? 0 : Math.min(0.1, (now - before) / 1000)
      before = now
      if (isLeaving) {
        waited -= seconds
        if (waited <= 0) next()
      } else {
        film!.update(seconds)
        move()
      }
      const shot = memory.step === 'rebuild' && film!.beat.waits ? opened.shots.pages : film!.shot
      opened.film(shot)
      session.filmStage(opened, seconds)
      spots = film!.beat.waits ? opened.spots() : []
    }
    let request = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(request)
      opened.dispose()
    }
  })
</script>

<svelte:window onpointerup={letGo} onpointercancel={() => (grabbed = undefined)} />
<Cutscene speaker={spoken?.speaker} line={spoken?.line} isThought={spoken?.speaker?.endsWith('thinking')} place={beat?.place} {task}
  onnext={isBusy && !(memory.step === 'log' && canAnswer(memory)) ? undefined : next} onskip={() => session.finishScene()}>
  <div class="things" bind:this={buttons}>
    {#each spots as { id, left, top, width, height } (id)}
      <button aria-label={`${labels[id]}${memory.read.includes(id) ? ' Read.' : ''}`} onclick={() => press(id)}
        onpointerdown={event => (grabbed = { id, from: event.currentTarget })}
        hidden={id === 'alone' && !canWorkAlone(memory)}
        style:left="{left * 100}%" style:top="{top * 100}%" style:width="{width * 100}%" style:height="{height * 100}%"></button>
    {/each}
  </div>
</Cutscene>

<style>
  .things button {
    position: absolute; padding: 0; border: 0; border-radius: 3px; background: transparent; cursor: pointer;
    touch-action: none; -webkit-tap-highlight-color: transparent;
  }
  .things button:hover { background: rgb(39 68 160 / 0.14); }
  .things button:focus-visible { outline: 4px solid var(--pen); outline-offset: -2px; box-shadow: 0 0 0 2px var(--paper); }
</style>

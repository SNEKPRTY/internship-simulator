import { idleInput, type Input, type OfferChoice, type Point } from '../simulation/types.ts'
import type { Settings } from './settings.ts'

export type Device = 'keyboard' | 'gamepad' | 'touch'
export type MenuCommand = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'start'
type Gait = 'quiet' | 'sprint'
type Held = Gait | 'heavy' | 'heal' | 'action' | 'forward' | 'backward' | 'left' | 'right' |
  'turn-left' | 'turn-right' | 'look-up' | 'look-down'
type Tapped = 'light' | 'heavy' | 'evade' | 'heal' | 'action' | 'next' | 'drop' | 'place' | 'reload'
export type PlayAction = Held | Tapped | 'map' | 'pause' | OfferChoice
type Hands = { onMenu(command: MenuCommand): void; onPause(): void; onMap(): void; onDevice(device: Device): void }

/** The order is fixed so that a number never changes meaning when a choice disappears. */
export const offerChoices: readonly OfferChoice[] = ['back-accusation', 'limited-account', 'ask-witness', 'walk-away']

const keys: Record<string, PlayAction> = {
  KeyW: 'forward', KeyS: 'backward', KeyA: 'left', KeyD: 'right',
  ArrowLeft: 'turn-left', ArrowRight: 'turn-right', ArrowUp: 'look-up', ArrowDown: 'look-down',
  KeyC: 'quiet', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyJ: 'light', KeyK: 'heavy', Space: 'evade',
  KeyH: 'heal', KeyE: 'action', KeyQ: 'next', KeyG: 'drop', KeyF: 'place', KeyR: 'reload', KeyM: 'map', Escape: 'pause', KeyP: 'pause',
  Digit1: 'back-accusation', Digit2: 'limited-account', Digit3: 'ask-witness', Digit4: 'walk-away',
}
const menuKeys: Record<string, MenuCommand> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Escape: 'back',
}
const padButtons: Record<number, PlayAction> = {
  0: 'action', 1: 'evade', 2: 'heal', 3: 'map', 4: 'sprint', 5: 'light', 6: 'quiet', 7: 'heavy',
  8: 'map', 9: 'pause', 10: 'sprint', 11: 'reload', 12: 'back-accusation', 13: 'walk-away', 14: 'limited-account', 15: 'ask-witness',
}
/** The directional pad answers an offer while one is open, and handles items otherwise. */
const padItems: Record<number, PlayAction> = { 12: 'place', 13: 'drop', 14: 'next', 15: 'next' }
const padMenu: Record<number, MenuCommand> = {
  0: 'confirm', 1: 'back', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right',
}
const tapped = new Set<string>(['light', 'heavy', 'evade', 'heal', 'action', 'next', 'drop', 'place', 'reload'])
const names: Record<string, Record<Device, string>> = {
  move: { keyboard: 'W A S D', gamepad: 'Left stick', touch: 'Left thumb' },
  look: { keyboard: 'Mouse or arrows', gamepad: 'Right stick', touch: 'Drag on the right' },
  quiet: { keyboard: 'C', gamepad: 'LT', touch: 'Quiet' },
  sprint: { keyboard: 'Shift', gamepad: 'LB', touch: 'Sprint' },
  light: { keyboard: 'Left click or J', gamepad: 'RB', touch: 'Strike' },
  heavy: { keyboard: 'Right click or K', gamepad: 'RT', touch: 'Heavy' },
  aim: { keyboard: 'Hold right click or K', gamepad: 'Hold RT', touch: 'Aim' },
  reload: { keyboard: 'R', gamepad: 'Right stick click', touch: 'Strike when empty' },
  evade: { keyboard: 'Space', gamepad: 'B', touch: 'Evade' },
  heal: { keyboard: 'H', gamepad: 'X', touch: 'Heal' },
  action: { keyboard: 'E', gamepad: 'A', touch: 'Blue button' },
  next: { keyboard: 'Q', gamepad: '← or →', touch: 'Tap an item' },
  drop: { keyboard: 'G', gamepad: '↓', touch: 'Put down' },
  place: { keyboard: 'F', gamepad: '↑', touch: 'Radio' },
  map: { keyboard: 'M', gamepad: 'Y', touch: 'Floor plan' },
  pause: { keyboard: 'Esc or P', gamepad: 'Start', touch: 'Pause' },
  skip: { keyboard: 'Esc', gamepad: 'B', touch: 'Skip' },
  'back-accusation': { keyboard: '1', gamepad: '↑', touch: '' },
  'limited-account': { keyboard: '2', gamepad: '←', touch: '' },
  'ask-witness': { keyboard: '3', gamepad: '→', touch: '' },
  'walk-away': { keyboard: '4', gamepad: '↓', touch: '' },
}
export const nameOf = (action: string, device: Device) => names[action]?.[device] ?? ''

const deadZone = 0.18
function shaped(horizontal: number, vertical: number): [number, number] {
  const length = Math.hypot(horizontal, vertical)
  if (length < deadZone) return [0, 0]
  const scale = Math.min(1, (length - deadZone) / (0.95 - deadZone)) / length
  return [horizontal * scale, vertical * scale]
}

export class Controls {
  device: Device = 'keyboard'
  mode: 'play' | 'menu' = 'menu'
  /** Whether an offer is waiting for an answer. */
  isChoosing = false
  yaw = 0
  pitch = 0
  /** How far the left thumb is pushed: right and forward are positive. */
  stick = { right: 0, forward: 0 }
  /** Each action keeps its sources, so letting go of a key cannot release a gamepad button. */
  #held = new Map<PlayAction, Set<string>>()
  #latched = new Set<Tapped>()
  #toggled = new Set<Gait>()
  #choice: OfferChoice | undefined
  #skipping = new Set<string>()
  #padBefore: boolean[] = []
  #padStick = { right: 0, forward: 0 }
  #padMenuAt = 0
  #padMenuWay: MenuCommand | undefined
  /** Clicks strike without a lock once the browser has refused one. */
  #isLockRefused = false
  #settings: () => Settings
  #hands: Hands

  constructor(settings: () => Settings, hands: Hands) {
    this.#settings = settings
    this.#hands = hands
  }

  listen(canvas: HTMLCanvasElement): () => void {
    const stop = new AbortController()
    const options: AddEventListenerOptions = { signal: stop.signal }
    window.addEventListener('keydown', event => this.#keyDown(event), options)
    window.addEventListener('keyup', event => {
      const action = keys[event.code]
      if (action) this.release(action, event.code)
      this.#skipping.delete(event.code)
    }, options)
    window.addEventListener('blur', () => {
      this.releaseAll()
      if (this.mode === 'play') this.#hands.onPause()
    }, options)
    document.addEventListener('pointerlockerror', () => (this.#isLockRefused = true), options)
    window.addEventListener('pointerdown', event => this.use(event.pointerType === 'touch' ? 'touch' : 'keyboard'), {
      ...options, capture: true,
    })
    canvas.addEventListener('mousedown', event => {
      if (this.mode !== 'play' || this.device === 'touch') return
      if (document.pointerLockElement !== canvas && !this.#isLockRefused) this.lock(canvas)
      else this.press(event.button === 2 ? 'heavy' : 'light', `mouse-${event.button}`)
    }, options)
    window.addEventListener('mouseup', event => {
      this.release('light', `mouse-${event.button}`)
      this.release('heavy', `mouse-${event.button}`)
    }, options)
    window.addEventListener('contextmenu', event => this.mode === 'play' && event.preventDefault(), options)
    // Browsers can report a big jump around the moment they lock the pointer.
    let looksFrom = Infinity
    window.addEventListener('mousemove', event => {
      if (this.mode !== 'play' || this.device === 'touch') return
      const isLocked = document.pointerLockElement === canvas
      if (isLocked ? event.timeStamp >= looksFrom : event.buttons) this.look(event.movementX, event.movementY, 0.0024)
    }, options)
    document.addEventListener('pointerlockchange', event => {
      looksFrom = document.pointerLockElement === canvas ? event.timeStamp + 200 : Infinity
      if (this.mode === 'play' && !document.pointerLockElement) this.#hands.onPause()
    }, options)
    return () => stop.abort()
  }

  /** The browser may refuse the lock. Dragging and the arrow keys still look around. */
  lock(canvas: HTMLCanvasElement) {
    if (this.device !== 'keyboard' || !canvas.requestPointerLock) return
    try {
      Promise.resolve(canvas.requestPointerLock()).catch(() => (this.#isLockRefused = true))
    } catch {
      this.#isLockRefused = true
    }
  }

  use(device: Device) {
    if (device === this.device) return
    this.device = device
    this.#hands.onDevice(device)
  }

  setMode(mode: 'play' | 'menu') {
    if (mode === this.mode) return
    this.mode = mode
    this.releaseAll()
    if (mode === 'menu' && document.pointerLockElement) document.exitPointerLock()
  }

  look(across: number, down: number, scale: number) {
    const amount = scale * this.#settings().sensitivity
    this.yaw -= across * amount
    this.pitch = Math.min(0.6, Math.max(-0.6, this.pitch - down * amount))
  }

  press(action: PlayAction, source: string) {
    if (this.mode !== 'play') return
    if (action === 'pause') return this.#hands.onPause()
    if (action === 'map') return this.#hands.onMap()
    if (offerChoices.includes(action as OfferChoice)) {
      this.#choice = action as OfferChoice
      return
    }
    if (tapped.has(action)) this.#latched.add(action as Tapped)
    if ((action === 'quiet' || action === 'sprint') && this.#settings().gaitButtons === 'tap') {
      const on = !this.#toggled.has(action)
      this.#toggled.clear()
      if (on) this.#toggled.add(action)
      return
    }
    const sources = this.#held.get(action) ?? new Set()
    this.#held.set(action, sources.add(source))
  }

  release(action: PlayAction, source: string) {
    const sources = this.#held.get(action)
    sources?.delete(source)
    if (!sources?.size) this.#held.delete(action)
  }

  releaseAll() {
    this.#held.clear()
    this.#latched.clear()
    this.#toggled.clear()
    this.#skipping.clear()
    this.#choice = undefined
    this.stick = { right: 0, forward: 0 }
    this.#padStick = { right: 0, forward: 0 }
  }

  isOn(action: Held): boolean {
    return this.#held.has(action) || this.#toggled.has(action as Gait)
  }

  get skipping() {
    return this.#skipping.size > 0
  }

  holdSkip(source: string, on: boolean) {
    if (on) this.#skipping.add(source)
    else this.#skipping.delete(source)
  }

  /** Read held looking once a frame. */
  update(seconds: number, now: number) {
    this.#pollGamepad(seconds, now)
    if (this.mode !== 'play') return
    const across = Number(this.isOn('turn-right')) - Number(this.isOn('turn-left'))
    const down = Number(this.isOn('look-down')) - Number(this.isOn('look-up'))
    if (across || down) this.look(across, down * 0.6, 2.2 * seconds)
  }

  /** The input for one tick. Taps are handed over once, however the frames fall. */
  take(): Input {
    const right = Number(this.isOn('right')) - Number(this.isOn('left')) + this.stick.right + this.#padStick.right
    const forward = Number(this.isOn('forward')) - Number(this.isOn('backward')) + this.stick.forward + this.#padStick.forward
    const move = toWorld(right, forward, this.yaw)
    if (!right && !forward) this.#toggled.delete('sprint')
    const look = toWorld(0, 1, this.yaw)
    const input: Input = {
      ...idleInput,
      move,
      look,
      ...(this.isOn('heavy') && { aim: look }),
      quiet: this.isOn('quiet'),
      sprint: this.isOn('sprint'),
      attack: this.#latched.has('light'),
      heavy: this.#latched.has('heavy'),
      evade: this.#latched.has('evade'),
      heal: this.isOn('heal') || this.#latched.has('heal'),
      action: this.isOn('action') || this.#latched.has('action'),
      next: this.#latched.has('next'),
      drop: this.#latched.has('drop'),
      place: this.#latched.has('place'),
      reload: this.#latched.has('reload'),
      ...(this.#choice && { choice: this.#choice }),
    }
    this.#latched.clear()
    this.#choice = undefined
    return input
  }

  #keyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    this.use('keyboard')
    if (this.mode === 'play') {
      const action = keys[event.code]
      if (!action) return
      event.preventDefault()
      if (!event.repeat) this.press(action, event.code)
      return
    }
    // A held key would otherwise press the button that the next screen focuses.
    if (event.repeat && (event.code === 'Enter' || event.code === 'Space')) return event.preventDefault()
    const command = menuKeys[event.code]
    if (!command) return
    const isRange = event.target instanceof HTMLInputElement && event.target.type === 'range'
    if (isRange && (command === 'left' || command === 'right') && event.code.startsWith('Arrow')) return
    event.preventDefault()
    if (command === 'back') {
      if (event.repeat) return
      this.#skipping.add(event.code)
    }
    this.#hands.onMenu(command)
  }

  #pollGamepad(seconds: number, now: number) {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : []
    const pad = [...pads].find(each => each?.connected)
    if (!pad) {
      if (this.#padBefore.length) {
        this.releaseAll()
        if (this.mode === 'play' && this.device === 'gamepad') this.#hands.onPause()
      }
      this.#padBefore = []
      return
    }
    const buttons = pad.buttons.map(button => button.pressed || button.value > 0.4)
    const [moveRight, moveBack] = shaped(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
    const [lookRight, lookDown] = shaped(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
    if (buttons.some((down, index) => down && !this.#padBefore[index]) || moveRight || moveBack || lookRight || lookDown)
      this.use('gamepad')
    // Copied first, because a press can change the mode while this loop runs.
    const before = this.#padBefore
    this.#padBefore = buttons
    const { mode } = this
    buttons.forEach((down, index) => {
      if (down === !!before[index]) return
      const source = `pad-${index}`
      if (mode === 'play') {
        const action = (!this.isChoosing && padItems[index]) || padButtons[index]
        if (action && down) this.press(action, source)
        else if (action) this.release(action, source)
        return
      }
      const command = padMenu[index]
      if (command === 'back') this.holdSkip(source, down)
      if (command && down) this.#hands.onMenu(command)
    })
    if (this.mode === 'play') {
      this.#padStick = { right: moveRight, forward: -moveBack }
      if (lookRight || lookDown) this.look(lookRight, lookDown * 0.7, 2.6 * seconds)
      return
    }
    const way: MenuCommand | undefined =
      Math.max(Math.abs(moveRight), Math.abs(moveBack)) < 0.5 ? undefined
      : Math.abs(moveRight) > Math.abs(moveBack) ? (moveRight > 0 ? 'right' : 'left')
      : moveBack > 0 ? 'down' : 'up'
    if (way && (way !== this.#padMenuWay || now >= this.#padMenuAt)) {
      this.#padMenuAt = now + (way === this.#padMenuWay ? 160 : 420)
      this.#hands.onMenu(way)
    }
    this.#padMenuWay = way
  }
}

/** Yaw zero looks along +Z, where the right hand points along -X. */
export function toWorld(right: number, forward: number, yaw: number): Point {
  const scale = 1 / Math.max(1, Math.hypot(right, forward))
  return {
    x: (Math.sin(yaw) * forward - Math.cos(yaw) * right) * scale,
    z: (Math.cos(yaw) * forward + Math.sin(yaw) * right) * scale,
  }
}

import type { MenuCommand } from './controls.ts'

const focusable = 'button:not(:disabled), input:not(:disabled), [tabindex="0"]'

/** The topmost menu is the last one on the page. */
function menuItems(): HTMLElement[] {
  const menu = [...document.querySelectorAll<HTMLElement>('[data-menu]')].at(-1)
  return menu ? [...menu.querySelectorAll<HTMLElement>(focusable)].filter(item => item.offsetParent !== null) : []
}

const middle = (item: Element) => {
  const box = item.getBoundingClientRect()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Move focus or press what has it, for arrow keys and gamepads. */
export function steerMenu(command: MenuCommand) {
  const items = menuItems()
  const current = items.find(item => item === document.activeElement)
  if (!current) return items[0]?.focus()
  if (command === 'confirm') return current.click()
  if (command === 'back' || command === 'start') return
  if (current instanceof HTMLInputElement && current.type === 'range' && (command === 'left' || command === 'right')) {
    if (command === 'left') current.stepDown()
    else current.stepUp()
    current.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  const from = middle(current)
  const isAcross = command === 'left' || command === 'right'
  const way = command === 'right' || command === 'down' ? 1 : -1
  const best = items
    .filter(item => item !== current)
    .map(item => {
      const to = middle(item)
      const along = (isAcross ? to.x - from.x : to.y - from.y) * way
      const aside = Math.abs(isAcross ? to.y - from.y : to.x - from.x)
      return { item, along, score: along + aside * (isAcross ? 4 : 0.4) }
    })
    .filter(({ along }) => along > 4)
    .toSorted((left, right) => left.score - right.score)[0]
  const target = best?.item ?? (isAcross ? undefined : items.at(way > 0 ? 0 : -1))
  target?.focus()
  target?.scrollIntoView({ block: 'nearest' })
}

/** Give a new screen or step its starting focus. */
export const takeFocus = (item: HTMLElement) => item.focus({ preventScroll: true })

/** For a screen that comes up by itself, so that a key pressed for the moment before cannot press its button. */
export const takeFocusSoon = (item: HTMLElement) => {
  const timer = setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body || document.activeElement.tagName === 'CANVAS') takeFocus(item)
  }, 700)
  return () => clearTimeout(timer)
}

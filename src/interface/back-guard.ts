type Page = Pick<History, 'state' | 'pushState'>

/**
 * Going back by a swipe or a button would drop the round. An extra step in the history takes the first one.
 * `onBack` says whether the player is still busy, which puts the step back at once.
 */
export function guardBack(history: Page, target: EventTarget, onBack: () => boolean, signal: AbortSignal): () => void {
  const hold = () => {
    if (!history.state?.isInRound) history.pushState({ isInRound: true }, '')
  }
  target.addEventListener('popstate', () => {
    if (onBack()) hold()
  }, { signal })
  return hold
}

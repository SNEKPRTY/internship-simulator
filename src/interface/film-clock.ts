/** Call once a frame with the seconds that passed. A hidden page stands still. */
export function everyFrame(draw: (seconds: number) => void): () => void {
  let before = performance.now()
  let request = requestAnimationFrame(function frame(now) {
    request = requestAnimationFrame(frame)
    const seconds = Math.min(0.25, Math.max(0, (now - before) / 1000))
    before = now
    if (!document.hidden) draw(seconds)
  })
  return () => cancelAnimationFrame(request)
}

import { startTransition, useEffect, useState } from 'react'

/**
 * False for the component's first frame in the browser, then true. Render the heavy part of a screen behind it, so that
 * part is styled and laid out in its own short task instead of one long task with the rest. Without a document (server
 * render) it is true at once, so the full content is in the markup. Pass another stage's result as `start` to chain.
 */
export function useAfterFirstPaint(start = true): boolean {
  const [painted, setPainted] = useState(() => typeof document === 'undefined')
  useEffect(() => {
    if (painted || !start) return
    let timer = 0
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => startTransition(() => setPainted(true))) })
    return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
  }, [painted, start])
  return painted
}

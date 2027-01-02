import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Layouts change at Tailwind's `lg` breakpoint; below it the phone heights are the closer estimate. */
const DESKTOP_QUERY = '(min-width: 1024px)'

/** Skips rendering of `el` until the next frame has been painted. Returns a function that ends the wait at once. */
export function holdUntilPainted(el: HTMLElement, win: Window = window): () => void {
  let timer: number | undefined
  const release = () => { el.style.contentVisibility = 'auto' }
  el.style.contentVisibility = 'hidden'
  // A timer set inside an animation frame runs in its own task, after that frame's layout and paint.
  const frame = win.requestAnimationFrame(() => { timer = win.setTimeout(release, 0) })
  return () => {
    win.cancelAnimationFrame(frame)
    if (timer !== undefined) win.clearTimeout(timer)
    release()
  }
}

/**
 * Below the hero the landing is about 23 more phone screens tall, and computing style and layout for all of it on load
 * was the largest part of its blocking time. A block wrapped here is skipped for style, layout and paint until it nears
 * the viewport (`content-visibility: auto`). `phone` and `desktop` are the block's measured heights at 390 and 1440 px,
 * used as its placeholder size until it has rendered once; after that the browser keeps the real height (`auto`).
 *
 * Containment clips paint to the block and anchors fixed-position descendants to it, so only wrap blocks that draw
 * inside their own box and open no fixed overlay. In-page jumps must re-align once they stop (see scrollToSection).
 * A missing or invalid estimate renders the block normally.
 *
 * "Near" is generous: browsers start rendering well before the block is on screen, so on a phone the block under the
 * first two screens was laid out a second time inside the page's very first frame, in one long task. It is therefore
 * held back until that frame has been painted, and then left to `auto`. Only its rendering waits: the content is in the
 * document and its placeholder height is reserved from the start, so links into it and the scroll length are unaffected.
 */
export function RenderWhenNear({ phone, desktop, children }: { phone: number; desktop: number; children: ReactNode }) {
  const block = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = block.current
    return el ? holdUntilPainted(el) : undefined
  }, [])
  const wide = typeof window !== 'undefined' && window.matchMedia?.(DESKTOP_QUERY).matches === true
  const estimate = wide ? desktop : phone
  if (!Number.isFinite(estimate) || estimate <= 0) return <>{children}</>
  return <div ref={block} style={{ contentVisibility: 'auto', containIntrinsicSize: `auto ${Math.round(estimate)}px` }}>{children}</div>
}

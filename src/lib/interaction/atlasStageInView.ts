// Whether an atlas stage is on screen right now, so floating chrome (the Assistive Touch button) can step aside.
//
// On a phone the floating button sits over the stage's own controls (layer chips, sheet handle). Hiding it for the
// whole route is wrong: /tubuh carries the atlas at the top and the numbers page below it. So the stage reports
// whether it intersects the viewport, and the button hides only while it does.

import { useEffect, useSyncExternalStore, type RefObject } from 'react'

let visibleStages = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function getSnapshot(): boolean {
  return visibleStages > 0
}

/** True while at least one atlas stage intersects the viewport. */
export function useAtlasStageInView(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

/** Reports the referenced stage as in view while any part of it intersects the viewport. */
export function useReportAtlasStageInView(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    let counted = false
    const set = (inView: boolean) => {
      if (inView === counted) return
      counted = inView
      visibleStages += inView ? 1 : -1
      emit()
    }
    const observer = new IntersectionObserver((entries) => set(entries.some((e) => e.isIntersecting)))
    observer.observe(node)
    return () => {
      observer.disconnect()
      set(false)
    }
  }, [ref])
}

import { useEffect, useRef } from 'react'

const CANDIDATES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]'

/** Everything Tab can reach inside `root`, in document order. A radio group counts once, as it does for the browser. */
export function tabStops(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CANDIDATES)).filter((el) => {
    // :disabled also covers inherited fieldset disabling, except the first legend.
    if (el.matches(':disabled') || el.tabIndex < 0 || el.getClientRects().length === 0 || el.closest('[inert]')) return false
    if (getComputedStyle(el).visibility === 'hidden') return false
    if (el instanceof HTMLInputElement && el.type === 'radio' && el.name && !el.checked) {
      return !root.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`)
    }
    return true
  })
}

// Open modals, oldest first. Only the last one reacts to Tab and Escape, so a dialog opened from a dialog closes alone.
const openModals: HTMLElement[] = []

/**
 * Keyboard behaviour every modal owes its user (WAI-ARIA dialog pattern): focus moves in when it opens, Tab stays
 * inside while it is open, and focus returns to the control that opened it. Put the returned ref on the
 * `role="dialog"` element. Pass `onEscape` unless the dialog already closes itself on Escape.
 */
export function useModalFocus<T extends HTMLElement = HTMLDivElement>(open: boolean, onEscape?: () => void) {
  const ref = useRef<T>(null)
  const escape = useRef(onEscape)
  useEffect(() => { escape.current = onEscape })

  // Read while rendering: by the time an effect runs, an autofocused field inside the dialog already holds the focus.
  const opener = useRef<Element | null>(null)
  const wasOpen = useRef(false)
  if (open !== wasOpen.current) {
    wasOpen.current = open
    if (open && typeof document !== 'undefined') opener.current = document.activeElement
  }

  useEffect(() => {
    const root = ref.current
    if (!open || !root) return
    openModals.push(root)
    if (!root.contains(document.activeElement)) {
      // The dialog itself, not its first field: a screen reader announces the title and a phone keeps its keyboard down.
      if (!root.hasAttribute('tabindex')) root.tabIndex = -1
      root.style.outline = 'none'
      root.focus({ preventScroll: true })
    }

    const onKey = (e: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== root) return
      if (e.key === 'Escape') { escape.current?.(); return }
      if (e.key !== 'Tab') return
      const active = document.activeElement
      // A menu this dialog opened may live elsewhere in the page (portal). Leave it alone.
      if (active && active !== document.body && !root.contains(active)) return
      const stops = tabStops(root)
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1]
      if (stops.length && active !== edge && active !== root && active !== document.body) return
      e.preventDefault()
      ;(e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus()
    }
    document.addEventListener('keydown', onKey)

    return () => {
      document.removeEventListener('keydown', onKey)
      openModals.splice(openModals.indexOf(root), 1)
      const active = document.activeElement
      // If closing it already sent the reader somewhere else (a new page, another field), stay there.
      const orphaned = !active || active === document.body || root.contains(active)
      if (orphaned && opener.current instanceof HTMLElement && opener.current.isConnected) {
        opener.current.focus({ preventScroll: true })
      }
    }
  }, [open])

  return ref
}

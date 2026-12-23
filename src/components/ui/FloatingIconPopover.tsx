import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { renderClientPortal } from './clientPortal'

interface FloatingIconPopoverProps {
  open: boolean
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  title: string
  badge?: string
  align?: 'left' | 'right'
  desktopWidth?: number
  role?: 'note' | 'dialog'
  children: ReactNode
}

/**
 * Shared accessible popover for compact icon disclosures (shield/guide/info).
 * Renders via Portal into document.body so parent inline-block triggers (28px)
 * and `<main>` readability clamps never crush copy into vertical 1-letter strips.
 * Uses a clean bottom notice on mobile (<640px) and viewport-clamped popover on desktop.
 */
export function FloatingIconPopover({
  open,
  onClose,
  anchorRef,
  title,
  badge,
  align,
  desktopWidth = 336,
  role = 'dialog',
  children,
}: FloatingIconPopoverProps) {
  const [coords, setCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 80,
    left: 16,
    isMobile: false,
  })

  useEffect(() => {
    if (!open) return

    const update = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const isMobile = vw < 640
      const el = anchorRef.current
      if (isMobile || !el) {
        setCoords({ top: 80, left: 12, isMobile: true })
        return
      }
      const rect = el.getBoundingClientRect()
      const width = Math.min(desktopWidth, vw - 24)
      // Align left edge to anchor, or flip leftward when anchor sits on the right half (or align === 'right').
      const preferRightAlign = align ? align === 'right' : rect.left > vw / 2
      const rawLeft = preferRightAlign ? rect.right - width : rect.left
      const left = Math.max(12, Math.min(rawLeft, vw - width - 12))
      const preferUp = rect.bottom + 180 > vh && rect.top > 200
      const top = preferUp ? Math.max(12, rect.top - 160) : Math.min(rect.bottom + 8, vh - 120)
      setCoords({ top, left, isMobile: false })
    }

    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, anchorRef, desktopWidth, align])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  return renderClientPortal(
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="fixed inset-0 z-[260]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {/* Subtle dimmer on mobile so bottom sheet stands out cleanly */}
      {coords.isMobile && <div className="fixed inset-0 bg-black/25 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />}

      <div
        role={role}
        aria-label={title}
        style={
          coords.isMobile
            ? { maxWidth: 'none', overflowWrap: 'normal' }
            : {
                top: coords.top,
                left: coords.left,
                width: Math.min(desktopWidth, typeof window !== 'undefined' ? window.innerWidth - 24 : desktopWidth),
                maxWidth: 'none',
                overflowWrap: 'normal',
              }
        }
        className={
          coords.isMobile
            ? 'fixed inset-x-3 bottom-[max(84px,calc(env(safe-area-inset-bottom)+72px))] z-[261] rounded-2xl border border-black/10 bg-white/96 p-4 text-left text-slate-900 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0d1117]/96 dark:text-slate-100'
            : 'fixed z-[261] rounded-2xl border border-black/10 bg-white/96 p-3.5 text-left text-slate-900 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0d1117]/96 dark:text-slate-100'
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</span>
            {badge && (
              <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300">
                {badge}
              </span>
            )}
          </div>
          <button
            type="button"
            data-pmd-native="true"
            data-touch-compact="true"
            onClick={onClose}
            aria-label={`Close ${title}`}
            style={{ width: 26, height: 26, minWidth: 26, minHeight: 26 }}
            className="grid shrink-0 cursor-pointer place-items-center rounded-full border border-black/10 bg-slate-100 text-[11px] font-bold text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 dark:border-white/15 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

import { useState, useRef, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAdaptive } from './useAdaptive'

export interface AdaptiveTooltipProps {
  content: ReactNode
  title?: string
  children: ReactNode
  className?: string
}

export function AdaptiveTooltip({
  content,
  title,
  children,
  className = '',
}: AdaptiveTooltipProps) {
  const { isDesktop } = useAdaptive()
  const [buka, setBuka] = useState(false)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const reduceMotion = useReducedMotion()

  const updatePos = () => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setCoords({
      top: rect.bottom + 8,
      left: Math.max(12, Math.min(rect.left + rect.width / 2 - 120, window.innerWidth - 260)),
    })
  }

  useEffect(() => {
    if (!buka) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBuka(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [buka])

  // ── DESKTOP: Hover & Focus Floating Tooltip ────────────────────────
  if (isDesktop) {
    return (
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={() => { updatePos(); setBuka(true) }}
        onMouseLeave={() => setBuka(false)}
        onFocus={() => { updatePos(); setBuka(true) }}
        onBlur={() => setBuka(false)}
        className={`relative inline-flex cursor-help items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 rounded ${className}`}
      >
        {children}
        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatePresence>
              {buka && (
                <motion.span
                  role="tooltip"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.97 }}
                  animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
                  className="dark pointer-events-none fixed z-[130] max-w-xs rounded-xl border border-white/12 bg-neutral-900/95 px-3 py-2 text-[11px] font-medium leading-relaxed text-white shadow-xl backdrop-blur-md"
                >
                  {title && <strong className="mb-0.5 block font-semibold text-emerald-300">{title}</strong>}
                  {content}
                </motion.span>
              )}
            </AnimatePresence>,
            document.body
          )}
      </span>
    )
  }

  // ── MOBILE: Tap Popover / iOS Mini Info Sheet ──────────────────────
  return (
    <>
      <span
        ref={triggerRef}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation()
          setBuka((prev) => !prev)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setBuka((prev) => !prev)
          }
        }}
        className={`inline-flex cursor-pointer items-center active:scale-95 ${className}`}
        aria-haspopup="dialog"
        aria-expanded={buka}
      >
        {children}
      </span>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {buka && (
              <div
                role="dialog"
                aria-modal="true"
                data-pmd-unclamped="true"
                data-pmd-liquid="off"
                className="fixed inset-0 z-[130] flex items-end justify-center p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setBuka(false)}
                  className="fixed inset-0 bg-black/40 backdrop-blur-[4px]"
                  aria-hidden="true"
                />
                <motion.div
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
                  animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
                  transition={
                    reduceMotion ? { duration: 0.14 } : { type: 'spring', bounce: 0, duration: 0.3 }
                  }
                  className="pmd-surface-card relative z-10 w-full max-w-sm p-5"
                  style={{ borderRadius: '24px', boxShadow: 'var(--shadow-sheet)' }}
                >
                  <div
                    className="flex items-center justify-between gap-3 pb-3"
                    style={{ borderBottom: '1px solid var(--separator)' }}
                  >
                    <span className="pmd-type-title text-sm font-semibold">
                      {title || 'Penjelasan Informasi Medis'}
                    </span>
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => setBuka(false)}
                      className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full"
                      style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}
                      aria-label="Tutup info"
                    >
                      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                        <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                  <div className="pmd-type-body mt-3 text-xs leading-relaxed">{content}</div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  )
}

import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useAdaptive } from './useAdaptive'

export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface AdaptiveToastItem {
  id: string
  message: string
  title?: string
  tone?: ToastTone
  durationMs?: number
}

export interface AdaptiveToastProps {
  toasts: AdaptiveToastItem[]
  onDismiss: (id: string) => void
}

const TONE_META: Record<ToastTone, { surface: string; accent: string; icon: ReactNode }> = {
  info: {
    surface: 'dark bg-neutral-900/95 text-white border-white/12',
    accent: 'text-sky-300',
    icon: (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M10 9v4.5M10 6.5h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  success: {
    surface: 'dark bg-emerald-950/95 text-white border-emerald-400/25',
    accent: 'text-emerald-300',
    icon: (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M6.8 10.2 9 12.4 13.4 7.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  warning: {
    surface: 'dark bg-amber-950/95 text-white border-amber-400/30',
    accent: 'text-amber-300',
    icon: (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M10 3.2 17.5 16.2H2.5L10 3.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M10 8v3.6M10 14h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  error: {
    surface: 'dark bg-rose-950/95 text-white border-rose-400/30',
    accent: 'text-rose-300',
    icon: (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M7.5 7.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
}

export function AdaptiveToast({ toasts, onDismiss }: AdaptiveToastProps) {
  const { isDesktop } = useAdaptive()
  const reduceMotion = useReducedMotion()

  if (typeof document === 'undefined') return null

  // ── DESKTOP: Top-Right macOS Notification Stack ────────────────────
  if (isDesktop) {
    return createPortal(
      <div
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className="pointer-events-none fixed top-20 right-6 z-[140] flex w-full max-w-sm flex-col gap-2.5"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const meta = TONE_META[t.tone || 'info']
            return (
              <motion.div
                key={t.id}
                role="alert"
                layout={!reduceMotion}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.96 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 20, scale: 0.96 }}
                transition={
                  reduceMotion ? { duration: 0.14 } : { type: 'spring', bounce: 0, duration: 0.3 }
                }
                className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-2xl backdrop-blur-xl ${meta.surface}`}
              >
                <span className={`mt-0.5 shrink-0 ${meta.accent}`}>{meta.icon}</span>
                <div className="min-w-0 flex-1">
                  {t.title && <h6 className="text-xs font-semibold text-white">{t.title}</h6>}
                  <p className="mt-0.5 text-xs leading-relaxed text-white/85">{t.message}</p>
                </div>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => onDismiss(t.id)}
                  className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                  aria-label="Tutup notifikasi"
                >
                  <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>,
      document.body
    )
  }

  // ── MOBILE: iOS Dynamic-Island-Style Top Floating Pill ─────────────
  return createPortal(
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pointer-events-none fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] z-[140] flex flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const meta = TONE_META[t.tone || 'info']
          return (
            <motion.div
              key={t.id}
              role="alert"
              layout={!reduceMotion}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.96 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.96 }}
              transition={
                reduceMotion ? { duration: 0.14 } : { type: 'spring', bounce: 0, duration: 0.3 }
              }
              onClick={() => onDismiss(t.id)}
              className={`pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-xl active:scale-[0.98] ${meta.surface}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`shrink-0 ${meta.accent}`}>{meta.icon}</span>
                <div className="min-w-0">
                  {t.title && <h6 className="truncate text-xs font-semibold text-white">{t.title}</h6>}
                  <p className="truncate text-xs text-white/85">{t.message}</p>
                </div>
              </div>
              <span className="shrink-0 select-none text-white/60" aria-hidden="true">
                <svg width="11" height="11" viewBox="0 0 14 14" fill="none">
                  <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </span>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>,
    document.body
  )
}

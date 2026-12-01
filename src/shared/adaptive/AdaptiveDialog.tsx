import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion'
import { useAdaptive } from './useAdaptive'

export interface AdaptiveDialogProps {
  isOpen: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  className?: string
  ariaLabel?: string
}

const MAX_WIDTH_MAP = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
}

export function AdaptiveDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'lg',
  className = '',
  ariaLabel,
}: AdaptiveDialogProps) {
  const { isDesktop } = useAdaptive()
  const contentRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  // Escape key listener untuk desktop & keyboard accessibility
  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Cegah scroll di background body saat dialog terbuka
  useEffect(() => {
    if (!isOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen])

  if (typeof document === 'undefined') return null

  const handleSheetDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    // Apple momentum threshold: dismiss when dragged past 90px or flicked downwards
    if (info.offset.y > 90 || info.velocity.y > 420) {
      onClose()
    }
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel || (typeof title === 'string' ? title : isDesktop ? 'Dialog' : 'Lembar Bawah')}
          data-pmd-unclamped="true"
          data-pmd-liquid="off"
          className={
            isDesktop
              ? 'fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6'
              : 'fixed inset-0 z-[120] flex flex-col justify-end'
          }
        >
          {/* Dimming scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.2 }}
            className="fixed inset-0 bg-black/45 backdrop-blur-[6px]"
            onClick={onClose}
            aria-hidden="true"
          />

          {isDesktop ? (
            /* ── DESKTOP VIEW: CENTERED MACOS MODAL DIALOG ── */
            <motion.div
              ref={contentRef}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
              transition={
                reduceMotion
                  ? { duration: 0.14 }
                  : { type: 'spring', bounce: 0, duration: 0.34 }
              }
              className={`pmd-surface-card relative z-10 flex max-h-[90vh] w-full ${MAX_WIDTH_MAP[maxWidth]} flex-col overflow-hidden ${className}`}
              style={{ borderRadius: '24px', boxShadow: 'var(--shadow-sheet)' }}
            >
              {(title || subtitle) && (
                <div
                  className="flex items-center justify-between gap-3 px-6 py-4"
                  style={{ borderBottom: '1px solid var(--separator)' }}
                >
                  <div className="min-w-0 flex-1">
                    {title && <h3 className="pmd-type-title text-base font-semibold">{title}</h3>}
                    {subtitle && (
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={onClose}
                    className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}
                    aria-label="Tutup Dialog"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-6 py-5 text-sm">{children}</div>

              {footer && (
                <div
                  className="flex items-center justify-end gap-2.5 px-6 py-3.5"
                  style={{
                    borderTop: '1px solid var(--separator)',
                    backgroundColor: 'var(--surface-secondary)',
                  }}
                >
                  {footer}
                </div>
              )}
            </motion.div>
          ) : (
            /* ── MOBILE VIEW: IOS INTERRUPTIBLE BOTTOM SHEET ── */
            <motion.div
              ref={contentRef}
              initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
              animate={reduceMotion ? { opacity: 1 } : { y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { y: '100%' }}
              transition={
                reduceMotion
                  ? { duration: 0.16 }
                  : { type: 'spring', bounce: 0.04, duration: 0.36 }
              }
              drag={reduceMotion ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.45 }}
              onDragEnd={handleSheetDragEnd}
              className={`pmd-surface-card relative z-10 flex max-h-[88vh] w-full flex-col overflow-hidden ${className}`}
              style={{
                borderRadius: 'var(--radius-sheet) var(--radius-sheet) 0 0',
                borderBottomWidth: 0,
                boxShadow: 'var(--shadow-sheet)',
              }}
            >
              {/* Drag handle */}
              <div className="flex w-full cursor-grab justify-center pt-2.5 pb-1 active:cursor-grabbing" onClick={onClose}>
                <span
                  className="h-1 w-10 rounded-full"
                  style={{ backgroundColor: 'var(--separator-strong)' }}
                />
              </div>

              {(title || subtitle) && (
                <div
                  className="flex items-center justify-between gap-3 px-5 py-3"
                  style={{ borderBottom: '1px solid var(--separator)' }}
                >
                  <div className="min-w-0 flex-1">
                    {title && <h3 className="pmd-type-title text-[15px] font-semibold">{title}</h3>}
                    {subtitle && (
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={onClose}
                    className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full"
                    style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}
                    aria-label="Tutup"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-5 py-4 text-sm">{children}</div>

              {footer && (
                <div
                  className="px-5 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
                  style={{
                    borderTop: '1px solid var(--separator)',
                    backgroundColor: 'var(--surface-secondary)',
                  }}
                >
                  {footer}
                </div>
              )}
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
}

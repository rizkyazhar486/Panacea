import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAdaptive } from './useAdaptive'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

export interface AdaptiveDialogProps {
  isOpen: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | 'full'
  darkSurface?: boolean
  contentClassName?: string
  className?: string
  ariaLabel?: string
}

const MAX_WIDTH_MAP = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  '3xl': 'sm:max-w-3xl',
  '4xl': 'sm:max-w-4xl',
  '5xl': 'sm:max-w-5xl',
  full: 'sm:max-w-[96vw]',
}

const MAX_WIDTH_STYLE: Record<NonNullable<AdaptiveDialogProps['maxWidth']>, string> = {
  sm: 'min(94vw, 24rem)',
  md: 'min(94vw, 28rem)',
  lg: 'min(94vw, 32rem)',
  xl: 'min(94vw, 36rem)',
  '2xl': 'min(94vw, 42rem)',
  '3xl': 'min(94vw, 48rem)',
  '4xl': 'min(94vw, 56rem)',
  '5xl': 'min(92vw, 70rem)',
  full: 'min(96vw, 84rem)',
}

export function AdaptiveDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'lg',
  darkSurface = false,
  contentClassName,
  className = '',
  ariaLabel,
}: AdaptiveDialogProps) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { isDesktop } = useAdaptive()
  const contentRef = useRef<HTMLDivElement>(null)
  const dragStartY = useRef<number | null>(null)
  const dragStartTime = useRef<number>(0)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)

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
      setDragY(0)
      setDragging(false)
    }
  }, [isOpen])

  if (!isOpen || typeof document === 'undefined') return null

  const onHandlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartY.current = e.clientY
    dragStartTime.current = performance.now()
    setDragging(true)
  }

  const onHandlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return
    const delta = e.clientY - dragStartY.current
    // 1:1 downward tracking with subtle upward rubber-band resistance
    setDragY(delta >= 0 ? delta : delta * 0.12)
  }

  const onHandlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return
    const delta = e.clientY - dragStartY.current
    const elapsedMs = Math.max(1, performance.now() - dragStartTime.current)
    const velocityPxPerSec = (delta / elapsedMs) * 1000
    dragStartY.current = null
    setDragging(false)
    if (delta > 90 || velocityPxPerSec > 420) {
      setDragY(0)
      onClose()
    } else {
      setDragY(0)
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || (typeof title === 'string' ? title : isDesktop ? 'Dialog' : 'Lembar Bawah')}
      data-adaptive-dialog="true"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className={
        isDesktop
          ? `fixed inset-0 z-[220] flex items-center justify-center ${maxWidth === 'full' ? 'p-2 sm:p-3' : 'p-4 sm:p-6'}`
          : 'fixed inset-0 z-[220] flex flex-col justify-end'
      }
    >
      {/* Dimming scrim */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[6px] transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {isDesktop ? (
        /* ── DESKTOP VIEW: CENTERED MACOS MODAL DIALOG ── */
        <div
          ref={contentRef}
          className={`${darkSurface ? 'dark ' : 'pmd-surface-card '}menu-turun relative z-10 flex ${maxWidth === 'full' ? 'max-h-[96vh]' : 'max-h-[92vh]'} w-full ${MAX_WIDTH_MAP[maxWidth]} flex-col overflow-hidden ${className}`}
          style={{
            borderRadius: '24px',
            boxShadow: 'var(--shadow-sheet)',
            maxWidth: MAX_WIDTH_STYLE[maxWidth],
            ...(darkSurface
              ? {
                  backgroundColor: '#090d14',
                  color: '#f8fafc',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }
              : {}),
          }}
        >
          {(title || subtitle) && (
            <div
              className={`flex items-center justify-between gap-3 px-6 ${darkSurface ? 'py-3' : 'py-3.5'}`}
              style={{ borderBottom: darkSurface ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid var(--separator)' }}
            >
              <div className="min-w-0 flex-1">
                {title && <h3 className={`pmd-type-title text-base font-semibold ${darkSurface ? 'text-white' : ''}`}>{title}</h3>}
                {subtitle && (
                  <p className="mt-0.5 text-xs" style={{ color: darkSurface ? 'rgba(203, 213, 225, 0.78)' : 'var(--text-tertiary)' }}>
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                data-pmd-native="true"
                onClick={onClose}
                className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                style={
                  darkSurface
                    ? { backgroundColor: 'rgba(255, 255, 255, 0.1)', color: '#e2e8f0' }
                    : { backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }
                }
                aria-label={tr('Close dialog')}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          )}

          <div className={contentClassName ?? 'flex-1 overflow-y-auto px-6 py-5 text-sm'}>{children}</div>

          {footer && (
            <div
              className="flex items-center justify-end gap-2.5 px-6 py-3.5"
              style={{
                borderTop: darkSurface ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid var(--separator)',
                backgroundColor: darkSurface ? 'rgba(255, 255, 255, 0.04)' : 'var(--surface-secondary)',
              }}
            >
              {footer}
            </div>
          )}
        </div>
      ) : (
        /* ── MOBILE VIEW: IOS INTERRUPTIBLE BOTTOM SHEET (ZERO-DEP POINTER DRAG) ── */
        <div
          ref={contentRef}
          className={`${darkSurface ? 'dark ' : 'pmd-surface-card '}relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden ${className}`}
          style={{
            borderRadius: 'var(--radius-sheet) var(--radius-sheet) 0 0',
            borderBottomWidth: 0,
            boxShadow: 'var(--shadow-sheet)',
            ...(darkSurface
              ? {
                  backgroundColor: '#090d14',
                  color: '#f8fafc',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }
              : {}),
            transform: dragY !== 0 ? `translateY(${dragY}px)` : undefined,
            transition: dragging ? 'none' : 'transform 280ms var(--ease-apple)',
            animation: 'geser-ke-atas 0.28s var(--ease-apple)',
          }}
        >
          {/* 1:1 Pointer-Event Drag Handle */}
          <div
            className="flex w-full touch-none cursor-grab justify-center pt-2.5 pb-1 active:cursor-grabbing"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
          >
            <span
              className="h-1 w-10 rounded-full"
              style={{ backgroundColor: darkSurface ? 'rgba(255, 255, 255, 0.25)' : 'var(--separator-strong)' }}
            />
          </div>

          {(title || subtitle) && (
            <div
              className="flex items-center justify-between gap-3 px-5 py-3"
              style={{ borderBottom: darkSurface ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid var(--separator)' }}
            >
              <div className="min-w-0 flex-1">
                {title && <h3 className={`pmd-type-title text-[15px] font-semibold ${darkSurface ? 'text-white' : ''}`}>{title}</h3>}
                {subtitle && (
                  <p className="mt-0.5 text-xs" style={{ color: darkSurface ? 'rgba(203, 213, 225, 0.78)' : 'var(--text-tertiary)' }}>
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                data-pmd-native="true"
                onClick={onClose}
                className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full"
                style={
                  darkSurface
                    ? { backgroundColor: 'rgba(255, 255, 255, 0.1)', color: '#e2e8f0' }
                    : { backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }
                }
                aria-label={tr('Close')}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          )}

          <div className={contentClassName ?? 'flex-1 overflow-y-auto px-5 py-4 text-sm'}>{children}</div>

          {footer && (
            <div
              className="px-5 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
              style={{
                borderTop: darkSurface ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid var(--separator)',
                backgroundColor: darkSurface ? 'rgba(255, 255, 255, 0.04)' : 'var(--surface-secondary)',
              }}
            >
              {footer}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  )
}

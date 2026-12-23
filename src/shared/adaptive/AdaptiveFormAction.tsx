import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAdaptive } from './useAdaptive'

export interface AdaptiveFormActionProps {
  primaryLabel: string
  onPrimaryClick: () => void
  isSubmitting?: boolean
  disabled?: boolean
  secondaryLabel?: string
  onSecondaryClick?: () => void
  statusText?: string
  shortcutHint?: string
  children?: ReactNode
  className?: string
}

export function AdaptiveFormAction({
  primaryLabel,
  onPrimaryClick,
  isSubmitting = false,
  disabled = false,
  secondaryLabel,
  onSecondaryClick,
  statusText,
  shortcutHint = '⌘S',
  children,
  className = '',
}: AdaptiveFormActionProps) {
  const { isDesktop } = useAdaptive()

  // ── DESKTOP: Inline Form Action / Header Bar Actions ───────────────
  if (isDesktop) {
    return (
      <div
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`flex items-center justify-between gap-4 pt-4 ${className}`}
        style={{ borderTop: '1px solid var(--separator)' }}
      >
        <div className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
          {statusText && <span>{statusText}</span>}
          {children}
        </div>

        <div className="flex items-center gap-2.5">
          {secondaryLabel && (
            <button
              type="button"
              data-pmd-native="true"
              disabled={isSubmitting}
              onClick={onSecondaryClick}
              className="pmd-btn-secondary min-h-[38px] cursor-pointer rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              {secondaryLabel}
            </button>
          )}

          <button
            type="button"
            data-pmd-native="true"
            disabled={disabled || isSubmitting}
            onClick={onPrimaryClick}
            className="pmd-btn-primary flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSubmitting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/25 border-t-current" />
                <span>Menyimpan…</span>
              </>
            ) : (
              <>
                <span>{primaryLabel}</span>
                {shortcutHint && (
                  <kbd className="rounded-md bg-black/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold">
                    {shortcutHint}
                  </kbd>
                )}
              </>
            )}
          </button>
        </div>
      </div>
    )
  }

  // ── MOBILE: iOS Frosted Sticky Bottom Action Bar ───────────────────
  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-glass fixed inset-x-0 bottom-0 z-[110] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
      style={{
        borderTop: '1px solid var(--separator)',
        boxShadow: '0 -8px 24px -12px rgba(0, 0, 0, 0.14)',
      }}
    >
      <div className="mx-auto flex max-w-lg items-center gap-2.5">
        {secondaryLabel && (
          <button
            type="button"
            data-pmd-native="true"
            disabled={isSubmitting}
            onClick={onSecondaryClick}
            className="pmd-btn-secondary min-h-[44px] flex-1 cursor-pointer rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
          >
            {secondaryLabel}
          </button>
        )}

        <button
          type="button"
          data-pmd-native="true"
          disabled={disabled || isSubmitting}
          onClick={onPrimaryClick}
          className="pmd-btn-primary flex min-h-[44px] flex-[2] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSubmitting ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/25 border-t-current" />
              <span>Menyimpan data…</span>
            </>
          ) : (
            <span>{primaryLabel}</span>
          )}
        </button>
      </div>
    </div>,
    document.body
  )
}

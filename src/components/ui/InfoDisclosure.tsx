import { useRef, useState, type ReactNode } from 'react'
import { FloatingIconPopover } from './FloatingIconPopover'

export interface InfoDisclosureProps {
  readonly label?: string
  readonly title: string
  readonly badge?: string
  readonly children: ReactNode
  readonly className?: string
  readonly align?: 'left' | 'right'
}

/**
 * Minimal (i) info-icon popover containment.
 * Renders via FloatingIconPopover Portal so narrow inline triggers and `<main>`
 * readability rules never crush disclosure copy into vertical 1-letter columns.
 */
export function InfoDisclosure({
  label = 'More info',
  title,
  badge,
  children,
  className = '',
  align = 'right',
}: InfoDisclosureProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <div className={`relative inline-block ${className}`} data-pmd-unclamped="true" data-pmd-liquid="off">
      <button
        ref={triggerRef}
        type="button"
        data-pmd-native="true"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={label}
        title={title}
        className="inline-flex min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40"
      >
        <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-neutral-400 bg-neutral-100 font-mono text-xs font-bold text-neutral-800 transition hover:border-cyan-600 hover:text-ink dark:border-white/20 dark:bg-white/[0.08] dark:text-slate-100 dark:hover:border-cyan-400/60 dark:hover:text-white">i</span>
      </button>
      <FloatingIconPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        title={title}
        badge={badge}
        align={align}
        desktopWidth={320}
        role="note"
      >
        <div
          style={{ maxWidth: 'none', overflowWrap: 'normal' }}
          className="space-y-1.5 text-xs leading-relaxed text-neutral-700 dark:text-slate-200"
        >
          {children}
        </div>
      </FloatingIconPopover>
    </div>
  )
}

export default InfoDisclosure

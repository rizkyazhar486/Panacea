import { useRef, useState } from 'react'
import { FloatingIconPopover } from './FloatingIconPopover'

interface SurfaceGuideProps {
  summary: string
  steps: readonly string[]
  label?: string
}

/**
 * Icon-only SVG compass-guide logo chip replacing verbose "Guide" text bubbles.
 */
export function SurfaceGuide({ summary, steps, label = 'Guide' }: SurfaceGuideProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="pmd-surface-guide relative inline-block" data-pmd-unclamped="true" data-pmd-liquid="off">
      <button
        ref={triggerRef}
        type="button"
        data-pmd-native="true"
        data-touch-compact="true"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${label}: ${summary}`}
        title={`${label}: ${summary}`}
        style={{ width: 28, height: 28, minWidth: 28, minHeight: 28 }}
        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-neutral-300 bg-neutral-100 p-1 text-neutral-800 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-white/15 dark:bg-white/[0.08] dark:text-slate-100 dark:hover:text-white"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" />
        </svg>
        <span className="sr-only">{label}</span>
      </button>
      <FloatingIconPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        title={label}
        desktopWidth={380}
      >
        <p style={{ maxWidth: 'none', overflowWrap: 'normal' }} className="text-xs font-bold text-slate-900 dark:text-cyan-200">
          {summary}
        </p>
        <ol className="mt-2 space-y-1.5 text-xs leading-snug text-slate-600 dark:text-slate-300">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-2">
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-300">{index + 1}.</span>
              <span style={{ maxWidth: 'none', overflowWrap: 'normal' }}>{step}</span>
            </li>
          ))}
        </ol>
      </FloatingIconPopover>
    </div>
  )
}

export default SurfaceGuide

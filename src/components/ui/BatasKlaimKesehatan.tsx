import { useRef, useState } from 'react'
import {
  clinicalClaimDisclosure,
  clinicalClaimLabel,
  klaimPermukaanKesehatan,
  type ClinicalClaimEvidence,
  type PermukaanKlaimKesehatan,
} from '../../lib/clinicalClaimMaturity'
import { FloatingIconPopover } from './FloatingIconPopover'

/**
 * Icon-only SVG shield-pulse logo badge for the fail-closed clinical evidence
 * boundary. Uses a Portal popover/bottom-notice on click so narrow 28px triggers
 * or card overflow never crush copy into vertical 1-letter columns.
 */
export function BatasKlaimKesehatan({
  permukaan,
  evidence,
  className = 'mt-1 inline-block',
}: {
  permukaan: PermukaanKlaimKesehatan
  evidence?: ClinicalClaimEvidence
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const maturity = klaimPermukaanKesehatan(permukaan, evidence)
  const label = clinicalClaimLabel(maturity)
  const disclosure = clinicalClaimDisclosure(maturity)

  return (
    <div
      className={`relative inline-block ${className}`}
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      data-clinical-claim-surface={permukaan}
      data-clinical-claim-maturity={maturity}
    >
      <button
        ref={triggerRef}
        type="button"
        data-pmd-native="true"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${label} — clinical evidence notice`}
        title={`${label}: ${disclosure}`}
        className="inline-flex min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
      >
        <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-neutral-300 bg-neutral-100 p-1 text-neutral-800 transition hover:text-ink dark:border-white/15 dark:bg-white/[0.08] dark:text-slate-100 dark:hover:text-white">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3 19 6v5.4c0 4.5-3 8.2-7 9.6-4-1.4-7-5.1-7-9.6V6l7-3Z" />
            <path d="M8 12h2l1.2-2.2 1.8 4.4 1.2-2.2H16" />
          </svg>
        </span>
        <span className="sr-only">{label}</span>
      </button>
      <FloatingIconPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        title={label}
        role="note"
      >
        <p
          style={{ maxWidth: 'none', overflowWrap: 'normal' }}
          className="text-xs leading-relaxed text-slate-600 dark:text-slate-300"
        >
          {disclosure}
        </p>
      </FloatingIconPopover>
    </div>
  )
}

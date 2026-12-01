import { Link } from 'react-router-dom'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
import { SIMPLE_ROUTE } from '../model/simpleActions'

/** Jalan masuk tenang menuju Layar Sederhana bagi pengguna yang menginginkan antarmuka ringkas. */
export function SimpleModeInvite() {
  useBahasa()
  return (
    <div className="my-3 flex justify-end" data-pmd-unclamped="true" data-pmd-liquid="off">
      <Link
        to={SIMPLE_ROUTE}
        data-testid="simple-invite"
        className="pmd-surface-grouped inline-flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs font-semibold transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06] sm:w-auto sm:justify-center sm:rounded-full"
        style={{
          color: 'var(--text-secondary)',
          textDecoration: 'none',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
        }}
      >
        <span className="flex items-center gap-2">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ color: 'var(--accent-brand)', flexShrink: 0 }}
          >
            <rect x="3" y="5" width="18" height="14" rx="7" />
            <circle cx="9" cy="12" r="3" />
          </svg>
          <span>{tr('Too many buttons? Tap here for the simple screen')}</span>
        </span>
        <span
          className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: 'var(--accent-brand-soft)', color: 'var(--accent-brand)' }}
        >
          Simple →
        </span>
      </Link>
    </div>
  )
}

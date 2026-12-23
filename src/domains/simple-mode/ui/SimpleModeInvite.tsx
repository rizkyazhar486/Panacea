import { Link } from 'react-router-dom'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
import { SIMPLE_ROUTE } from '../model/simpleActions'

/** Jalan masuk tenang menuju Layar Sederhana bagi pengguna yang menginginkan antarmuka ringkas. */
export function SimpleModeInvite() {
  useBahasa()
  return (
    <div className="flex justify-end" data-pmd-unclamped="true" data-pmd-liquid="off">
      <Link
        to={SIMPLE_ROUTE}
        data-testid="simple-invite"
        className="pmd-surface-grouped inline-flex min-h-[38px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
        style={{
          color: 'var(--text-primary)',
          textDecoration: 'none',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
        }}
      >
        <svg
          width="14"
          height="14"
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
        <span>{tr('Simple view')}</span>
        <span aria-hidden style={{ color: 'var(--text-tertiary)' }}>→</span>
      </Link>
    </div>
  )
}

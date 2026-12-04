import { Link } from 'react-router-dom'
import type { BodySystemId } from '../../domains/body-exposure/data/bodySystems'

// Compact workspace switcher under the 3D body. Telemetry text panels were removed from /tubuh:
// the body itself is the interface; engines stay in their own modules and tests.
const COMBINED_ROUTES = [
  { to: '/scan', label: 'Scan & Twin', code: '01' },
  { to: '/body-exposure', label: '3D Atlas', code: '02' },
  { to: '/sync', label: 'Sync & Export', code: '03' },
  { to: '/med-study', label: 'MedStudy', code: '04' },
  { to: '/clinical-hub', label: 'Clinical', code: '05' },
] as const

export function BodyAnalysisCommandDeck({ focusSystem }: { readonly focusSystem: BodySystemId | null }) {
  return (
    <nav
      aria-label="Body workspaces"
      className="dark astro-surface flex gap-2 overflow-x-auto rounded-2xl p-2 text-white"
    >
      {COMBINED_ROUTES.map((r) => (
        <Link
          key={r.to}
          to={focusSystem && r.to === '/body-exposure' ? `${r.to}?system=${focusSystem}` : r.to}
          className="astro-chip inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3 text-[11px] font-bold no-underline"
        >
          <span className="font-astro-mono text-[10px] text-emerald-300">{r.code}</span>
          <span>{r.label}</span>
        </Link>
      ))}
    </nav>
  )
}

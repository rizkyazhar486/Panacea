import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { tr } from '../../../lib/i18n'
import type { SimpleAction, SimpleIcon } from '../model/simpleActions'

const PATHS: Readonly<Record<SimpleIcon, string>> = {
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  pill: 'm10.5 20.5 10-10a5 5 0 1 0-7-7l-10 10a5 5 0 1 0 7 7ZM8.5 8.5l7 7',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8Z',
  family: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M17 11a3 3 0 1 0 0-6M22 21v-1a4 4 0 0 0-3-3.9',
  place: 'M12 22s8-7.6 8-13a8 8 0 1 0-16 0c0 5.4 8 13 8 13ZM12 6v6M9 9h6',
  list: 'M9 4h6v3H9ZM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 12h6M9 16h6',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  wind: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8a3 3 0 1 1-3 3',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  bowl: 'M3 11h18a9 9 0 0 1-18 0ZM8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2ZM16 14.5h.01',
}

const tile: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 14, minHeight: 96, padding: '16px 18px', borderRadius: 20,
  color: '#fff', textDecoration: 'none', width: '100%', boxSizing: 'border-box', whiteSpace: 'normal', overflowWrap: 'anywhere',
}

/** Tombol besar, paling banyak empat: gambar, tiga kata, satu petunjuk. */
export function BigTiles({ actions }: { actions: readonly SimpleAction[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {actions.map((action) => (
        <Link key={action.id} to={action.to} data-testid={`simple-${action.id}`} className="shadow-sm active:scale-[0.99]" style={{ ...tile, background: action.background }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true"><path d={PATHS[action.icon]} /></svg>
          <span className="grid min-w-0 flex-1 gap-1 text-start" style={{ whiteSpace: 'normal' }}>
            <span className="text-[19px] font-bold leading-snug tracking-tight">{tr(action.label)}</span>
            <span className="text-[13.5px] font-medium leading-snug">{tr(action.hint)}</span>
          </span>
        </Link>
      ))}
    </div>
  )
}

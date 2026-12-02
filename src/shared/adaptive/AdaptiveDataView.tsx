import { type ReactNode } from 'react'
import { useAdaptive } from './useAdaptive'
import { AdaptivePagination, type AdaptivePaginationProps } from './AdaptivePagination'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

export interface ColumnDef<T> {
  header: ReactNode
  render: (item: T, index: number) => ReactNode
  className?: string
  headerClassName?: string
  width?: string
}

export interface AdaptiveDataViewProps<T> {
  data: T[]
  keyExtractor: (item: T, index: number) => string | number
  /** Definisi kolom untuk tampilan Desktop Table */
  columns: ColumnDef<T>[]
  /** Render fungsi kartu untuk tampilan Mobile Stacked Cards */
  renderCard: (item: T, index: number) => ReactNode
  /** Konfigurasi pagination adaptif (opsional) */
  pagination?: Omit<AdaptivePaginationProps, 'className'>
  /** Status sedang memuat */
  isLoading?: boolean
  /** Komponen kustom saat data kosong */
  emptyState?: ReactNode
  /** Komponen kustom saat loading */
  loadingState?: ReactNode
  /** Kelas kontainer luar */
  className?: string
  /** Judul tabel (aksesibilitas) */
  ariaLabel?: string
}

export function AdaptiveDataView<T>({
  data,
  keyExtractor,
  columns,
  renderCard,
  pagination,
  isLoading = false,
  emptyState,
  loadingState,
  className = '',
  ariaLabel = tr('Clinical data table'),
}: AdaptiveDataViewProps<T>) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { isDesktop } = useAdaptive()

  // ── LOADING STATE ──────────────────────────────────────────────────
  if (isLoading) {
    if (loadingState) return <>{loadingState}</>
    return (
      <div
        role="status"
        className="pmd-surface-card flex min-h-[200px] flex-col items-center justify-center gap-3 py-12"
      >
        <span
          className="h-5 w-5 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: 'var(--separator-strong)', borderTopColor: 'var(--accent-brand-solid)' }}
        />
        <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
          Memuat data klinis…
        </span>
      </div>
    )
  }

  // ── EMPTY STATE ────────────────────────────────────────────────────
  if (!data || data.length === 0) {
    if (emptyState) return <>{emptyState}</>
    return (
      <div
        className="pmd-surface-card flex min-h-[168px] flex-col items-center justify-center p-8 text-center"
        style={{ borderStyle: 'dashed' }}
      >
        <div
          className="mb-3 grid h-10 w-10 place-items-center rounded-2xl"
          style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-tertiary)' }}
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="3" />
            <path d="M8 9h8M8 13h5" />
          </svg>
        </div>
        <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {tr('No data yet')}
        </span>
        <span className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>
          {tr('Newly added data will appear here.')}
        </span>
      </div>
    )
  }

  // ── DESKTOP VIEW: TABEL MACOS DENGAN STICKY HEADER ─────────────────
  if (isDesktop) {
    return (
      <div
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`pmd-surface-card overflow-hidden ${className}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-[13px]" aria-label={ariaLabel}>
            <thead
              className="pmd-surface-glass sticky top-0 z-10 text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{
                borderBottom: '1px solid var(--separator)',
                color: 'var(--text-tertiary)',
              }}
            >
              <tr>
                {columns.map((col, idx) => (
                  <th
                    key={idx}
                    scope="col"
                    style={col.width ? { width: col.width } : undefined}
                    className={`px-4 py-3 ${col.headerClassName ?? ''}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((item, rowIdx) => (
                <tr
                  key={keyExtractor(item, rowIdx)}
                  className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                  style={rowIdx > 0 ? { borderTop: '1px solid var(--separator)' } : undefined}
                >
                  {columns.map((col, colIdx) => (
                    <td
                      key={colIdx}
                      className={`px-4 py-3.5 align-middle ${col.className ?? ''}`}
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {col.render(item, rowIdx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {pagination && <AdaptivePagination {...pagination} />}
      </div>
    )
  }

  // ── MOBILE VIEW: KARTU BERTUMPUK IOS (STACKED CARDS) ───────────────
  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className={`flex flex-col gap-3 ${className}`}
    >
      <div className="flex flex-col gap-2.5">
        {data.map((item, idx) => (
          <div key={keyExtractor(item, idx)} className="w-full">
            {renderCard(item, idx)}
          </div>
        ))}
      </div>

      {pagination && <AdaptivePagination {...pagination} />}
    </div>
  )
}

import { useAdaptive } from './useAdaptive'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

export interface AdaptivePaginationProps {
  currentPage: number
  totalPages: number
  totalItems?: number
  pageSize?: number
  onPageChange: (page: number) => void
  /** Dipanggil saat mode mobile untuk memuat data tambahan */
  onLoadMore?: () => void
  /** Apakah masih ada data berikutnya */
  hasMore?: boolean
  /** Status sedang memuat data tambahan */
  isLoadingMore?: boolean
  className?: string
}

export function AdaptivePagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize = 10,
  onPageChange,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false,
  className = '',
}: AdaptivePaginationProps) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { isDesktop } = useAdaptive()

  // ── DESKTOP: Numbered Pagination (tabular-nums) ────────────────────
  if (isDesktop) {
    const startItem = (currentPage - 1) * pageSize + 1
    const endItem = totalItems ? Math.min(currentPage * pageSize, totalItems) : currentPage * pageSize

    const pages: (number | string)[] = []
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i)
    } else if (currentPage <= 4) {
      pages.push(1, 2, 3, 4, 5, '...', totalPages)
    } else if (currentPage >= totalPages - 3) {
      pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages)
    } else {
      pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages)
    }

    return (
      <nav
        aria-label="Navigasi Halaman"
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`flex items-center justify-between px-4 py-3 text-xs ${className}`}
        style={{ borderTop: '1px solid var(--separator)' }}
      >
        <div className="pmd-num" style={{ color: 'var(--text-tertiary)' }}>
          {totalItems ? (
            <span>
              Menampilkan <strong style={{ color: 'var(--text-primary)' }}>{startItem}</strong>–
              <strong style={{ color: 'var(--text-primary)' }}>{endItem}</strong> dari{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{totalItems}</strong> data
            </span>
          ) : (
            <span>
              Halaman <strong style={{ color: 'var(--text-primary)' }}>{currentPage}</strong> dari{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{totalPages}</strong>
            </span>
          )}
        </div>

        <div className="pmd-num flex items-center gap-1">
          <button
            type="button"
            data-pmd-native="true"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="pmd-btn-secondary flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Halaman Sebelumnya"
          >
            ‹ Prev
          </button>

          {pages.map((p, idx) => {
            if (p === '...') {
              return (
                <span key={`ellipsis-${idx}`} className="grid h-8 w-8 place-items-center" style={{ color: 'var(--text-tertiary)' }}>
                  …
                </span>
              )
            }
            const isCur = p === currentPage
            return (
              <button
                key={`page-${p}`}
                type="button"
                data-pmd-native="true"
                onClick={() => onPageChange(Number(p))}
                aria-current={isCur ? 'page' : undefined}
                className={`grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-xs font-semibold transition-colors ${
                  isCur ? 'pmd-btn-primary' : 'hover:bg-black/5 dark:hover:bg-white/10'
                }`}
                style={isCur ? undefined : { color: 'var(--text-secondary)' }}
              >
                {p}
              </button>
            )
          })}

          <button
            type="button"
            data-pmd-native="true"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="pmd-btn-secondary flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Halaman Berikutnya"
          >
            Next ›
          </button>
        </div>
      </nav>
    )
  }

  // ── MOBILE: Progressive Load More ──────────────────────────────────
  if (!hasMore && currentPage >= totalPages) {
    return (
      <div
        className={`pmd-num py-4 text-center text-xs font-medium ${className}`}
        style={{ color: 'var(--text-tertiary)' }}
      >
        Semua data ditampilkan ({totalItems ?? totalPages} data)
      </div>
    )
  }

  return (
    <div className={`flex flex-col items-center gap-2 px-3 py-4 ${className}`} data-pmd-liquid="off">
      <button
        type="button"
        data-pmd-native="true"
        disabled={isLoadingMore}
        onClick={onLoadMore ? onLoadMore : () => onPageChange(currentPage + 1)}
        className="pmd-btn-secondary flex min-h-[44px] w-full max-w-sm cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isLoadingMore ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
              style={{ borderColor: 'var(--separator-strong)', borderTopColor: 'var(--accent-brand-solid)' }}
            />
            <span>Memuat data berikutnya…</span>
          </>
        ) : (
          <>
            <span>{tr('Load more')}</span>
            <span
              className="pmd-num rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ backgroundColor: 'var(--surface-tertiary)', color: 'var(--text-secondary)' }}
            >
              Hal. {currentPage + 1}/{totalPages}
            </span>
          </>
        )}
      </button>
    </div>
  )
}

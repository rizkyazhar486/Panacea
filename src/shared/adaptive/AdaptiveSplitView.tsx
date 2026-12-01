import { type ReactNode } from 'react'
import { useAdaptive } from './useAdaptive'

export interface AdaptiveSplitViewProps<T> {
  items: T[]
  selectedItem: T | null
  onSelectItem: (item: T | null) => void
  renderMasterItem: (item: T, isSelected: boolean) => ReactNode
  renderDetail: (item: T) => ReactNode
  renderEmptyDetail?: () => ReactNode
  keyExtractor: (item: T) => string | number
  masterTitle?: string
  masterWidth?: string
  className?: string
}

export function AdaptiveSplitView<T>({
  items,
  selectedItem,
  onSelectItem,
  renderMasterItem,
  renderDetail,
  renderEmptyDetail,
  keyExtractor,
  masterTitle = 'Daftar',
  masterWidth = 'w-80 lg:w-96',
  className = '',
}: AdaptiveSplitViewProps<T>) {
  const { isDesktop } = useAdaptive()

  // ── DESKTOP: macOS Dual-Pane Split View ────────────────────────────
  if (isDesktop) {
    return (
      <div
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`pmd-surface-card flex h-[calc(100vh-148px)] min-h-[520px] overflow-hidden ${className}`}
      >
        {/* Left Sidebar: Master List */}
        <div
          className={`flex ${masterWidth} shrink-0 flex-col`}
          style={{
            borderRight: '1px solid var(--separator)',
            backgroundColor: 'var(--surface-secondary)',
          }}
        >
          {masterTitle && (
            <div
              className="flex items-center justify-between px-4 py-3"
              style={{ borderBottom: '1px solid var(--separator)' }}
            >
              <h4
                className="text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {masterTitle}
              </h4>
              <span
                className="pmd-num rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--surface-tertiary)', color: 'var(--text-secondary)' }}
              >
                {items.length}
              </span>
            </div>
          )}
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {items.map((item) => {
              const isSelected = selectedItem ? keyExtractor(selectedItem) === keyExtractor(item) : false
              return (
                <button
                  key={keyExtractor(item)}
                  type="button"
                  data-pmd-native="true"
                  onClick={() => onSelectItem(item)}
                  aria-current={isSelected ? 'true' : undefined}
                  className="block w-full cursor-pointer rounded-xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--surface-primary)',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                          border: '1px solid var(--separator-strong)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          border: '1px solid transparent',
                        }
                  }
                >
                  {renderMasterItem(item, isSelected)}
                </button>
              )
            })}
          </div>
        </div>

        {/* Right Detail Canvas */}
        <div className="flex-1 overflow-y-auto p-6">
          {selectedItem ? (
            renderDetail(selectedItem)
          ) : renderEmptyDetail ? (
            renderEmptyDetail()
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div
                className="mb-3 grid h-11 w-11 place-items-center rounded-2xl"
                style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-tertiary)' }}
                aria-hidden="true"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="16" rx="3" />
                  <path d="M9 4v16" />
                </svg>
              </div>
              <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Pilih salah satu item di panel kiri
              </p>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                Rincian klinis dan riwayat medis akan ditampilkan di sini.
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── MOBILE: iOS Drill-down Navigation ──────────────────────────────
  if (selectedItem) {
    return (
      <div
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`flex flex-col gap-3 ${className}`}
      >
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => onSelectItem(null)}
          className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 self-start rounded-full px-4 text-xs font-semibold"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M8.75 3.25 5 7l3.75 3.75" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Kembali ke {masterTitle}</span>
        </button>

        <div className="pmd-surface-card p-4 sm:p-5">{renderDetail(selectedItem)}</div>
      </div>
    )
  }

  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className={`flex flex-col gap-2.5 ${className}`}
    >
      {items.map((item) => (
        <div
          key={keyExtractor(item)}
          role="button"
          tabIndex={0}
          onClick={() => onSelectItem(item)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectItem(item)
            }
          }}
          className="cursor-pointer transition-transform active:scale-[0.99]"
        >
          {renderMasterItem(item, false)}
        </div>
      ))}
    </div>
  )
}

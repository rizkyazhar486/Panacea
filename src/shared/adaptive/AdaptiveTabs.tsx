import { useId, useRef, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useAdaptive } from './useAdaptive'

export interface TabItem<T extends string = string> {
  id: T
  label: string
  icon?: ReactNode
  badge?: string | number
  disabled?: boolean
}

export interface AdaptiveTabsProps<T extends string = string> {
  tabs: TabItem<T>[]
  activeTab: T
  onChange: (tabId: T) => void
  className?: string
  ariaLabel?: string
}

export function AdaptiveTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  className = '',
  ariaLabel = 'Bilah Tab Navigasi',
}: AdaptiveTabsProps<T>) {
  const { isDesktop } = useAdaptive()
  const scrollRef = useRef<HTMLDivElement>(null)
  const layoutGroupId = useId()
  const reduceMotion = useReducedMotion()

  // ── DESKTOP: Clean macOS Segmented Bar with spring active indicator ──
  if (isDesktop) {
    return (
      <nav
        role="tablist"
        aria-label={ariaLabel}
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className={`inline-flex flex-wrap items-center gap-1 rounded-2xl p-1 ${className}`}
        style={{
          backgroundColor: 'var(--surface-secondary)',
          border: '1px solid var(--separator)',
        }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-pmd-native="true"
              aria-selected={isActive}
              disabled={tab.disabled}
              onClick={() => onChange(tab.id)}
              className={`relative flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                tab.disabled ? 'cursor-not-allowed opacity-40' : ''
              }`}
              style={{
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {isActive && (
                <motion.span
                  layoutId={`adaptive-tab-pill-${layoutGroupId}`}
                  transition={
                    reduceMotion
                      ? { duration: 0.08 }
                      : { type: 'spring', bounce: 0, duration: 0.3 }
                  }
                  className="absolute inset-0 rounded-xl"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                    border: '1px solid var(--separator)',
                  }}
                />
              )}
              <span className="relative z-10 flex items-center gap-2">
                {tab.icon && <span className="shrink-0">{tab.icon}</span>}
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className="pmd-num rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-brand-soft)' : 'var(--surface-tertiary)',
                      color: isActive ? 'var(--accent-brand)' : 'var(--text-tertiary)',
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </nav>
    )
  }

  // ── MOBILE: iOS Horizontal Scrolling Pills dengan 44px touch target ──
  return (
    <div className={`relative w-full ${className}`} data-pmd-unclamped="true" data-pmd-liquid="off">
      <div
        ref={scrollRef}
        role="tablist"
        aria-label={ariaLabel}
        className="no-scrollbar flex w-full items-center gap-2 overflow-x-auto py-1 scroll-smooth"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-pmd-native="true"
              aria-selected={isActive}
              disabled={tab.disabled}
              onClick={() => onChange(tab.id)}
              className={`flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-transform active:scale-[0.97] ${
                isActive ? 'pmd-btn-primary' : 'pmd-btn-secondary'
              } ${tab.disabled ? 'cursor-not-allowed opacity-40' : ''}`}
            >
              {tab.icon && <span className="shrink-0 text-sm">{tab.icon}</span>}
              <span className="whitespace-nowrap">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className="pmd-num rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: isActive ? 'rgba(0, 0, 0, 0.16)' : 'var(--surface-tertiary)',
                    color: isActive ? 'var(--accent-brand-ink)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

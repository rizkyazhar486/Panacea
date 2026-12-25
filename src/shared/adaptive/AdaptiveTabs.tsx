import { useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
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
  idPrefix?: string
  panelId?: string
}

export function AdaptiveTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  className = '',
  ariaLabel = 'Bilah Tab Navigasi',
  idPrefix,
  panelId,
}: AdaptiveTabsProps<T>) {
  const { isDesktop } = useAdaptive()
  const scrollRef = useRef<HTMLDivElement>(null)
  const generatedId = useId()
  const prefix = idPrefix ?? generatedId
  const [focusedTab, setFocusedTab] = useState<T | null>(null)
  const enabledTabs = tabs.filter(tab => !tab.disabled)
  const tabStop = enabledTabs.find(tab => tab.id === focusedTab)?.id ??
    enabledTabs.find(tab => tab.id === activeTab)?.id ?? enabledTabs[0]?.id

  // Manual activation: arrows move the focus only; native Enter/Space activates
  // the focused button. Reset the roving tab stop to selection on group exit.
  const onTabKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]:not(:disabled)'))
    const current = buttons.indexOf(event.target as HTMLButtonElement)
    if (current < 0 || buttons.length === 0) return
    let next: number
    switch (event.key) {
      case 'ArrowRight': next = (current + 1) % buttons.length; break
      case 'ArrowLeft': next = (current - 1 + buttons.length) % buttons.length; break
      case 'Home': next = 0; break
      case 'End': next = buttons.length - 1; break
      default: return
    }
    event.preventDefault()
    buttons[next].focus({ preventScroll: true })
    buttons[next].scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const onGroupBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(null)
  }

  // ── DESKTOP: Clean macOS Segmented Bar (zero-dep Apple CSS easing) ──
  if (isDesktop) {
    return (
      <nav
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onTabKeyDown}
        onBlur={onGroupBlur}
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
              id={prefix + '-' + tab.id}
              aria-selected={isActive}
              aria-controls={panelId}
              tabIndex={tab.id === tabStop ? 0 : -1}
              onFocus={() => setFocusedTab(tab.id)}
              disabled={tab.disabled}
              onClick={() => onChange(tab.id)}
              className={`relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                tab.disabled ? 'cursor-not-allowed opacity-40' : ''
              }`}
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--surface-primary)',
                      color: 'var(--text-primary)',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                      border: '1px solid var(--separator)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-secondary)',
                      border: '1px solid transparent',
                    }
              }
            >
              {tab.icon && <span className="shrink-0">{tab.icon}</span>}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className="pmd-num rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor: isActive ? 'var(--accent-brand-soft)' : 'var(--surface-tertiary)',
                    color: isActive ? 'var(--accent-brand)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.badge}
                </span>
              )}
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
        onKeyDown={onTabKeyDown}
        onBlur={onGroupBlur}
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
              id={prefix + '-' + tab.id}
              aria-selected={isActive}
              aria-controls={panelId}
              tabIndex={tab.id === tabStop ? 0 : -1}
              onFocus={() => setFocusedTab(tab.id)}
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
                    backgroundColor: isActive ? 'rgba(255, 255, 255, 0.22)' : 'var(--surface-tertiary)',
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

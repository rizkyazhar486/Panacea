import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { renderClientPortal } from './clientPortal'

export interface SearchableSelectOption {
  value: string
  label: string
  group?: string
  disabled?: boolean
}

export interface SearchableSelectChangeEvent {
  target: {
    value: string
    name?: string
  }
  currentTarget: {
    value: string
    name?: string
  }
}

export interface SearchableSelectProps {
  id?: string
  name?: string
  value?: string | number
  defaultValue?: string | number
  onChange?: (event: SearchableSelectChangeEvent) => void
  onValueChange?: (value: string) => void
  options?: SearchableSelectOption[]
  children?: ReactNode
  disabled?: boolean
  required?: boolean
  className?: string
  style?: CSSProperties
  title?: string
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  [key: `data-${string}`]: string | boolean | number | undefined
}

function nodeToText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeToText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return nodeToText(node.props.children)
  }
  return ''
}

function extractOptionsFromChildren(
  children: ReactNode,
  group?: string,
  acc: SearchableSelectOption[] = [],
): SearchableSelectOption[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === Fragment) {
      const props = child.props as { children?: ReactNode }
      extractOptionsFromChildren(props.children, group, acc)
      return
    }
    if (child.type === 'optgroup') {
      const props = child.props as { label?: string; disabled?: boolean; children?: ReactNode }
      const nextGroup = props.label ?? group
      const beforeLen = acc.length
      extractOptionsFromChildren(props.children, nextGroup, acc)
      if (props.disabled) {
        for (let i = beforeLen; i < acc.length; i++) acc[i] = { ...acc[i], disabled: true }
      }
      return
    }
    if (child.type === 'option') {
      const props = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode }
      const label = nodeToText(props.children).trim()
      const value = props.value !== undefined ? String(props.value) : label
      acc.push({
        value,
        label: label || value,
        group,
        disabled: Boolean(props.disabled),
      })
      return
    }
    const el = child as ReactElement<{ children?: ReactNode }>
    if (el.props?.children) {
      extractOptionsFromChildren(el.props.children, group, acc)
    }
  })
  return acc
}

export function SearchableSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  onValueChange,
  options,
  children,
  disabled = false,
  className = '',
  style,
  title,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No matching options',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ...rest
}: SearchableSelectProps) {
  const autoId = useId()
  const listboxId = `${id ?? autoId}-listbox`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [uncontrolledValue, setUncontrolledValue] = useState(
    defaultValue !== undefined ? String(defaultValue) : '',
  )
  const [coords, setCoords] = useState<{
    top: number
    left: number
    width: number
    maxHeight: number
    isMobile: boolean
    openUpward: boolean
  }>({
    top: 0,
    left: 12,
    width: 260,
    maxHeight: 320,
    isMobile: false,
    openUpward: false,
  })

  const parsedOptions = useMemo(
    () => (options ? options : extractOptionsFromChildren(children)),
    [options, children],
  )

  const isControlled = value !== undefined
  const currentValue = isControlled
    ? String(value)
    : uncontrolledValue || (parsedOptions[0]?.value ?? '')

  const selectedOption = useMemo(
    () => parsedOptions.find((opt) => opt.value === currentValue),
    [parsedOptions, currentValue],
  )

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    return parsedOptions.filter((opt) => {
      if (opt.disabled && opt.value === '') return false
      if (!q) return true
      return (
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.group ? opt.group.toLowerCase().includes(q) : false)
      )
    })
  }, [parsedOptions, query])

  const dataAttrs = useMemo(() => {
    const out: Record<string, string | boolean | number | undefined> = {}
    for (const [k, v] of Object.entries(rest)) {
      if (k.startsWith('data-')) out[k] = v
    }
    return out
  }, [rest])

  const updatePosition = useCallback(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844
    const isMobile = vw < 640
    const el = triggerRef.current
    if (isMobile || !el) {
      setCoords({
        top: 0,
        left: 12,
        width: Math.max(240, vw - 24),
        maxHeight: Math.round(vh * 0.68),
        isMobile: true,
        openUpward: false,
      })
      return
    }
    const rect = el.getBoundingClientRect()
    const desiredWidth = Math.min(Math.max(rect.width, 236), Math.min(420, vw - 24))
    const left = Math.max(12, Math.min(rect.left, vw - desiredWidth - 12))
    const spaceBelow = vh - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow
    const availableSpace = Math.max(180, openUpward ? spaceAbove : spaceBelow)
    const maxHeight = Math.min(340, availableSpace)
    const top = openUpward
      ? Math.max(12, rect.top - maxHeight - 6)
      : Math.min(rect.bottom + 6, vh - maxHeight - 12)
    setCoords({ top, left, width: desiredWidth, maxHeight, isMobile: false, openUpward: openUpward })
  }, [])

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false)
    setQuery('')
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus())
  }, [])

  const selectOption = useCallback(
    (opt: SearchableSelectOption) => {
      if (opt.disabled) return
      if (!isControlled) setUncontrolledValue(opt.value)
      const payload = { value: opt.value, name }
      onValueChange?.(opt.value)
      onChange?.({ target: payload, currentTarget: payload })
      closeMenu(true)
    },
    [closeMenu, isControlled, name, onChange, onValueChange],
  )

  useEffect(() => {
    if (!open) return
    updatePosition()
    const selectedIdx = filteredOptions.findIndex((o) => o.value === currentValue && !o.disabled)
    setHighlightIndex(selectedIdx >= 0 ? selectedIdx : 0)

    if (typeof window !== 'undefined' && window.innerWidth >= 640) {
      requestAnimationFrame(() => searchInputRef.current?.focus())
    }

    const onResize = () => updatePosition()
    const onScroll = (event: Event) => {
      if (panelRef.current && event.target instanceof Node && panelRef.current.contains(event.target)) {
        return
      }
      updatePosition()
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      closeMenu(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        // Capture phase and stopPropagation, so a dialog that also closes on Escape (useModalFocus)
        // never sees this press: Escape in an open dropdown closes the dropdown only and the dialog
        // around it keeps whatever was typed.
        event.stopPropagation()
        closeMenu(true)
      }
    }

    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, updatePosition, closeMenu]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setHighlightIndex(0)
  }, [query])

  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!disabled) setOpen(true)
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlightIndex((i) => Math.min(filteredOptions.length - 1, i + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightIndex((i) => Math.max(0, i - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const candidate = filteredOptions[highlightIndex]
      if (candidate && !candidate.disabled) selectOption(candidate)
    }
  }

  const displayLabel = selectedOption ? selectedOption.label : placeholder
  const isPlaceholder = !selectedOption || (selectedOption.disabled && selectedOption.value === '')

  // Group rendering preserves optgroup headings cleanly when present
  let lastGroup: string | undefined

  return (
    <>
      {name && <input type="hidden" name={name} value={currentValue} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        title={title ?? (selectedOption ? selectedOption.label : undefined)}
        style={style}
        data-pmd-native="true"
        data-value={currentValue}
        {...dataAttrs}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`flex min-h-[44px] min-w-0 items-center justify-between gap-2 text-left transition ${
          className ||
          'w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-brand dark:border-white/15 dark:bg-white/[.07] dark:text-white'
        } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            isPlaceholder ? 'text-slate-400 dark:text-neutral-500 font-medium' : ''
          }`}
        >
          {displayLabel}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 opacity-60 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        renderClientPortal(
          <div
            data-pmd-unclamped="true"
            data-pmd-liquid="off"
            className="fixed inset-0 z-[260]"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeMenu(true)
            }}
          >
            {coords.isMobile && (
              <div
                className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
                onClick={() => closeMenu(true)}
                aria-hidden="true"
              />
            )}

            <div
              ref={panelRef}
              role="dialog"
              aria-label={ariaLabel || placeholder}
              onKeyDown={handleKeyDown}
              style={
                coords.isMobile
                  ? { maxHeight: '72dvh', maxWidth: 'none', overflowWrap: 'normal' }
                  : {
                      top: coords.top,
                      left: coords.left,
                      width: coords.width,
                      maxHeight: coords.maxHeight,
                      maxWidth: 'none',
                      overflowWrap: 'normal',
                    }
              }
              className={
                coords.isMobile
                  ? 'fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[261] flex flex-col overflow-hidden rounded-[22px] border border-black/10 bg-white/98 text-slate-900 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#111418]/98 dark:text-slate-100'
                  : 'fixed z-[261] flex flex-col overflow-hidden rounded-2xl border border-black/10 bg-white/98 text-slate-900 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#111418]/98 dark:text-slate-100'
              }
            >
              {/* Search header */}
              <div className="shrink-0 border-b border-black/[0.06] p-2 dark:border-white/10">
                {coords.isMobile && (
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <span className="truncate text-xs font-bold tracking-tight text-slate-600 dark:text-slate-300">
                      {ariaLabel || title || placeholder}
                    </span>
                    <button
                      type="button"
                      data-pmd-native="true"
                      data-touch-compact="true"
                      onClick={() => closeMenu(true)}
                      aria-label="Close selector"
                      style={{ height: 28, minHeight: 28 }}
                      className="rounded-full bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
                    >
                      Done
                    </button>
                  </div>
                )}
                <div className="relative flex items-center">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 text-slate-400 dark:text-neutral-500"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    style={{ minHeight: 38, height: 38 }}
                    className="w-full rounded-xl border border-black/[0.06] bg-slate-100/80 py-1.5 pl-9 pr-8 text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500/50 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/[0.07] dark:text-white dark:placeholder:text-neutral-500 dark:focus:bg-white/10"
                  />
                  {query && (
                    <button
                      type="button"
                      data-pmd-native="true"
                      data-touch-compact="true"
                      onClick={() => {
                        setQuery('')
                        searchInputRef.current?.focus()
                      }}
                      aria-label="Clear search"
                      style={{ width: 24, height: 24, minWidth: 24, minHeight: 24 }}
                      className="absolute right-2 grid place-items-center rounded-full bg-slate-200/80 text-[10px] font-bold text-slate-600 hover:bg-slate-300 dark:bg-white/15 dark:text-slate-200"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable option list */}
              <div
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel || placeholder}
                className="flex-1 overflow-y-auto overscroll-contain p-1.5"
              >
                {filteredOptions.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs font-medium text-slate-400 dark:text-neutral-500">
                    {emptyText}
                  </div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const selected = opt.value === currentValue
                    const highlighted = idx === highlightIndex
                    const showGroup = opt.group && opt.group !== lastGroup
                    if (opt.group) lastGroup = opt.group
                    return (
                      <Fragment key={`${opt.group ?? ''}-${opt.value}-${idx}`}>
                        {showGroup && (
                          <div className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                            {opt.group}
                          </div>
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          disabled={opt.disabled}
                          data-pmd-native="true"
                          data-option-value={opt.value}
                          onMouseEnter={() => setHighlightIndex(idx)}
                          onClick={() => selectOption(opt)}
                          className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] transition ${
                            opt.disabled
                              ? 'cursor-not-allowed text-slate-400 opacity-50 dark:text-neutral-500'
                              : selected
                                ? 'bg-[#00a857]/12 font-bold text-[#008f49] dark:bg-[#00a857]/20 dark:text-[#34d399]'
                                : highlighted
                                  ? 'bg-slate-100 font-medium text-slate-900 dark:bg-white/10 dark:text-white'
                                  : 'font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10'
                          }`}
                        >
                          <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                          {selected && (
                            <svg
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                              className="shrink-0"
                            >
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          )}
                        </button>
                      </Fragment>
                    )
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export default SearchableSelect

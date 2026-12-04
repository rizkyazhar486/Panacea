// Plain select for when the composition root supplies no richer picker: same options, same value, still usable.

import type { CSSProperties } from 'react'

export interface PickerOption {
  value: string
  label: string
}

/** The props a scenario picker receives; the app's searchable select satisfies them. */
export interface ScenarioPickerProps {
  'aria-label': string
  value: string
  onValueChange: (value: string) => void
  options: PickerOption[]
  searchPlaceholder?: string
  emptyText?: string
  className?: string
  style?: CSSProperties
  [key: `data-${string}`]: string | boolean | number | undefined
}

export function NativeSelect({ value, onValueChange, options, searchPlaceholder: _search, emptyText: _empty, ...rest }: ScenarioPickerProps) {
  return (
    <select {...rest} value={value} onChange={(e) => onValueChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

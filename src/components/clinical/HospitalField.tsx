import { useState } from 'react'

/** Which hospital an account works for. The server keeps other hospitals' patients out of its reach. */
export function HospitalField({ name, hospital, known, busy, onSave }: {
  name: string
  hospital: string | null
  known: readonly string[]
  busy: boolean
  onSave: (hospital: string | null) => void
}) {
  const [value, setValue] = useState(hospital ?? '')
  const next = value.trim()
  const list = `hospitals-${name.replace(/\W+/g, '-')}`
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
        Hospital of {name}
        <input value={value} maxLength={60} list={list} placeholder="None" onChange={(event) => setValue(event.target.value)}
          className="mt-1.5 block min-h-[44px] w-full rounded-xl px-3 text-sm"
          style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--separator-strong)', color: 'var(--text-primary)' }} />
        <datalist id={list}>{known.map((one) => <option key={one} value={one} />)}</datalist>
      </label>
      <button type="button" data-pmd-native="true" disabled={busy || next === (hospital ?? '')} onClick={() => onSave(next || null)}
        className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45">
        Save hospital
      </button>
    </div>
  )
}

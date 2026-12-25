import { useEffect, useRef, useState } from 'react'
import { api, GalatApi } from '../../lib/api'
import { SearchableSelect } from '../ui/SearchableSelect'

// Intake hasil lab oleh perawat/staf lab untuk pasien yang DITUGASKAN. Server menegakkan penugasan; formulir hanya menawarkan pasien yang ditugaskan.
// Tidak menafsirkan nilai dan tidak menebak rentang rujukan.
export function StaffIntakeForm({ onSaved }: { onSaved: () => void }) {
  const [patients, setPatients] = useState<string[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [patientId, setPatientId] = useState('')
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('')
  const [collectedAt, setCollectedAt] = useState('')
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  useEffect(() => {
    let alive = true
    api.staffMine().then((a) => { if (alive) { const ids = [...new Set(a)].sort(); setPatients(ids); setPatientId((p) => p || (ids.length === 1 ? ids[0] : '')) } })
      .catch(() => { if (alive) setLoadError(true) })
    return () => { alive = false }
  }, [])

  const numeric = Number(value)
  const valid = Boolean(patientId) && name.trim().length > 0 && value.trim() !== '' && Number.isFinite(numeric) && /^\d{4}-\d{2}-\d{2}$/.test(collectedAt)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setMsg(null)
    try {
      await api.labResultCreate({ patientId, source: 'lab-intake', item: { name: name.trim(), value: numeric, ...(unit.trim() ? { unit: unit.trim() } : {}), collectedAt } })
      setMsg({ kind: 'ok', text: 'Result recorded.' })
      setName('')
      setValue('')
      setUnit('')
      onSaved()
    } catch (err) {
      setMsg({ kind: 'error', text: err instanceof GalatApi && err.status === 403 ? 'You are not assigned to this patient.' : 'Could not record this result.' })
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Record a lab result"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-card space-y-4 p-5 sm:p-6"
    >
      <h2 className="pmd-type-title text-base font-semibold">Record a result</h2>
      {patients === null && !loadError && (
        <p role="status" className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Loading assigned patients…
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
          Could not load your assigned patients.
        </p>
      )}
      {patients !== null && patients.length === 0 && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          No patients are assigned to you yet. Ask the owner to assign one.
        </p>
      )}
      {patients !== null && patients.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Patient
            <SearchableSelect
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              {patients.length > 1 && <option value="">Choose a patient</option>}
              {patients.map((p) => <option key={p} value={p}>{p}</option>)}
            </SearchableSelect>
          </label>
          <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Test name
            <input
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </label>
          <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Value
            <input
              value={value}
              inputMode="decimal"
              onChange={(e) => setValue(e.target.value)}
              className="pmd-surface-grouped pmd-num mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </label>
          <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Unit (optional)
            <input
              value={unit}
              maxLength={24}
              onChange={(e) => setUnit(e.target.value)}
              className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </label>
          <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Collected on
            <input
              type="date"
              value={collectedAt}
              onChange={(e) => setCollectedAt(e.target.value)}
              className="pmd-surface-grouped pmd-num mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </label>
        </div>
      )}
      {patients !== null && patients.length > 0 && (
        <button
          type="submit"
          data-pmd-native="true"
          disabled={!valid || busy}
          className="pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy ? 'Saving…' : 'Record result'}
        </button>
      )}
      {msg && (
        <p
          role={msg.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs font-medium ${msg.kind === 'error' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}
        >
          {msg.text}
        </p>
      )}
    </form>
  )
}

import { useMemo, useState } from 'react'
import type { LocalPatient, OfflineEncounter } from '../model/types.ts'
import type { Strings } from './strings.ts'

const STATUS: Record<OfflineEncounter['status'], keyof Strings> = {
  draft: 'statusDraft', queued: 'statusQueued', synced: 'statusSynced', conflict: 'statusConflict', rejected: 'statusRejected',
}

function ageText(p: LocalPatient, today: string): string {
  const y = Number(today.slice(0, 4))
  if (p.dob) return `${y - Number(p.dob.slice(0, 4))} th`
  if (p.birthYearEstimate) return `±${y - p.birthYearEstimate} th`
  return ''
}

interface Props {
  s: Strings
  patients: LocalPatient[]
  encounters: OfflineEncounter[]
  today: string
  onRegister(p: { name: string; sex?: 'L' | 'P'; dob?: string; birthYearEstimate?: number; village?: string }): Promise<string | null>
  onOpenEncounter(patientId: string, encounterId?: string): void
}

export function PatientPanel({ s, patients, encounters, today, onRegister, onOpenEncounter }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', sex: '', dob: '', birthYear: '', village: '' })
  const [error, setError] = useState<string | null>(null)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? patients.filter((p) => p.name.toLowerCase().includes(q) || (p.village ?? '').toLowerCase().includes(q)) : patients
  }, [patients, query])
  const visitsOf = (pid: string) => encounters.filter((e) => e.patientId === pid)

  const submit = async () => {
    const by = form.birthYear.trim() ? Number(form.birthYear) : undefined
    const err = await onRegister({ name: form.name, sex: form.sex === 'L' || form.sex === 'P' ? form.sex : undefined, dob: form.dob || undefined, birthYearEstimate: by, village: form.village })
    if (err) { setError(err); return }
    setForm({ name: '', sex: '', dob: '', birthYear: '', village: '' }); setAdding(false); setError(null)
  }

  return (
    <section className="nu-panel" aria-label={s.patients}>
      <div className="nu-panel__head">
        <h2>{s.patients} <span className="nu-count">{patients.length}</span></h2>
        <button type="button" className="nu-btn nu-btn--primary" onClick={() => setAdding((a) => !a)}>{adding ? s.cancel : `+ ${s.newPatient}`}</button>
      </div>

      {adding && (
        <form className="nu-card nu-form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
          <label className="nu-field"><span>{s.name}</span><input required value={form.name} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="nu-seg" role="radiogroup" aria-label={s.sex}>
            {([['L', s.male], ['P', s.female], ['', s.unknown]] as const).map(([v, label]) => (
              <button key={v || 'u'} type="button" role="radio" aria-checked={form.sex === v} className={form.sex === v ? 'is-on' : ''} onClick={() => setForm({ ...form, sex: v })}>{label}</button>
            ))}
          </div>
          <div className="nu-grid2">
            <label className="nu-field"><span>{s.dob}</span><input type="date" max={today} value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></label>
            <label className="nu-field"><span>{s.birthYear}</span><input inputMode="numeric" disabled={Boolean(form.dob)} value={form.birthYear} onChange={(e) => setForm({ ...form, birthYear: e.target.value })} /></label>
          </div>
          <label className="nu-field"><span>{s.village}</span><input value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} /></label>
          {error && <p className="nu-error" role="alert">{s.invalid}: {error}</p>}
          <button type="submit" className="nu-btn nu-btn--primary nu-btn--block">{s.save}</button>
        </form>
      )}

      {patients.length > 5 && <input className="nu-search" type="search" placeholder={s.searchPatients} value={query} onChange={(e) => setQuery(e.target.value)} />}
      {patients.length === 0 && !adding && <p className="nu-empty">{s.noPatients}</p>}

      <ul className="nu-list">
        {list.map((p) => {
          const visits = visitsOf(p.id)
          const attention = visits.some((v) => v.status === 'conflict' || v.status === 'rejected')
          const open = selected === p.id
          return (
            <li key={p.id} className={`nu-item${open ? ' is-open' : ''}`}>
              <button type="button" className="nu-item__head" aria-expanded={open} onClick={() => setSelected(open ? null : p.id)}>
                <span className="nu-avatar" aria-hidden>{p.name.slice(0, 1).toUpperCase()}</span>
                <span className="nu-item__text">
                  <strong>{p.name}</strong>
                  <small>{[p.sex === 'L' ? s.male : p.sex === 'P' ? s.female : null, ageText(p, today), p.village].filter(Boolean).join(' · ')}</small>
                </span>
                {attention && <span className="nu-dot nu-dot--warn" aria-label={s.statusConflict} />}
                <span className="nu-chip">{visits.length}</span>
              </button>
              {open && (
                <div className="nu-item__body">
                  {visits.length === 0 && <p className="nu-empty">{s.noVisits}</p>}
                  {visits.map((v) => (
                    <button key={v.id} type="button" className="nu-visit" onClick={() => onOpenEncounter(p.id, v.id)}>
                      <span><strong>{v.draft.subjective.chiefComplaint || '—'}</strong><small>{new Date(v.updatedAt).toLocaleString()}</small></span>
                      <span className={`nu-status nu-status--${v.status}`}>{String(s[STATUS[v.status]])}</span>
                    </button>
                  ))}
                  <button type="button" className="nu-btn nu-btn--soft nu-btn--block" onClick={() => onOpenEncounter(p.id)}>+ {s.newVisit}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

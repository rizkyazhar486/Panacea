import { useCallback, useEffect, useRef, useState } from 'react'
import { api, GalatApi } from '../../lib/api'
import type { Role } from '../../lib/types'
import { HospitalField } from './HospitalField'

type Staf = { id: string; name: string; email: string; role: Role; hospital?: string | null; patientIds: string[] }
type Doctor = { id: string; name: string; hospital: string | null }
const ALASAN: Record<string, string> = {
  'not-eligible': 'This account cannot be changed (clinician, admin or owner accounts are never converted).',
  'not-found': 'Account not found.',
  'invalid-input': 'Check the values you entered.',
  'other-hospital': 'This patient belongs to another hospital, or the team works for a different one.',
  forbidden: 'Only the owner can manage staff access.',
}

// Owner-only: memberi/mencabut peran perawat atau lab dan menugaskan pasien (hak akses minimum). Server menegakkan semua aturan.
export function OwnerStaffPanel() {
  const [staff, setStaff] = useState<Staf[] | null>(null)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ id: string; name: string; role: Role }[] | null>(null)
  const [patientFor, setPatientFor] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  const load = useCallback(async () => {
    try { const r = await api.ownerStaff(); setStaff(r.staff); setDoctors(r.doctors ?? []); setLoadError(false) } catch { setLoadError(true) }
  }, [])
  useEffect(() => { void load() }, [load])

  const run = async (fn: () => Promise<void>) => {
    if (busy || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) {
      setMsg({ kind: 'error', text: e instanceof GalatApi ? (ALASAN[e.message] ?? 'The server rejected this request.') : 'Could not reach the server.' })
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }
  const search = () => run(async () => {
    const q = query.trim()
    if (q.length < 2) { setFound([]); return }
    setFound((await api.cariOrang(q)).filter((p) => p.role === 'pasien'))
  })
  const grant = (id: string, name: string, role: 'perawat' | 'lab') => run(async () => {
    await api.ownerStaffRole(id, role)
    setMsg({ kind: 'ok', text: `${name} is now ${role === 'perawat' ? 'a nurse' : 'lab staff'}.` })
    setFound(null)
    await load()
  })
  const revokeRole = (id: string) => run(async () => {
    await api.ownerStaffRole(id, 'pasien')
    setMsg({ kind: 'ok', text: 'Staff role removed; all patient access removed.' })
    await load()
  })
  const assign = (id: string, revoke: boolean) => run(async () => {
    const pid = (patientFor[id] ?? '').trim()
    if (!pid) { setMsg({ kind: 'error', text: 'Enter a patient ID first.' }); return }
    const r = await api.ownerStaffAssign(id, pid, revoke)
    setMsg({
      kind: 'ok',
      text: revoke
        ? (r.changed ? 'Patient access removed.' : 'That patient was not assigned.')
        : (r.changed ? 'Patient access granted.' : 'That patient was already assigned.'),
    })
    await load()
  })

  const saveHospital = (id: string, name: string, hospital: string | null) => run(async () => {
    const saved = await api.ownerStaffHospital(id, hospital)
    setMsg({ kind: 'ok', text: saved.hospital ? `${name} now works for ${saved.hospital} and sees only its patients.` : `${name} no longer belongs to a hospital.` })
    await load()
  })
  const known = [...new Set([...doctors, ...(staff ?? [])].flatMap((x) => x.hospital ?? []))].sort()

  return (
    <section
      aria-label="Manage lab staff"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-card space-y-4 p-5 sm:p-6"
    >
      <div>
        <h2 className="pmd-type-title text-base font-semibold">Nurse and lab staff</h2>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Staff see only the patients you assign. Removing a role removes all of its patient access.
        </p>
      </div>

      {loadError && <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">Could not load staff accounts.</p>}
      {doctors.length > 0 && (
        <details>
          <summary className="min-h-[44px] cursor-pointer text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Doctors and their hospitals ({doctors.length})</summary>
          <ul className="m-0 mt-2 list-none space-y-3 p-0">
            {doctors.map((d) => <li key={`${d.id}:${d.hospital}`} className="list-none"><HospitalField name={d.name} hospital={d.hospital} known={known} busy={busy} onSave={(h) => void saveHospital(d.id, d.name, h)} /></li>)}
          </ul>
        </details>
      )}
      {staff !== null && staff.length === 0 && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>No nurse or lab accounts yet.</p>
      )}
      {staff !== null && staff.length > 0 && (
        <ul className="m-0 list-none space-y-3 p-0">
          {staff.map((s) => (
            <li
              key={s.id}
              className="pmd-surface-grouped list-none space-y-3 p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p style={{ color: 'var(--text-primary)' }}>
                  <span className="font-semibold">{s.name}</span> · {s.role === 'perawat' ? 'Nurse' : 'Lab'} ·{' '}
                  <span className="pmd-num">{s.patientIds.length} patient{s.patientIds.length === 1 ? '' : 's'}</span>
                </p>
              </div>
              {s.patientIds.length > 0 && (
                <p className="break-all font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {s.patientIds.join(', ')}
                </p>
              )}
              <HospitalField key={`${s.id}:${s.hospital}`} name={s.name} hospital={s.hospital ?? null} known={known} busy={busy} onSave={(h) => void saveHospital(s.id, s.name, h)} />
              <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Patient ID for {s.name}
                <input
                  value={patientFor[s.id] ?? ''}
                  maxLength={96}
                  onChange={(e) => setPatientFor((p) => ({ ...p, [s.id]: e.target.value }))}
                  className="mt-1.5 block min-h-[44px] w-full rounded-xl px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--separator-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy}
                  onClick={() => void assign(s.id, false)}
                  className="pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Give patient access to {s.name}
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy}
                  onClick={() => void assign(s.id, true)}
                  className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Remove patient access from {s.name}
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy}
                  onClick={() => void revokeRole(s.id)}
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-45 dark:text-rose-300"
                >
                  Remove staff role from {s.name}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2.5 pt-2" style={{ borderTop: '1px solid var(--separator)' }}>
        <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Find an account by name to make staff
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </label>
        <button
          type="button"
          data-pmd-native="true"
          disabled={busy || query.trim().length < 2}
          onClick={() => void search()}
          className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
        >
          Search
        </button>
      </div>

      {found !== null && found.length === 0 && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>No patient accounts match.</p>
      )}
      {found !== null && found.length > 0 && (
        <ul className="m-0 list-none space-y-2 p-0">
          {found.map((p) => (
            <li
              key={p.id}
              className="pmd-surface-grouped flex list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
            >
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
              <span className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy}
                  onClick={() => void grant(p.id, p.name, 'perawat')}
                  className="pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Make nurse: {p.name}
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy}
                  onClick={() => void grant(p.id, p.name, 'lab')}
                  className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Make lab staff: {p.name}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {msg && (
        <p
          role={msg.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs font-medium ${msg.kind === 'error' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}
        >
          {msg.text}
        </p>
      )}
    </section>
  )
}

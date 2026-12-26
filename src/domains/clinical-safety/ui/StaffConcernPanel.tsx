// Perawat dan staf lab melaporkan kekhawatiran tentang pasien yang ditugaskan, tanpa perlu rencana pemantauan atau tanda vital,
// lalu melihat apakah sudah ada klinisi yang menanganinya. Tidak ada jawaban atau pasien yang dipilihkan.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, GalatApi } from '../../../lib/api'
import { DISPOSITION_QUESTIONS, LEVEL_LABEL, buildConcern, concernSavedText, concernStatusText, parseSafetyEvents, safetyErrorText, type Answer, type ConcernDraft, type SafetyEventRow, EMPTY_CONCERN } from '../model/safetyDuties'
import { SafetyField, SafetySelect } from './SafetyDutiesPanel'

const TOMBOL = 'min-h-11 rounded-lg border border-brand px-3 py-2 text-xs font-bold text-brand-dark disabled:opacity-40'
type Muat = { state: 'loading' } | { state: 'error' } | { state: 'ready'; patients: string[]; events: SafetyEventRow[] }

export function StaffConcernPanel() {
  const [muat, setMuat] = useState<Muat>({ state: 'loading' })
  const [d, setD] = useState<ConcernDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const [hasil, setHasil] = useState<{ alert: boolean; text: string } | null>(null)
  const jalan = useRef(false), urutan = useRef(0)

  const reload = useCallback(async () => {
    const giliran = ++urutan.current
    let baru: Muat = { state: 'error' }
    try {
      const [ids, e] = await Promise.all([api.staffMine(), api.safetyEvents()])
      const events = parseSafetyEvents(e)
      if (events) baru = { state: 'ready', patients: [...new Set(ids)].sort(), events }
    } catch { /* gagal memuat = galat, bukan kosong */ }
    if (giliran === urutan.current) setMuat(baru)
  }, [])
  useEffect(() => {
    void reload()
    // Tanggapan klinisi datang dari layar lain, jadi daftar ini ikut diperbarui.
    const t = window.setInterval(() => void reload(), 60_000), u = urutan
    return () => { window.clearInterval(t); u.current++ }
  }, [reload])

  const body = d && buildConcern(d)
  async function kirim(ev: FormEvent) {
    ev.preventDefault()
    if (!body || jalan.current) return
    jalan.current = true; setBusy(true); setGalat(''); setHasil(null)
    try { setHasil(concernSavedText(await api.safetyEventRaise(body))); setD(null) }
    catch (e) { setGalat(e instanceof GalatApi ? safetyErrorText(e.message) : 'Could not reach the server, so nobody may have been called. Call a clinician yourself, then check the list below before trying again.') }
    finally { await reload(); jalan.current = false; setBusy(false) }
  }
  const mulai = (patients: string[]) => { setHasil(null); setGalat(''); setD({ ...EMPTY_CONCERN, patientId: patients.length === 1 ? patients[0] : '' }) }
  const set = <K extends keyof ConcernDraft>(k: K) => (v: ConcernDraft[K]) => setD((x) => x && { ...x, [k]: v })

  const isi = () => {
    if (muat.state === 'loading') return <p role="status" className="mt-2 text-xs text-neutral-500">Loading concerns…</p>
    const siap = muat.state === 'ready' ? muat : null
    return (
      <>
        {!siap && <div role="alert" className="mt-2 text-xs text-red-600"><p>Concerns could not be loaded, so do not assume there are none, and call a clinician if you are worried now.</p><button type="button" className={`${TOMBOL} mt-1`} onClick={() => void reload()}>Try again</button></div>}
        {hasil && <p role={hasil.alert ? 'alert' : 'status'} className={`mt-2 text-xs ${hasil.alert ? 'font-bold text-red-600' : ''}`}>{hasil.text}</p>}
        {galat && <p role="alert" className="mt-2 text-xs font-bold text-red-600">{galat}</p>}
        {siap && siap.patients.length === 0 && <p className="mt-2 text-xs text-neutral-500">No patients are assigned to you, so call a clinician if you are worried about someone.</p>}
        {d && (
          <form className="mt-2 space-y-2" aria-label="Report a concern" onSubmit={(ev) => void kirim(ev)}>
            <p className="text-xs font-semibold">In an emergency, call for help first and record it afterwards.</p>
            <SafetySelect label="Patient" value={d.patientId} onChange={set('patientId')}><option value="">Choose</option>{(siap?.patients ?? [d.patientId].filter(Boolean)).map((p) => <option key={p} value={p}>{p}</option>)}</SafetySelect>
            <SafetyField label="What you noticed" value={d.findings} onChange={set('findings')} />
            <SafetyField label="Why it worries you" value={d.rationale} onChange={set('rationale')} />
            <SafetyField label="What you need from the clinician" value={d.requiredResponse} onChange={set('requiredResponse')} />
            <div className="grid gap-2 sm:grid-cols-2">{DISPOSITION_QUESTIONS.map((q) => (
              <SafetySelect key={q.id} label={q.label} value={d.answers[q.id]} onChange={(v) => set('answers')({ ...d.answers, [q.id]: v as Answer })}><option value="unknown">Not sure</option><option value="yes">Yes</option><option value="no">No</option></SafetySelect>
            ))}</div>
            <p className="text-xs text-neutral-500">“Not sure” is a fine answer and is never counted as safe.</p>
            <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy || !body} className={TOMBOL}>{busy ? 'Sending…' : 'Send to the care team'}</button><button type="button" className={TOMBOL} onClick={() => setD(null)}>Cancel</button></div>
          </form>
        )}
        {siap && !d && siap.patients.length > 0 && <button type="button" className={`${TOMBOL} mt-2`} onClick={() => mulai(siap.patients)}>Report a concern</button>}
        {siap && siap.events.length > 0 && (
          <ul className="mt-3 space-y-2">{siap.events.map((e) => (
            <li key={e.id} className="rounded-lg bg-neutral-50 p-3 text-xs dark:bg-white/5" data-staff-concern={e.status}>
              <p className="font-bold">Patient {e.patientId} · {LEVEL_LABEL[e.level]}{e.overdue ? ' · Overdue' : ''}</p>
              <p className="mt-1">{e.findings}</p>
              <p className="mt-1">Needed: {e.requiredResponse}</p>
              <p className="mt-1 font-semibold">{concernStatusText(e)}</p>
            </li>
          ))}</ul>
        )}
        {siap && siap.patients.length > 0 && siap.events.length === 0 && <p className="mt-2 text-xs text-neutral-500">No open concerns are written here, which does not mean every patient is safe.</p>}
      </>
    )
  }
  return <section aria-label="Patient concerns" className="rounded-xl border border-neutral-200 p-4 dark:border-white/15" data-staff-concerns><h2 className="text-sm font-semibold">Worried about a patient?</h2>{isi()}</section>
}

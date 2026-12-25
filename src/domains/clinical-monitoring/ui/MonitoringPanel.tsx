// Pemantauan pasien: klinisi menetapkan rencana, klinisi dan perawat mencatat pengukuran. Setiap kotak mulai kosong.
// Dipakai di halaman Pasien (satu pasien) dan meja perawat (semua pasien yang ditugaskan).
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, GalatApi } from '../../../lib/api'
import {
  ALERTNESS, ELIGIBILITY, EMPTY_OBSERVATION, EMPTY_PLAN, MEASURES, NUMBERS, everyText, labels, monitoringErrorText, monitoringWarning, parseMonitoring, readObservationDraft, readPlanDraft, readingText, savedText,
  type Monitoring, type Plan, type PlanDraft, type SavedReading, type Tri,
} from '../model/monitoring'

const KOTAK = 'mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm'
const TOMBOL = 'min-h-11 rounded-lg border border-brand px-3 py-2 text-xs font-bold text-brand-dark disabled:opacity-40'
const jam = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
const idBaru = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `obs-${Date.now()}-${Math.random().toString(36).slice(2)}`)

function Isian({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-xs font-semibold">{label}{children}</label> }
function Teks({ label, value, onChange, type = 'text', decimal }: { label: string; value: string; onChange: (v: string) => void; type?: 'text' | 'datetime-local'; decimal?: boolean }) {
  return <Isian label={label}><input type={type} inputMode={decimal ? 'decimal' : undefined} maxLength={type === 'text' ? 1000 : undefined} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={KOTAK} /></Isian>
}
function Pilih({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return <Isian label={label}><select value={value} onChange={(e) => onChange(e.target.value)} className={KOTAK}>{children}</select></Isian>
}
const pesan = (e: unknown) => (e instanceof GalatApi ? monitoringErrorText(e.message) : 'Could not reach the server, so this may not be saved. Try again; it will not be saved twice.')

function CatatPengukuran({ plan, onSaved }: { plan: Plan; onSaved: () => Promise<void> }) {
  const [d, setD] = useState(EMPTY_OBSERVATION)
  const [id, setId] = useState(idBaru)
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const [hasil, setHasil] = useState<SavedReading | null>(null)
  const jalan = useRef(false)
  const cek = readObservationDraft(d, plan.measurements, new Date())
  const set = (k: keyof typeof EMPTY_OBSERVATION) => (v: string) => { setHasil(null); setD((x) => ({ ...x, [k]: v })) }
  const mulai = Object.values(d).some((v) => v.trim())

  async function simpan(e: FormEvent) {
    e.preventDefault()
    const { body } = readObservationDraft(d, plan.measurements, new Date())
    if (!body || jalan.current) return
    jalan.current = true; setBusy(true); setGalat('')
    try {
      const jawab = savedText(await api.monitoringObserve(plan.id, { id, ...body }))
      setHasil(jawab ?? { tone: 'alert', lines: ['Saved, but the server’s answer could not be read. Check the patient yourself.'] })
      setD(EMPTY_OBSERVATION); setId(idBaru())
      await onSaved()
    } catch (err) { setGalat(pesan(err)) } finally { jalan.current = false; setBusy(false) }
  }
  return (
    <form onSubmit={(e) => void simpan(e)} className="mt-3 space-y-2" aria-label="Record a reading">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {NUMBERS.flatMap((n) => [<Teks key={n.key} label={`${n.label} (${n.unit})`} value={d[n.key]} onChange={set(n.key)} decimal />, ...(n.key === 'systolic' ? [<Teks key="diastolic" label="Diastolic (mmHg)" value={d.diastolic} onChange={set('diastolic')} decimal />] : [])])}
        <Pilih label="Oxygen" value={d.onOxygen} onChange={set('onOxygen')}><option value="">Not recorded</option><option value="no">Room air</option><option value="yes">On oxygen</option></Pilih>
        <Pilih label="Alertness" value={d.consciousness} onChange={set('consciousness')}><option value="">Not recorded</option>{ALERTNESS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</Pilih>
        <Teks label="Time measured (empty means now)" type="datetime-local" value={d.takenAt} onChange={set('takenAt')} />
      </div>
      <Teks label="Anything that worries you (calls the care team)" value={d.concern} onChange={set('concern')} />
      {cek.invalid.length > 0 && <p role="alert" className="text-xs text-red-600">Check these values: {labels(cek.invalid)}.</p>}
      {mulai && cek.missing.length > 0 && <p className="text-xs text-neutral-500">Not measured: {labels(cek.missing)}. You can still save, but the planned reading stays due.</p>}
      {galat && <p role="alert" className="text-xs text-red-600">{galat}</p>}
      {hasil && <div role={hasil.tone === 'alert' ? 'alert' : 'status'} className={`text-xs ${hasil.tone === 'alert' ? 'font-bold text-red-600' : ''}`}>{hasil.lines.map((l) => <p key={l}>{l}</p>)}</div>}
      <button type="submit" disabled={busy || !cek.body} className={TOMBOL}>{busy ? 'Saving…' : 'Save reading'}</button>
    </form>
  )
}

function KartuRencana({ plan, on, clinician, showPatient, reload }: { plan: Plan; on: boolean; clinician: boolean; showPatient: boolean; reload: () => Promise<void> }) {
  const [akhiri, setAkhiri] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const selesai = async () => {
    if (!akhiri?.trim() || busy) return
    setBusy(true); setGalat('')
    try { await api.monitoringEnd(plan.id, akhiri.trim()) } catch (e) { setGalat(pesan(e)) } finally { await reload(); setBusy(false) }
  }
  const terlambat = plan.missedIntervals > 0
  return (
    <li className="rounded-lg bg-neutral-50 p-3 text-xs dark:bg-white/5" data-monitoring-plan={terlambat ? 'late' : 'due'}>
      {showPatient && <p className="font-bold">Patient {plan.patientId}</p>}
      <p className={`font-bold ${terlambat ? 'text-red-600' : ''}`}>{terlambat ? `Reading late. ${plan.missedIntervals} missed.` : `Next reading: ${plan.nextDueAt ? jam(plan.nextDueAt) : 'not known'}`}</p>
      {terlambat && plan.nextDueAt && <p>It was due {jam(plan.nextDueAt)}. The patient’s condition since then is not known.</p>}
      <p className="mt-1">{everyText(plan.everyMinutes)} until {jam(plan.until)}. {plan.reason}</p>
      <p className="text-neutral-500">Set by: {plan.basis} · Measure: {labels(plan.measurements)}</p>
      <p className="mt-1">{plan.lastScore ? `Last NEWS2 score: ${plan.lastScore.score}, ${jam(plan.lastScore.at)}` : 'No NEWS2 score yet.'}</p>
      {plan.recent.length > 0 && <ul className="mt-1 space-y-1">{plan.recent.map((r, i) => <li key={`${r.takenAt}-${i}`}><span className="font-semibold">{jam(r.takenAt)}{r.byStaff ? '' : ' · from the patient'}</span>: {readingText(r)}</li>)}</ul>}
      {on && <CatatPengukuran plan={plan} onSaved={reload} />}
      {clinician && (akhiri === null
        ? <button type="button" className={`${TOMBOL} mt-3`} onClick={() => setAkhiri('')}>End this plan</button>
        : <div className="mt-3 space-y-2">
            <Teks label="Why monitoring can stop" value={akhiri} onChange={setAkhiri} />
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !akhiri.trim()} className={TOMBOL} onClick={() => void selesai()}>End monitoring</button><button type="button" className={TOMBOL} onClick={() => setAkhiri(null)}>Keep monitoring</button></div>
          </div>)}
      {galat && <p role="alert" className="mt-1 text-red-600">{galat}</p>}
    </li>
  )
}

function RencanaBaru({ patientId, onDone }: { patientId: string; onDone: () => Promise<void> }) {
  const [d, setD] = useState<PlanDraft>(EMPTY_PLAN)
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const jalan = useRef(false)
  const cek = readPlanDraft(d, patientId, new Date())
  const set = <K extends keyof PlanDraft>(k: K) => (v: PlanDraft[K]) => setD((x) => ({ ...x, [k]: v }))
  async function kirim(e: FormEvent) {
    e.preventDefault()
    const { body } = readPlanDraft(d, patientId, new Date())
    if (!body || jalan.current) return
    jalan.current = true; setBusy(true); setGalat('')
    try { await api.monitoringStart(body); await onDone() } catch (err) { setGalat(pesan(err)) } finally { jalan.current = false; setBusy(false) }
  }
  return (
    <form onSubmit={(e) => void kirim(e)} className="mt-3 space-y-2" aria-label="Start monitoring">
      <Teks label="Why this patient is monitored" value={d.reason} onChange={set('reason')} />
      <fieldset className="text-xs"><legend className="font-semibold">What to measure each time</legend>
        <div className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">{MEASURES.map((m) => (
          <label key={m.key} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={d.measurements.includes(m.key)} onChange={(e) => set('measurements')(MEASURES.map((x) => x.key).filter((k) => (k === m.key ? e.target.checked : d.measurements.includes(k))))} />{m.label}</label>
        ))}</div>
      </fieldset>
      <div className="grid gap-2 sm:grid-cols-3">
        <Teks label="How often" value={d.every} onChange={set('every')} decimal />
        <Pilih label="Unit" value={d.unit} onChange={(v) => set('unit')(v as PlanDraft['unit'])}><option value="">Choose</option><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></Pilih>
        <Teks label="Until" type="datetime-local" value={d.until} onChange={set('until')} />
      </div>
      <Teks label="Who or what set this schedule" value={d.basis} onChange={set('basis')} />
      <div className="grid gap-2 sm:grid-cols-3">{ELIGIBILITY.map((q) => (
        <Pilih key={q.id} label={q.label} value={d[q.id]} onChange={(v) => set(q.id)(v as Tri)}><option value="unknown">Not sure</option><option value="yes">Yes</option><option value="no">No</option></Pilih>
      ))}</div>
      <p className="text-xs text-neutral-500">“Not sure” means no NEWS2 score, but your own limits and any recorded concern still call the team.</p>
      <details className="text-xs"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">Limits for this patient (optional)</summary>
        <div className="grid gap-2">{NUMBERS.map((n) => { const l = d.limits[n.key] ?? { min: '', max: '' }; return (
          <div key={n.key} className="grid grid-cols-2 gap-2">
            <Teks label={`${n.label} below (${n.unit})`} value={l.min} decimal onChange={(v) => set('limits')({ ...d.limits, [n.key]: { ...l, min: v } })} />
            <Teks label={`${n.label} above (${n.unit})`} value={l.max} decimal onChange={(v) => set('limits')({ ...d.limits, [n.key]: { ...l, max: v } })} />
          </div>) })}
          <Teks label="Call the team if the score rises by" value={d.risesBy} onChange={set('risesBy')} decimal />
          <Teks label="Respond to an alert within (minutes)" value={d.respondWithin} onChange={set('respondWithin')} decimal />
        </div>
      </details>
      <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={d.acceptPatientReadings} onChange={(e) => set('acceptPatientReadings')(e.target.checked)} />Readings the patient sends count as the planned reading</label>
      {cek.problems.length > 0 && <p className="text-xs text-neutral-500">Still needed: {cek.problems.join('; ')}.</p>}
      {galat && <p role="alert" className="text-xs text-red-600">{galat}</p>}
      <button type="submit" disabled={busy || !cek.body} className={TOMBOL}>{busy ? 'Saving…' : 'Start monitoring'}</button>
    </form>
  )
}

type Muat = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: Monitoring }
/** `patientId` kosong = semua pasien yang ditugaskan. Pasang dengan `key` pasien supaya isian tidak pindah ke pasien lain. */
export function MonitoringPanel({ patientId, clinician }: { patientId?: string; clinician: boolean }) {
  const [muat, setMuat] = useState<Muat>({ state: 'loading' })
  const [baru, setBaru] = useState(false)
  const urutan = useRef(0)
  const reload = useCallback(async () => {
    const giliran = ++urutan.current
    let hasil: Muat = { state: 'error' }
    try { const data = parseMonitoring(await api.monitoringPlans(patientId)); if (data) hasil = { state: 'ready', data } } catch { /* gagal memuat = galat, bukan kosong */ }
    if (giliran === urutan.current) setMuat(hasil)
  }, [patientId])
  useEffect(() => {
    void reload()
    // Jadwal dan keadaan pemantau berubah sendiri, jadi layar yang dibiarkan terbuka ikut diperbarui.
    const t = window.setInterval(() => void reload(), 60_000), u = urutan
    return () => { window.clearInterval(t); u.current++ }
  }, [reload])

  const isi = () => {
    if (muat.state === 'loading') return <p role="status" className="mt-2 text-xs text-neutral-500">Loading monitoring…</p>
    if (muat.state === 'error') return <div role="alert" className="mt-2 text-xs text-red-600"><p>Monitoring could not be loaded, so do not assume nothing is late.</p><button type="button" className={`${TOMBOL} mt-1`} onClick={() => void reload()}>Try again</button></div>
    const { data } = muat, peringatan = monitoringWarning(data), aktif = data.plans.filter((p) => !p.ended)
    return (
      <>
        {peringatan && <p role="alert" className="mt-2 text-xs font-bold text-red-600">{peringatan}</p>}
        {aktif.length === 0 && <p className="mt-2 text-xs text-neutral-500">{patientId ? 'No monitoring plan for this patient.' : 'None of your assigned patients has a monitoring plan.'}</p>}
        <ul className="mt-2 space-y-2">{aktif.map((p) => <KartuRencana key={p.id} plan={p} on={data.on} clinician={clinician} showPatient={!patientId} reload={reload} />)}</ul>
        {clinician && patientId && data.on && aktif.length === 0 && (baru
          ? <><RencanaBaru patientId={patientId} onDone={async () => { setBaru(false); await reload() }} /><button type="button" className={`${TOMBOL} mt-2`} onClick={() => setBaru(false)}>Cancel</button></>
          : <button type="button" className={`${TOMBOL} mt-2`} onClick={() => setBaru(true)}>Start monitoring</button>)}
      </>
    )
  }
  return <section aria-label="Patient monitoring" className="rounded-xl border border-neutral-200 p-4 dark:border-white/15" data-patient-monitoring><h2 className="text-sm font-semibold">Patient monitoring</h2>{isi()}</section>
}

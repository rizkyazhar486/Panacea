// Panel kewajiban keselamatan di rekam pasien: lihat yang belum selesai, laporkan kekhawatiran, dan catat hasilnya.
// Semua isian ditulis klinisi; panel tidak mengusulkan jawaban dan tidak memberi saran klinis.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, GalatApi } from '../../../lib/api'
import { DISPOSITION_QUESTIONS, LEVEL_LABEL, OUTCOMES, parseDuties, parseSafetyEvents, reasonLabel, safetyErrorText, type Answer, type Clinician, type DispositionQuestionId, type Duty, type SafetyEventRow } from '../model/safetyDuties'

type Loaded = { duties: Duty[]; clinicians: Clinician[]; events: SafetyEventRow[] }
export type SafetyLoad = { state: 'loading' } | { state: 'error' } | ({ state: 'ready' } & Loaded)

export function useSafetyDuties(patientId: string, enabled: boolean) {
  const [load, setLoad] = useState<SafetyLoad>({ state: 'loading' })
  const urutan = useRef(0)
  const reload = useCallback(async () => {
    if (!enabled) return
    const giliran = ++urutan.current
    try {
      const [d, e] = await Promise.all([api.safetyObligations(patientId), api.safetyEvents(patientId)])
      const duties = parseDuties(d), events = parseSafetyEvents(e)
      if (giliran === urutan.current) setLoad(duties && events ? { state: 'ready', ...duties, events } : { state: 'error' })
    } catch { if (giliran === urutan.current) setLoad({ state: 'error' }) }
  }, [patientId, enabled])
  // Ganti pasien: daftar pasien sebelumnya tidak boleh tersisa di layar.
  useEffect(() => { setLoad({ state: 'loading' }); void reload(); return () => { urutan.current++ } }, [reload])
  return { load, reload }
}

const KOTAK = 'mt-1 w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm'
const TOMBOL = 'min-h-11 rounded-lg border border-brand px-3 py-2 text-xs font-bold text-brand-dark disabled:opacity-40'
export function SafetyField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="block text-xs font-semibold">{label}<textarea rows={2} maxLength={1000} value={value} onChange={(e) => onChange(e.target.value)} className={KOTAK} /></label>
}
export function SafetySelect({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return <label className="block text-xs font-semibold">{label}<select value={value} onChange={(e) => onChange(e.target.value)} className={`${KOTAK} min-h-11`}>{children}</select></label>
}

const KOSONG_LAPOR = { findings: '', rationale: '', requiredResponse: '', dueAt: '', dueBasis: '' }
const TIDAK_TAHU = Object.fromEntries(DISPOSITION_QUESTIONS.map((q) => [q.id, 'unknown'])) as Record<DispositionQuestionId, Answer>
const KOSONG_HASIL = { action: '', informed: '', outcome: '', note: '', rationale: '', evidence: '', plan: '', reason: '' }

export function SafetyDutiesPanel({ patientId, userId, load, reload }: { patientId: string; userId: string | undefined; load: SafetyLoad; reload: () => Promise<void> }) {
  const [lapor, setLapor] = useState<typeof KOSONG_LAPOR | null>(null)
  const [jawab, setJawab] = useState(TIDAK_TAHU)
  const [buka, setBuka] = useState<{ id: string; mode: 'resolve' | 'dismiss' | 'reopen' } | null>(null)
  const [isi, setIsi] = useState(KOSONG_HASIL)
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const jalan = useRef(false)

  async function kirim(kerja: () => Promise<unknown>, selesai?: () => void) {
    if (jalan.current) return
    jalan.current = true; setBusy(true); setGalat('')
    try { await kerja(); selesai?.() }
    catch (e) { setGalat(e instanceof GalatApi ? safetyErrorText(e.message) : 'Could not reach the server. Nothing was confirmed.') }
    finally { await reload(); jalan.current = false; setBusy(false) }
  }
  const tutupForm = () => { setBuka(null); setIsi(KOSONG_HASIL) }
  const maju = (e: SafetyEventRow, to: string, lain: Record<string, unknown> = {}) => api.safetyEventAdvance(e.id, { to, expectedStatus: e.status, ...lain })
  async function selesaikan(e: SafetyEventRow) {
    // Tiap catatan dikosongkan setelah tersimpan, supaya mencoba lagi tidak menggandakannya.
    if (isi.action.trim()) { await api.safetyEventEntry(e.id, { kind: 'action', text: isi.action }); setIsi((x) => ({ ...x, action: '' })) }
    if (isi.informed.trim()) { await api.safetyEventEntry(e.id, { kind: 'patient-informed', text: isi.informed }); setIsi((x) => ({ ...x, informed: '' })) }
    await maju(e, 'resolved', { resolution: { outcome: isi.outcome, note: isi.note } })
  }

  if (load.state === 'loading') return <p className="mt-2 text-xs text-neutral-500">Checking open safety items…</p>
  if (load.state === 'error') return (
    <div role="alert" className="mt-2 text-xs text-red-600">
      <p>Open safety items could not be loaded, so do not assume there are none.</p>
      <button type="button" className={`${TOMBOL} mt-1`} onClick={() => void reload()}>Try again</button>
    </div>
  )
  const nama = (id: string | null) => (id ? load.clinicians.find((c) => c.id === id)?.name ?? 'Another clinician' : 'Nobody yet')
  const lain = load.duties.filter((d) => d.kind !== 'safety-event')
  const set = (k: keyof typeof KOSONG_HASIL) => (v: string) => setIsi((x) => ({ ...x, [k]: v }))
  const setL = (k: keyof typeof KOSONG_LAPOR) => (v: string) => setLapor((x) => ({ ...(x ?? KOSONG_LAPOR), [k]: v }))
  const laporSiap = lapor && lapor.findings.trim() && lapor.rationale.trim() && lapor.requiredResponse.trim() && Boolean(lapor.dueAt) === Boolean(lapor.dueBasis.trim())

  return (
    <section aria-label="Open safety items" className="mt-3 rounded-xl border border-neutral-200 p-3" data-safety-duties>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Open safety items · {load.duties.length}</h3>
        {!lapor && <button type="button" className={TOMBOL} onClick={() => setLapor(KOSONG_LAPOR)}>Report a concern</button>}
      </div>
      {galat && <p role="alert" className="mt-1 text-xs text-red-600">{galat}</p>}
      {load.events.length === 0 && lain.length === 0 && <p className="mt-1 text-xs text-neutral-500">None recorded. This does not mean the patient is safe, only that nothing is written here.</p>}

      <ul className="mt-2 space-y-2">
        {load.events.map((e) => (
          <li key={e.id} className="rounded-lg bg-neutral-50 p-3 text-xs" data-safety-event={e.status}>
            <p className="font-bold">{LEVEL_LABEL[e.level]}{e.overdue ? ' · Overdue' : ''}</p>
            <p className="mt-1">{e.findings}</p>
            <p className="mt-1">Needed: {e.requiredResponse}</p>
            <p className="mt-1 text-neutral-500">Responsible: {nama(e.ownerId)} · Due: {e.dueAt ? new Date(e.dueAt).toLocaleString('en-US') : 'not set'}{e.missing.includes('patient-informed') ? ' · Patient not told yet' : ''}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {e.status === 'open' && <button type="button" disabled={busy} className={TOMBOL} onClick={() => void kirim(() => maju(e, 'acknowledged'))}>Take this on</button>}
              {e.status === 'acknowledged' && <button type="button" disabled={busy} className={TOMBOL} onClick={() => void kirim(() => maju(e, 'acting'))}>Start acting</button>}
              {e.status === 'acting' && <button type="button" disabled={busy} className={TOMBOL} onClick={() => { setIsi(KOSONG_HASIL); setBuka({ id: e.id, mode: 'resolve' }) }}>Record the outcome</button>}
              {['open', 'acknowledged', 'acting'].includes(e.status) && !(e.source === 'close-override' && e.raisedBy === userId) && <button type="button" disabled={busy} className={TOMBOL} onClick={() => { setIsi(KOSONG_HASIL); setBuka({ id: e.id, mode: 'dismiss' }) }}>Set aside</button>}
              {e.status === 'dismissed' && e.dismissedBy !== userId && <button type="button" disabled={busy} className={TOMBOL} onClick={() => void kirim(() => maju(e, 'dismissal_confirmed'))}>I agree, set aside</button>}
              {e.status === 'dismissed' && <button type="button" disabled={busy} className={TOMBOL} onClick={() => { setIsi(KOSONG_HASIL); setBuka({ id: e.id, mode: 'reopen' }) }}>Reopen</button>}
            </div>
            {e.status === 'dismissed' && e.dismissedBy === userId && <p className="mt-1 text-neutral-500">You set this aside. A different clinician confirms it.</p>}
            {buka?.id === e.id && (
              <div className="mt-2 space-y-2">
                {buka.mode === 'resolve' && <>
                  <SafetyField label="What was done" value={isi.action} onChange={set('action')} />
                  <SafetyField label="What the patient was told" value={isi.informed} onChange={set('informed')} />
                  <SafetySelect label="Outcome" value={isi.outcome} onChange={set('outcome')}><option value="">Choose</option>{OUTCOMES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</SafetySelect>
                  <SafetyField label="Outcome details" value={isi.note} onChange={set('note')} />
                  <button type="button" disabled={busy || !isi.outcome || !isi.note.trim()} className={TOMBOL} onClick={() => void kirim(() => selesaikan(e), tutupForm)}>Save outcome</button>
                </>}
                {buka.mode === 'dismiss' && <>
                  <SafetyField label="Why this is not a concern" value={isi.rationale} onChange={set('rationale')} />
                  <SafetyField label="What you checked" value={isi.evidence} onChange={set('evidence')} />
                  <SafetyField label="What happens instead" value={isi.plan} onChange={set('plan')} />
                  <button type="button" disabled={busy || !isi.rationale.trim() || !isi.evidence.trim() || !isi.plan.trim()} className={TOMBOL} onClick={() => void kirim(() => maju(e, 'dismissed', { dismissal: { rationale: isi.rationale, evidence: isi.evidence, alternativePlan: isi.plan } }), tutupForm)}>Save and set aside</button>
                </>}
                {buka.mode === 'reopen' && <>
                  <SafetyField label="Why it is reopened" value={isi.reason} onChange={set('reason')} />
                  <button type="button" disabled={busy || !isi.reason.trim()} className={TOMBOL} onClick={() => void kirim(() => maju(e, 'open', { reason: isi.reason }), tutupForm)}>Reopen item</button>
                </>}
                <button type="button" className={TOMBOL} onClick={tutupForm}>Cancel</button>
              </div>
            )}
          </li>
        ))}
        {lain.map((d) => (
          <li key={d.id} className="rounded-lg bg-neutral-50 p-3 text-xs"><p className="font-bold">{reasonLabel(d.reason)}</p><p className="mt-1">{d.kind === 'referral' ? 'Referral' : 'Lab result'}: {d.label}</p></li>
        ))}
      </ul>

      {lapor && (
        <form className="mt-3 space-y-2" onSubmit={(ev) => {
          ev.preventDefault()
          if (!laporSiap) return
          void kirim(() => api.safetyEventRaise({
            patientId, findings: lapor.findings, rationale: lapor.rationale, requiredResponse: lapor.requiredResponse, disposition: jawab,
            ...(lapor.dueAt ? { due: { at: new Date(lapor.dueAt).toISOString(), basis: lapor.dueBasis } } : {}),
          }), () => { setLapor(null); setJawab(TIDAK_TAHU) })
        }}>
          <SafetyField label="What you found" value={lapor.findings} onChange={setL('findings')} />
          <SafetyField label="Why it worries you" value={lapor.rationale} onChange={setL('rationale')} />
          <SafetyField label="What has to happen" value={lapor.requiredResponse} onChange={setL('requiredResponse')} />
          <div className="grid gap-2 sm:grid-cols-2">
            {DISPOSITION_QUESTIONS.map((q) => (
              <SafetySelect key={q.id} label={q.label} value={jawab[q.id]} onChange={(v) => setJawab((x) => ({ ...x, [q.id]: v as Answer }))}><option value="unknown">Not sure</option><option value="yes">Yes</option><option value="no">No</option></SafetySelect>
            ))}
            <label className="block text-xs font-semibold">Needed by (optional)<input type="datetime-local" value={lapor.dueAt} onChange={(e) => setL('dueAt')(e.target.value)} className={`${KOTAK} min-h-11`} /></label>
            <SafetyField label="Where that time comes from" value={lapor.dueBasis} onChange={setL('dueBasis')} />
          </div>
          <p className="text-xs text-neutral-500">“Not sure” is never counted as safe. In an emergency, act first and record afterwards.</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !laporSiap} className={TOMBOL}>Save concern</button>
            <button type="button" className={TOMBOL} onClick={() => setLapor(null)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  )
}

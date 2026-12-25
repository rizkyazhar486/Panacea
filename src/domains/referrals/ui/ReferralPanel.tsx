// Rujukan pasien: membuat, mencatat jawaban rumah sakit, penolakan, dan serah terima. Setiap kotak mulai kosong.
// Dipakai di halaman Pasien (satu pasien) dan meja perawat (semua pasien yang ditugaskan).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, GalatApi } from '../../../lib/api'
import { formatValue, parseLabResults } from '../../lab-results'
import { NEW_FIELDS, URGENCIES, CONSENTS, buildReferral, buildStep, fieldsFor, isFinished, lacksCapacity, parseReferrals, referralErrorText, statusText, stepsFor, type Draft, type Field, type LinkedResult, type Referral, type ReferralStatus, type Side } from '../model/referral'

const KOTAK = 'mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 text-sm'
const TOMBOL = 'min-h-11 rounded-lg border border-brand px-3 py-2 text-xs font-bold text-brand-dark disabled:opacity-40'
const jam = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
const pesan = (e: unknown) => (e instanceof GalatApi ? referralErrorText(e.message) : 'Could not reach the server, so this may not be saved. Check the list before trying again.')

function Isian({ field: f, value, onChange }: { field: Field; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-xs font-semibold">{f.label}{f.optional && !f.label.includes('(') ? ' (optional)' : ''}
      {f.options
        ? <select value={value} onChange={(e) => onChange(e.target.value)} className={KOTAK}><option value="">Choose</option>{f.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
        : <textarea rows={2} maxLength={f.max ?? 1000} value={value} onChange={(e) => onChange(e.target.value)} className={KOTAK} />}
    </label>
  )
}

/** Satu formulir untuk rujukan baru dan setiap langkah; isiannya hidup hanya selama formulir terbuka. */
function Formulir({ judul, fields, susun, kirim, onCancel, simpan }: { judul: string; fields: readonly Field[]; susun: (d: Draft) => { body: Record<string, unknown> | null; missing: string[] }; kirim: (body: Record<string, unknown>) => Promise<unknown>; onCancel: () => void; simpan: string }) {
  const [d, setD] = useState<Draft>({})
  const [busy, setBusy] = useState(false)
  const [galat, setGalat] = useState('')
  const jalan = useRef(false)
  const { body, missing } = susun(d)
  async function lanjut(e: FormEvent) {
    e.preventDefault()
    if (!body || jalan.current) return
    jalan.current = true; setBusy(true); setGalat('')
    try { await kirim(body) } catch (err) { setGalat(pesan(err)) } finally { jalan.current = false; setBusy(false) }
  }
  return (
    <form onSubmit={(e) => void lanjut(e)} className="mt-3 space-y-2" aria-label={judul}>
      <p className="text-xs font-bold">{judul}</p>
      {fields.map((f) => <Isian key={f.key} field={f} value={d[f.key] ?? ''} onChange={(v) => setD((x) => ({ ...x, [f.key]: v }))} />)}
      {fields.some((f) => f.options?.length === 0) && <p className="text-xs">No lab result is recorded for this patient yet. Record it at the lab desk first.</p>}
      {lacksCapacity(d) && <p role="alert" className="text-xs font-bold text-red-600">This cannot be recorded as a refusal. Cancel, then use “Doubt about decision capacity”.</p>}
      {missing.length > 0 && <p className="text-xs text-neutral-500">Still needed: {missing.join('; ')}.</p>}
      {galat && <p role="alert" className="text-xs text-red-600">{galat}</p>}
      <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy || !body} className={TOMBOL}>{busy ? 'Saving…' : simpan}</button><button type="button" disabled={busy} className={TOMBOL} onClick={onCancel}>Cancel</button></div>
    </form>
  )
}

function Kartu({ r, side, showPatient, results, reload }: { r: Referral; side: Side; showPatient: boolean; results: LinkedResult[]; reload: () => Promise<void> }) {
  const [buka, setBuka] = useState<ReferralStatus | null>(null)
  const langkah = stepsFor(r, side), dipilih = langkah.find((s) => s.to === buka)
  const urgensi = URGENCIES.find((u) => u.id === r.urgency)?.label
  const [galat, setGalat] = useState('')
  // Galat dipegang kartu: bila statusnya sudah lain, formulirnya hilang setelah muat ulang tetapi alasannya tetap terbaca.
  const kirim = async (body: Record<string, unknown>) => {
    setGalat('')
    try { await api.referralAdvance(r.id, body); setBuka(null) } catch (e) { setGalat(pesan(e)) } finally { await reload() }
  }
  return (
    <li className="rounded-lg bg-neutral-50 p-3 text-xs dark:bg-white/5" data-referral={r.status}>
      {showPatient && <p className="font-bold">Patient {r.patientId}</p>}
      <p className="font-bold">{statusText(r)}</p>
      {r.urgency === 'emergency' && !isFinished(r.status) && <p role="alert" className="font-bold text-red-600">Emergency. Follow your emergency procedure now; do not wait for this list.</p>}
      <p className="mt-1">{r.kind} · {urgensi ?? 'Urgency not recorded'}{r.transfer ? ' · Patient transfer' : ''} · {r.toFacility}</p>
      <p className="mt-1">{r.reason}</p>
      <p className="mt-1 text-neutral-500">Consent: {CONSENTS.find((c) => c.id === r.consent?.status)?.label ?? 'not recorded'}{r.lastStepAt ? ` · Last step ${jam(r.lastStepAt)}` : ''}</p>
      {r.acceptance && <p className="mt-1">Accepted by {r.acceptance.acceptedBy}, {r.acceptance.channel}, {jam(r.acceptance.at)}</p>}
      {r.handover && <p className="mt-1">Handed over to {r.handover.receivedBy}, {jam(r.handover.at)}</p>}
      {r.refusal && <p className="mt-1">Refused {jam(r.refusal.at)}: {r.refusal.declinedItem}. Reason: {r.refusal.patientReasons}</p>}
      {r.closeReason && ['declined', 'facility_unavailable', 'capacity_review', 'cancelled'].includes(r.status) && <p className="mt-1">Reason: {r.closeReason}</p>}
      {r.returnNote && <p className="mt-1">Answer: {r.returnNote}</p>}
      {r.attempts.map((a, i) => <p key={i} className="mt-1 text-neutral-500">Earlier attempt, {a.toFacility}: {a.reason}</p>)}
      {r.plan && <p className="mt-1">Instead: {r.plan.alternativePlan}. Follow-up: {r.plan.followUp}</p>}
      {dipilih
        ? <Formulir key={`${r.status}-${dipilih.to}`} judul={dipilih.label} fields={fieldsFor(r, dipilih.to, results)} susun={(d) => buildStep(r, dipilih.to, d, results)} kirim={kirim} onCancel={() => setBuka(null)} simpan="Save" />
        : langkah.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{langkah.map((s) => <button key={s.to} type="button" className={TOMBOL} onClick={() => { setGalat(''); setBuka(s.to) }}>{s.label}</button>)}</div>}
      {galat && <p role="alert" className="mt-1 text-red-600">{galat}</p>}
    </li>
  )
}

type Muat = { state: 'loading' } | { state: 'error' } | { state: 'ready'; referrals: Referral[]; results: Record<string, LinkedResult[]> }
/** `patientId` kosong = semua pasien yang ditugaskan. Pasang dengan `key` pasien supaya isian tidak pindah ke pasien lain. */
export function ReferralPanel({ patientId, side }: { patientId?: string; side: Side }) {
  const [muat, setMuat] = useState<Muat>({ state: 'loading' })
  const [baru, setBaru] = useState(false)
  const urutan = useRef(0)
  const reload = useCallback(async () => {
    const giliran = ++urutan.current
    let hasil: Muat = { state: 'error' }
    try {
      const [r, l] = await Promise.all([api.referralsList(patientId), api.labResultsList(patientId)])
      const referrals = parseReferrals(r), lab = parseLabResults(l)
      if (referrals && lab.ok) {
        const results: Record<string, LinkedResult[]> = {}
        for (const x of lab.records) (results[x.patientId] ??= []).push({ id: x.id, label: `${x.item.name} ${formatValue(x.item)}, ${x.item.collectedAt.slice(0, 10)}` })
        hasil = { state: 'ready', referrals, results }
      }
    } catch { /* gagal memuat = galat, bukan kosong */ }
    if (giliran === urutan.current) setMuat(hasil)
  }, [patientId])
  useEffect(() => { void reload(); const u = urutan; return () => { u.current++ } }, [reload])

  const isi = () => {
    if (muat.state === 'loading') return <p role="status" className="mt-2 text-xs text-neutral-500">Loading referrals…</p>
    if (muat.state === 'error') return <div role="alert" className="mt-2 text-xs text-red-600"><p>Referrals could not be loaded, so do not assume there are none.</p><button type="button" className={`${TOMBOL} mt-1`} onClick={() => void reload()}>Try again</button></div>
    const kartu = (r: Referral) => <Kartu key={r.id} r={r} side={side} showPatient={!patientId} results={muat.results[r.patientId] ?? []} reload={reload} />
    const terbuka = muat.referrals.filter((r) => !isFinished(r.status)), selesai = muat.referrals.filter((r) => isFinished(r.status))
    return (
      <>
        {terbuka.length === 0 && <p className="mt-2 text-xs text-neutral-500">{patientId ? 'No open referral is recorded for this patient.' : 'None of your assigned patients has an open referral on record.'}</p>}
        <ul className="mt-2 space-y-2">{terbuka.map(kartu)}</ul>
        {selesai.length > 0 && <details className="mt-2 text-xs"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">Finished referrals · {selesai.length}</summary><ul className="space-y-2">{selesai.map(kartu)}</ul></details>}
        {side === 'clinician' && patientId && (baru
          ? <Formulir judul="New referral" fields={NEW_FIELDS} susun={(d) => buildReferral(d, patientId)} onCancel={() => setBaru(false)} simpan="Create referral" kirim={async (body) => { try { await api.referralCreate(body); setBaru(false) } finally { await reload() } }} />
          : <button type="button" className={`${TOMBOL} mt-2`} onClick={() => setBaru(true)}>New referral</button>)}
      </>
    )
  }
  return <section aria-label="Referrals" className="rounded-xl border border-neutral-200 p-4 dark:border-white/15" data-referrals><h2 className="text-sm font-semibold">Referrals</h2>{isi()}</section>
}

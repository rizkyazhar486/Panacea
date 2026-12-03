import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { submitDailyAnamnesis, type ContinuousCarePlan, type DailyAnamnesisSubmissionInput } from '../../lib/continuousCareOperatingSystem'
import { JENIS_LAB } from '../../lib/lab'
import { evaluasiAturanLab, LABEL_KEADAAN, periksaAturanLab } from '../../lib/aturanLabDokter'
import type { LongitudinalPatientState } from '../../lib/panaceaLongitudinalState'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
import { SearchableSelect } from '../ui/SearchableSelect'

// Dokter menyusun cek harian untuk satu pasien (lewat izin yang sama dengan
// berbagi lab) dan membaca laporan. Prioritas/aturan terpicu DIHITUNG ULANG di
// sini oleh kernel dari jawaban mentah — bukan dipercaya dari pasien. Aturan
// hanya yang ditulis dokter sendiri; aplikasi tidak menambah red flag.
type Q = { id: string; prompt: string; kind: 'boolean' | 'number' | 'text'; required: boolean; tandai: boolean }
// Aturan atas nilai lab yang dibagikan: ditulis dokter, wajib rujukan bukti.
type AturanLab = { jenis: string; op: 'gte' | 'lte'; ambang: string; hari: string; bukti: string }
const PILIHAN_PENGUKURAN = [
  ...JENIS_LAB.map((x) => ({ id: `lab.${x.id}`, nama: `Lab · ${x.nama}`, satuan: x.satuan })),
  { id: 'vital.sbp', nama: 'Vital · Systolic BP', satuan: 'mmHg' },
  { id: 'vital.dbp', nama: 'Vital · Diastolic BP', satuan: 'mmHg' },
  { id: 'vital.hr', nama: 'Vital · Heart rate', satuan: 'bpm' },
  { id: 'vital.rr', nama: 'Vital · Respiratory rate', satuan: '/min' },
  { id: 'vital.temp', nama: 'Vital · Temperature', satuan: '°C' },
  { id: 'vital.spo2', nama: 'Vital · SpO₂', satuan: '%' },
  { id: 'vital.glucose', nama: 'Vital · Glucose', satuan: 'mg/dL' },
] as const
const LABEL_PRIORITAS = { routine: 'Routine', 'review-today': 'Review today', 'immediate-human-review': 'Review now' } as const

export function RencanaHarianDokter({ izinId, state }: { izinId: string; state?: LongitudinalPatientState }) {
  const [data, setData] = useState<{ plan: ContinuousCarePlan | null; unsignedPlan?: ContinuousCarePlan | null; reports: DailyAnamnesisSubmissionInput[] } | null>(null)
  const [dx, setDx] = useState({ code: '', display: '' })
  const [qs, setQs] = useState<Q[]>([{ id: 'q1', prompt: '', kind: 'boolean', required: true, tandai: false }])
  const [galat, setGalat] = useState<string | null>(null)
  const [aturanLab, setAturanLab] = useState<AturanLab[]>([])
  const muat = () => api.clinicianCare(izinId).then(setData).catch((e) => setGalat((e as Error).message))
  useEffect(() => { void muat() }, [izinId])

  const galatAturan = aturanLab.map(periksaAturanLab)
  const aturanSah = galatAturan.every((g) => Object.keys(g).length === 0)
  const [menyimpan, setMenyimpan] = useState(false)
  const simpan = () => { if (!aturanSah || menyimpan) return; setMenyimpan(true); return api.createCarePlan(izinId, {
    signIntent: true,
    diagnosisRefs: [{ system: 'local', code: dx.code || dx.display, display: dx.display, verificationStatus: 'provisional' }],
    questions: qs.map(({ id, prompt, kind, required }) => ({ id, prompt, kind, required })),
    patientReportedReviewRules: qs.filter((q) => q.kind === 'boolean' && q.tandai).map((q) => ({
      label: `Patient answered yes: ${q.prompt}`, questionId: q.id, operator: 'equals', value: true, priority: 'review-today',
      rationale: 'Clinician-authored: flag a "yes" answer for same-day review.',
    })),
    measurementReviewRules: aturanLab.map((a) => {
      const j = PILIHAN_PENGUKURAN.find((x) => x.id === a.jenis)!
      const ambang = Number(a.ambang.replace(',', '.'))
      return {
        metric: a.jenis, operator: a.op, threshold: ambang, unit: j.satuan, maxAgeDays: Number(a.hari),
        label: `${j.nama.replace(/^(Lab|Vital) · /, '')} ${a.op === 'gte' ? '≥' : '≤'} ${a.ambang} ${j.satuan}`, priority: 'review-today',
        rationale: a.jenis.startsWith('vital.') ? 'Clinician-authored vital review threshold; verified clinical measurements only.' : 'Clinician-authored lab review threshold.', evidenceRef: a.bukti.trim(),
      }
    }),
  }).then(() => { setGalat(null); void muat() }).catch((e) => setGalat((e as Error).message)).finally(() => setMenyimpan(false)) }

  if (!data) {
    return (
      <div className="mt-3 border-t border-white/10 pt-3" data-care-plan>
      <BatasKlaimKesehatan permukaan="care.doctor-daily-plan" />
        <h3 className="text-[12px] font-black">Daily follow-up</h3>
        {galat ? (
          <p role="alert" className="mt-1 text-[11px] font-bold text-amber-300">
            {galat} <button type="button" className="ml-1 underline" onClick={() => { setGalat(null); void muat() }}>Retry</button>
          </p>
        ) : <p className="mt-1 text-[11px] text-white/45">Loading…</p>}
      </div>
    )
  }
  const plan = data.plan ?? data.unsignedPlan
  const unsigned = !data.plan && !!data.unsignedPlan
  return (
    <div className="mt-3 border-t border-white/10 pt-3" data-care-plan>
      <h3 className="text-[12px] font-black">Daily follow-up</h3>
      {unsigned && <div role="status" className="mb-3 rounded-lg border border-amber-400/40 p-3 text-sm">
        <p>This saved plan is inactive until you review and sign its exact content below.</p>
        <details className="mt-2" open><summary>Review saved plan</summary>
          <p>Starts {plan?.activeFrom}{plan?.activeUntil ? ` · ends ${plan.activeUntil}` : ''} · daily</p>
          <ul>{plan?.diagnosisRefs.map((d, i) => <li key={i}>{d.display} · {d.code} · {d.verificationStatus}</li>)}</ul>
          <ul>{plan?.questions.map(q => <li key={q.id}>{q.prompt} · {q.kind}{q.unit ? ` · ${q.unit}` : ''}{q.required ? ' · required' : ''}{q.choices ? ` · ${q.choices.join(', ')}` : ''}</li>)}</ul>
          <ul>{plan?.patientReportedReviewRules.map(r => <li key={r.id}>{r.label}: {r.questionId} {r.operator} {String(r.value)} · {r.priority} · {r.rationale}</li>)}</ul>
          <ul>{plan?.measurementReviewRules.map(r => <li key={r.id}>{r.label}: {r.metric} {r.operator} {r.threshold} {r.unit} · {r.priority} · {r.rationale} · {r.evidenceRef}</li>)}</ul>
        </details>
        <button type="button" className="mt-2 min-h-11 rounded-full border px-4 font-bold" disabled={menyimpan} onClick={() => {
          if (!plan || menyimpan) return
          setMenyimpan(true)
          void api.createCarePlan(izinId, { signIntent: true, existingPlanId: plan.id })
            .then(() => { setGalat(null); void muat() }).catch(e => setGalat((e as Error).message)).finally(() => setMenyimpan(false))
        }}>{menyimpan ? 'Signing…' : 'Sign & activate saved plan'}</button>
      </div>}
      {plan?.signature && <p className="mb-2 text-sm">Signed by {plan.signature.actorId} · {plan.signature.at}</p>}
      {!plan ? (
        <div className="mt-1.5 grid gap-1.5">
          <input value={dx.display} onChange={(e) => setDx({ ...dx, display: e.target.value })} placeholder="Diagnosis being followed" aria-label="Diagnosis being followed"
            className="rounded-lg border border-white/15 bg-transparent px-2 py-1.5 text-[12px] text-white" />
          {qs.map((q, i) => (
            <div key={q.id} className="grid gap-1 rounded-lg border border-white/10 p-2">
              <input value={q.prompt} onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, prompt: e.target.value } : x)))} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`}
                className="rounded-md border border-white/15 bg-transparent px-2 py-1 text-[12px] text-white" />
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/70">
                <SearchableSelect value={q.kind} aria-label={`Answer type ${i + 1}`} onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, kind: e.target.value as Q['kind'], tandai: false } : x)))}
                  className="rounded-md border border-white/15 bg-transparent px-1 py-0.5 text-white">
                  <option value="boolean">Yes / No</option><option value="number">Number</option><option value="text">Text</option>
                </SearchableSelect>
                <label><input type="checkbox" checked={q.required} onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, required: e.target.checked } : x)))} /> required</label>
                {q.kind === 'boolean' && <label><input type="checkbox" checked={q.tandai} onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, tandai: e.target.checked } : x)))} /> flag "yes" for review today</label>}
              </div>
            </div>
          ))}
          <div className="grid gap-1 rounded-lg border border-white/10 p-2" data-lab-rules>
            <p className="text-[11px] font-bold text-white/70">Measurement review rules (optional)</p>
            {aturanLab.map((a, i) => {
              const ubah = (p: Partial<AturanLab>) => setAturanLab(aturanLab.map((x, k) => (k === i ? { ...x, ...p } : x)))
              const j = PILIHAN_PENGUKURAN.find((x) => x.id === a.jenis)
              const g = galatAturan[i] ?? {}
              return (
                <div key={i} className="grid gap-1 text-[11px] text-white/70">
                  <div className="flex flex-wrap items-center gap-1">
                    <SearchableSelect value={a.jenis} aria-label={`Measurement ${i + 1}`} onChange={(e) => ubah({ jenis: e.target.value })} className="rounded-md border border-white/15 bg-transparent px-1 py-0.5 text-white">
                      {PILIHAN_PENGUKURAN.map((x) => <option key={x.id} value={x.id}>{x.nama}</option>)}
                    </SearchableSelect>
                    <SearchableSelect value={a.op} aria-label={`Comparison ${i + 1}`} onChange={(e) => ubah({ op: e.target.value as AturanLab['op'] })} className="rounded-md border border-white/15 bg-transparent px-1 py-0.5 text-white">
                      <option value="gte">≥</option><option value="lte">≤</option>
                    </SearchableSelect>
                    <input inputMode="decimal" value={a.ambang} onChange={(e) => ubah({ ambang: e.target.value })} aria-label={`Threshold ${i + 1}`} aria-invalid={Boolean(g.ambang)} className="w-16 rounded-md border border-white/15 aria-[invalid=true]:border-amber-400 bg-transparent px-1 py-0.5 text-white" />
                    <span>{j?.satuan}</span>
                    <span>· result within</span>
                    <input inputMode="numeric" value={a.hari} onChange={(e) => ubah({ hari: e.target.value })} aria-label={`Maximum result age in days ${i + 1}`} aria-invalid={Boolean(g.hari)} className="w-12 rounded-md border border-white/15 aria-[invalid=true]:border-amber-400 bg-transparent px-1 py-0.5 text-white" />
                    <span>days</span>
                  </div>
                  <input value={a.bukti} onChange={(e) => ubah({ bukti: e.target.value })} placeholder="Evidence reference (guideline, section) — required" aria-label={`Evidence reference ${i + 1}`} aria-invalid={Boolean(g.bukti)}
                    className="rounded-md border border-white/15 bg-transparent px-2 py-1 text-white aria-[invalid=true]:border-amber-400" />
                  {Object.keys(g).length > 0 && <p className="text-[10px] font-bold text-amber-300" data-galat-aturan={i}>{Object.values(g).join(' · ')}</p>}
                </div>
              )
            })}
            <p className="text-[10px] text-white/40">Vital rules use only server-stamped clinician-entered AI-EMR measurements; patient-entered/manual vitals never trigger priority.</p>
            {aturanLab.length < 10 && <button type="button" className="min-h-9 justify-self-start rounded-full px-3 text-[11px] font-bold" onClick={() => setAturanLab([...aturanLab, { jenis: PILIHAN_PENGUKURAN[0].id, op: 'gte', ambang: '', hari: '90', bukti: '' }])}>+ Measurement rule</button>}
          </div>
          <div className="flex gap-1.5">
            {qs.length < 20 && <button type="button" className="min-h-9 rounded-full px-3 text-[11px] font-bold" onClick={() => setQs([...qs, { id: `q${qs.length + 1}`, prompt: '', kind: 'boolean', required: true, tandai: false }])}>+ Question</button>}
            <button type="button" className="ml-auto min-h-11 rounded-full px-3 text-[11px] font-black disabled:opacity-50" disabled={!aturanSah || menyimpan} title={aturanSah ? undefined : 'Fix the highlighted lab rules first'} onClick={() => void simpan()}>{menyimpan ? 'Saving…' : 'Sign & start daily check-in'}</button>
          </div>
        </div>
      ) : (
        <div className="mt-1">
          <p className="text-[11px] text-white/55">{plan.diagnosisRefs.map((d) => d.display).join(', ')} · {plan.questions.length} question{plan.questions.length > 1 ? 's' : ''} daily</p>
          {state && plan.measurementReviewRules.length > 0 && (
            <ul className="mt-1 space-y-0.5" data-lab-rule-results>
              {evaluasiAturanLab(plan, state, new Date().toISOString()).map((e) => (
                <li key={e.ruleId} className="text-[11px]" data-lab-rule-state={e.state}>
                  <span className={e.state === 'triggered' ? 'font-bold text-amber-300' : 'text-white/60'}>{e.label}: {LABEL_KEADAAN[e.state]}</span>
                  {e.observed !== undefined && <span className="text-white/45"> · latest {e.observed} {e.unit}</span>}
                </li>
              ))}
              <li className="text-[10px] text-white/40">Rules you wrote with an evidence reference; lab values are patient-transcribed, while vital rules require server-stamped clinician-entered measurements.</li>
            </ul>
          )}
          {data.reports.length === 0 && <p className="text-[11px] text-white/45">No check-ins yet.</p>}
          <ul className="mt-1 divide-y divide-white/10">
            {[...data.reports].reverse().slice(0, 7).map((r) => {
              let hasil: ReturnType<typeof submitDailyAnamnesis> | null = null
              try { hasil = submitDailyAnamnesis(plan, r) } catch { /* laporan tak cocok rencana: tampil sebagai tak terbaca */ }
              return (
                <li key={r.id} className="py-1.5 text-[11px]" data-care-report={hasil?.workflowPriority ?? 'invalid'}>
                  <span className="font-bold">{r.scheduledFor.slice(0, 10)}</span>{' · '}
                  {hasil ? (
                    <span className={hasil.workflowPriority === 'routine' ? 'text-white/60' : 'font-bold text-amber-300'}>
                      {LABEL_PRIORITAS[hasil.workflowPriority]}{hasil.completion === 'incomplete' ? ' · incomplete' : ''}
                    </span>
                  ) : <span className="text-rose-300">does not match the plan</span>}
                  <span className="block text-white/55">
                    {r.answers.map((a) => `${plan.questions.find((q) => q.id === a.questionId)?.prompt ?? a.questionId}: ${a.value === true ? 'Yes' : a.value === false ? 'No' : a.value}`).join(' · ')}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="text-[10px] text-white/40">Patient-reported, not verified; priority comes only from rules you wrote.</p>
        </div>
      )}
      {galat && <p role="alert" className="mt-1 text-[11px] font-bold text-amber-300">{galat}</p>}
    </div>
  )
}

export default RencanaHarianDokter

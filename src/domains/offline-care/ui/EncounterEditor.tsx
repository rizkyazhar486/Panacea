import { useEffect, useMemo, useRef, useState } from 'react'
import type { WorkingDraft } from '../adapters/offlineCareRepository.ts'
import type { OfflineEncounter, SoapDraft, SoapPlanCategory, VitalSigns } from '../model/types.ts'
import { emptySoapDraft, parseVitalInput, validateSoapDraft, type ValidationIssue } from '../model/validation.ts'
import type { Strings } from './strings.ts'

const VITAL_FIELDS: [keyof VitalSigns, keyof Strings, string][] = [
  ['systolicMmHg', 'sbp', 'numeric'], ['diastolicMmHg', 'dbp', 'numeric'], ['heartRateBpm', 'hr', 'numeric'], ['respiratoryRatePerMin', 'rr', 'numeric'],
  ['temperatureC', 'temp', 'decimal'], ['spo2Percent', 'spo2', 'numeric'], ['weightKg', 'weight', 'decimal'], ['heightCm', 'height', 'decimal'],
]
const PLAN_CATEGORIES: SoapPlanCategory[] = ['Suportif', 'Definitif', 'Edukasi', 'Follow-up', 'Monitoring']

function issueText(s: Strings, i: ValidationIssue): string {
  if (i.code === 'required') return s.required
  if (i.code === 'impossible_value') return s.impossible
  if (i.code === 'diastolic_not_below_systolic') return s.diastolic
  return s.invalid
}

interface Props {
  s: Strings
  encounter?: OfflineEncounter
  /** Isian yang belum disimpan dari sebelum layar terkunci atau halaman dimuat ulang. */
  restored?: WorkingDraft
  onWorking(draft: SoapDraft, vitalText: Record<string, string>): void
  onSave(draft: SoapDraft): Promise<ValidationIssue[] | null>
  onClose(): void
  newId(): string
}

const WORKING_DELAY_MS = 400

export function EncounterEditor({ s, encounter, restored, onWorking, onSave, onClose, newId }: Props) {
  const [draft, setDraft] = useState<SoapDraft>(() => structuredClone(restored?.draft ?? encounter?.draft ?? emptySoapDraft()))
  const [vitalText, setVitalText] = useState<Record<string, string>>(() => restored?.vitalText ??
    Object.fromEntries(VITAL_FIELDS.map(([k]) => [k, draft.objective.vitals[k] === undefined ? '' : String(draft.objective.vitals[k])])))
  const [issues, setIssues] = useState<ValidationIssue[]>([])
  const [busy, setBusy] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const loaded = useRef({ draft, vitalText })
  const workingTimer = useRef<number | undefined>(undefined)

  // Simpan otomatis isian yang berubah ke brankas (belum menjadi kunjungan, belum masuk antrean sinkron).
  useEffect(() => {
    if (loaded.current.draft === draft && loaded.current.vitalText === vitalText) return
    workingTimer.current = window.setTimeout(() => onWorking(draft, vitalText), WORKING_DELAY_MS)
    return () => window.clearTimeout(workingTimer.current)
  }, [draft, vitalText])

  const parsed = useMemo(() => {
    const vitals: VitalSigns = {}
    const bad: ValidationIssue[] = []
    for (const [k] of VITAL_FIELDS) {
      const v = parseVitalInput(vitalText[k] ?? '')
      if (v === 'invalid') bad.push({ field: `vitals.${k}`, code: 'not_a_number' })
      else if (v !== undefined) vitals[k] = v
    }
    return { vitals, bad }
  }, [vitalText])

  const issueFor = (field: string) => issues.find((i) => i.field === field || i.field.startsWith(`${field}.`))
  const set = <K extends keyof SoapDraft>(part: K, patch: Partial<SoapDraft[K]>) => setDraft((d) => ({ ...d, [part]: { ...d[part], ...patch } }))

  const save = async () => {
    if (busy) return
    const next: SoapDraft = { ...draft, objective: { ...draft.objective, vitals: parsed.vitals } }
    const all = [...parsed.bad, ...validateSoapDraft(next)]
    setIssues(all)
    if (all.length) return
    window.clearTimeout(workingTimer.current)
    setBusy(true)
    const res = await onSave(next)
    setBusy(false)
    if (res) setIssues(res)
    else setSavedAt(new Date().toLocaleTimeString())
  }

  const TextArea = ({ label, value, onChange, field, rows = 2 }: { label: string; value: string; onChange(v: string): void; field: string; rows?: number }) => {
    const issue = issueFor(field)
    return (
      <label className={`nu-field${issue ? ' nu-field--error' : ''}`}>
        <span>{label}</span>
        <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(issue)} />
        {issue && <small role="alert">{issueText(s, issue)}</small>}
      </label>
    )
  }

  return (
    <section className="nu-editor" aria-label={s.newVisit}>
      <header className="nu-editor__bar">
        <button type="button" className="nu-btn nu-btn--ghost" onClick={onClose}>← {s.back}</button>
        <button type="button" className="nu-btn nu-btn--primary" onClick={save} disabled={busy}>{s.saveVisit}</button>
      </header>
      <p className="nu-note">{s.draftNote}</p>
      {restored && !savedAt && <p className="nu-toast" role="status">{s.restoredNote}</p>}
      {savedAt && <p className="nu-toast" role="status">✓ {s.saved} · {savedAt}</p>}

      <fieldset className="nu-card nu-soap nu-soap--s">
        <legend>{s.subjective}</legend>
        {TextArea({ label: s.chiefComplaint, value: draft.subjective.chiefComplaint, onChange: (v) => set('subjective', { chiefComplaint: v }), field: 'subjective.chiefComplaint', rows: 2 })}
        {TextArea({ label: s.history, value: draft.subjective.history, onChange: (v) => set('subjective', { history: v }), field: 'subjective.history', rows: 3 })}
        <div className="nu-grid2">
          {TextArea({ label: s.pastHistory, value: draft.subjective.pastHistory, onChange: (v) => set('subjective', { pastHistory: v }), field: 'subjective.pastHistory' })}
          {TextArea({ label: s.medications, value: draft.subjective.medications, onChange: (v) => set('subjective', { medications: v }), field: 'subjective.medications' })}
        </div>
        {TextArea({ label: s.allergies, value: draft.subjective.allergies, onChange: (v) => set('subjective', { allergies: v }), field: 'subjective.allergies', rows: 1 })}
      </fieldset>

      <fieldset className="nu-card nu-soap nu-soap--o">
        <legend>{s.objective}</legend>
        <p className="nu-label">{s.vitals}</p>
        <div className="nu-vitals">
          {VITAL_FIELDS.map(([k, label, mode]) => {
            const issue = issueFor(`vitals.${k}`)
            return (
              <label key={k} className={`nu-vital${issue ? ' nu-field--error' : ''}`}>
                <input inputMode={mode as 'numeric' | 'decimal'} value={vitalText[k]} placeholder="—" aria-label={String(s[label])} aria-invalid={Boolean(issue)}
                  onChange={(e) => setVitalText((v) => ({ ...v, [k]: e.target.value }))} />
                <span>{String(s[label])}</span>
                {issue && <small role="alert">{issueText(s, issue)}</small>}
              </label>
            )
          })}
        </div>
        {TextArea({ label: s.general, value: draft.objective.general, onChange: (v) => set('objective', { general: v }), field: 'objective.general' })}
        {TextArea({ label: s.systems, value: draft.objective.systems, onChange: (v) => set('objective', { systems: v }), field: 'objective.systems', rows: 3 })}
        {TextArea({ label: s.vitalsNote, value: draft.objective.vitalsNote, onChange: (v) => set('objective', { vitalsNote: v }), field: 'objective.vitalsNote', rows: 1 })}
      </fieldset>

      <fieldset className="nu-card nu-soap nu-soap--a">
        <legend>{s.assessment}</legend>
        {draft.assessment.problems.map((p, i) => (
          <div key={p.id} className="nu-row">
            {TextArea({ label: `${s.problem} ${i + 1}`, value: p.title, field: `assessment.problems.${i}`, rows: 1,
              onChange: (v) => set('assessment', { problems: draft.assessment.problems.map((x) => (x.id === p.id ? { ...x, title: v } : x)) }) })}
            {TextArea({ label: s.basis, value: p.basis, field: `assessment.problems.${i}.basis`, rows: 1,
              onChange: (v) => set('assessment', { problems: draft.assessment.problems.map((x) => (x.id === p.id ? { ...x, basis: v } : x)) }) })}
            <button type="button" className="nu-btn nu-btn--ghost nu-btn--small" onClick={() => set('assessment', { problems: draft.assessment.problems.filter((x) => x.id !== p.id) })}>{s.remove}</button>
          </div>
        ))}
        <button type="button" className="nu-btn nu-btn--soft" onClick={() => set('assessment', { problems: [...draft.assessment.problems, { id: `pr-${newId()}`, title: '', basis: '' }] })}>+ {s.addProblem}</button>
      </fieldset>

      <fieldset className="nu-card nu-soap nu-soap--p">
        <legend>{s.plan}</legend>
        {draft.plan.items.map((p, i) => (
          <div key={p.id} className="nu-row">
            <select aria-label={s.planText} value={p.category} onChange={(e) => set('plan', { items: draft.plan.items.map((x) => (x.id === p.id ? { ...x, category: e.target.value as SoapPlanCategory } : x)) })}>
              {PLAN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {TextArea({ label: `${s.planText} ${i + 1}`, value: p.text, field: `plan.items.${i}`, rows: 2,
              onChange: (v) => set('plan', { items: draft.plan.items.map((x) => (x.id === p.id ? { ...x, text: v } : x)) }) })}
            <button type="button" className="nu-btn nu-btn--ghost nu-btn--small" onClick={() => set('plan', { items: draft.plan.items.filter((x) => x.id !== p.id) })}>{s.remove}</button>
          </div>
        ))}
        <button type="button" className="nu-btn nu-btn--soft" onClick={() => set('plan', { items: [...draft.plan.items, { id: `pl-${newId()}`, category: 'Follow-up', text: '' }] })}>+ {s.addPlan}</button>
      </fieldset>

      <div className="nu-editor__foot">
        <button type="button" className="nu-btn nu-btn--primary nu-btn--block" onClick={save} disabled={busy}>{s.saveVisit}</button>
      </div>
    </section>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { inputClass, Badge, SearchableSelect } from '../../components/ui'
import { IconHeart, IconShield, IconActivity } from '../../components/icons'
import { uid, useOptionalStore } from '../../lib/store'
import { readPersonalHealthStorageScope } from '../../domains/personal-health/adapters/storageScope'
import { readToolkitStorage, writeToolkitStorage } from '../../domains/personal-health/adapters/toolkitStorage'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// ─────────────────────────────────────────────────────────────────────────────
// Family Health History ("Legacy Tree") — record relatives and their major
// conditions, and get early-screening flags based on how close and how many
// affected relatives you have. Family history is one of the strongest,
// cheapest risk signals in medicine; first-degree relatives (parents, siblings,
// children) weigh far more than distant ones. Pure data + transparent rules,
// stored locally, no images. Meant as an early-warning nudge, not a diagnosis.
// ─────────────────────────────────────────────────────────────────────────────

type Degree = 'first' | 'second'
const RELATIVES: { id: string; label: string; degree: Degree }[] = [
  { id: 'mother', label: 'Mother', degree: 'first' },
  { id: 'father', label: 'Father', degree: 'first' },
  { id: 'sister', label: 'Sister', degree: 'first' },
  { id: 'brother', label: 'Brother', degree: 'first' },
  { id: 'daughter', label: 'Daughter', degree: 'first' },
  { id: 'son', label: 'Son', degree: 'first' },
  { id: 'grandmother', label: 'Grandmother', degree: 'second' },
  { id: 'grandfather', label: 'Grandfather', degree: 'second' },
  { id: 'aunt', label: 'Aunt', degree: 'second' },
  { id: 'uncle', label: 'Uncle', degree: 'second' },
]

const CONDITIONS = [
  { id: 'diabetes', label: 'Type 2 Diabetes', screen: 'Fasting glucose / HbA1c', earlyIfYoung: true },
  { id: 'hypertension', label: 'High Blood Pressure', screen: 'Regular blood-pressure checks' },
  { id: 'heart', label: 'Heart Disease / Heart Attack', screen: 'Lipid panel + cardiovascular risk assessment', earlyIfYoung: true },
  { id: 'stroke', label: 'Stroke', screen: 'Blood pressure + lipids + atrial-fibrillation check' },
  { id: 'breast_ca', label: 'Breast Cancer', screen: 'Earlier / more frequent mammography; consider genetic counselling', earlyIfYoung: true },
  { id: 'colon_ca', label: 'Colorectal Cancer', screen: 'Earlier colonoscopy (often 10 yrs before the relative’s age at diagnosis)', earlyIfYoung: true },
  { id: 'other_ca', label: 'Other Cancer', screen: 'Discuss targeted screening with a clinician' },
  { id: 'kidney', label: 'Kidney Disease', screen: 'Creatinine / eGFR + urine albumin' },
  { id: 'mental', label: 'Depression / Bipolar', screen: 'Mental-health awareness & early support' },
]

interface Member {
  id: string
  relativeId: string
  conditions: string[]
  ageDx?: number    // relative's age at diagnosis (drives "early onset" weighting)
}

const KEY = 'pmd_family_health_v1'
const accountScope = () => {
  const s = readPersonalHealthStorageScope()
  return s.kind === 'account' ? s : null
}
const load = (): Member[] => readToolkitStorage(KEY, accountScope(), (v) => (Array.isArray(v) ? (v as Member[]) : []))

interface RiskFlag { condition: string; level: 'elevated' | 'high'; reason: string; screen: string }

function assessRisk(members: Member[]): RiskFlag[] {
  const flags: RiskFlag[] = []
  for (const c of CONDITIONS) {
    const affected = members.filter((m) => m.conditions.includes(c.id))
    if (!affected.length) continue
    const firstDeg = affected.filter((m) => RELATIVES.find((r) => r.id === m.relativeId)?.degree === 'first')
    const earlyOnset = affected.some((m) => (m.ageDx ?? 99) < 55)
    // High: ≥2 relatives affected, OR a first-degree relative with early onset.
    // Elevated: any first-degree relative, or ≥2 second-degree.
    let level: RiskFlag['level'] | null = null
    let reason = ''
    if (affected.length >= 2 || (firstDeg.length >= 1 && earlyOnset)) {
      level = 'high'
      reason = affected.length >= 2
        ? `${affected.length} relatives affected${earlyOnset ? ', with early onset' : ''}`
        : 'A close (first-degree) relative with early onset'
    } else if (firstDeg.length >= 1 || affected.length >= 2) {
      level = 'elevated'
      reason = 'A first-degree relative affected'
    } else {
      level = 'elevated'
      reason = 'A relative affected'
    }
    flags.push({ condition: c.label, level, reason, screen: c.screen })
  }
  // High risk first.
  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === 'high' ? -1 : 1))
}

export function FamilyHealth() {
  const account = useOptionalStore()?.account ?? null
  const accountKey = account ? `${account.id}:${account.email}` : ''
  const [members, setMembers] = useState<Member[]>(load)
  const [relativeId, setRelativeId] = useState('mother')
  const [conds, setConds] = useState<string[]>([])
  const [ageInput, setAgeInput] = useState('')

  useEffect(() => {
    setMembers(load())
    setConds([])
    setAgeInput('')
  }, [accountKey])

  const parsedAge = useMemo(() => {
    const trimmed = ageInput.trim()
    if (!trimmed) return { valid: true, value: undefined as number | undefined, error: '' }
    const num = Number(trimmed)
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > 120) {
      return { valid: false, value: undefined as number | undefined, error: 'Enter a whole age between 0 and 120.' }
    }
    return { valid: true, value: num, error: '' }
  }, [ageInput])

  const canAdd = conds.length > 0 && parsedAge.valid

  function persist(next: Member[]) {
    setMembers(next)
    writeToolkitStorage(KEY, accountScope(), next)
  }
  function addMember() {
    if (!canAdd) return
    persist([...members, { id: uid(), relativeId, conditions: conds, ageDx: parsedAge.value }])
    setConds([])
    setAgeInput('')
  }
  function removeMember(id: string) { persist(members.filter((m) => m.id !== id)) }
  function toggleCond(id: string) { setConds((c) => c.includes(id) ? c.filter((x) => x !== id) : [...c, id]) }

  const flags = useMemo(() => assessRisk(members), [members])
  const relLabel = (id: string) => RELATIVES.find((r) => r.id === id)?.label ?? id
  const condLabel = (id: string) => CONDITIONS.find((c) => c.id === id)?.label ?? id

  return (
    <div data-pmd-unclamped="true" className="mx-auto w-full max-w-6xl space-y-5 pb-20 text-slate-900 dark:text-white">
      <header className="pmd-surface-card p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <IconHeart size={20} />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                Preventive Screening · Device-Local
              </div>
              <h1 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                Family Health History
              </h1>
              <p data-pmd-unclamped="true" className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Add relatives and major conditions stored privately on this device. Closer kinship and younger onset weigh more — discuss any screening flag with a clinician; this tool is not genetic counselling or a diagnosis.
              </p>
            </div>
          </div>
          <BatasKlaimKesehatan permukaan="screening.family-history" className="shrink-0" />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <section aria-label="Add a relative" className="pmd-surface-card p-5 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
              <IconActivity size={16} />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Add a relative</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Select relationship and at least 1 condition.</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fh-relative" className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Relative
              </label>
              <SearchableSelect
                id="fh-relative"
                className={`${inputClass} mt-1`}
                value={relativeId}
                onChange={(e) => setRelativeId(e.target.value)}
              >
                {RELATIVES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </SearchableSelect>
            </div>

            <div>
              <label htmlFor="fh-age-dx" className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Age at diagnosis (optional)
              </label>
              <input
                id="fh-age-dx"
                className={`${inputClass} mt-1 ${!parsedAge.valid ? 'border-rose-500 focus:border-rose-500' : ''}`}
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                placeholder="e.g. 52"
                aria-invalid={!parsedAge.valid}
              />
              {!parsedAge.valid && (
                <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {parsedAge.error}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Conditions *
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                {conds.length} selected
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {CONDITIONS.map((c) => {
                const selected = conds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={selected}
                    onClick={() => toggleCond(c.id)}
                    className={`min-h-[36px] cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-black/10 bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {c.label}
                  </button>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            data-pmd-native="true"
            disabled={!canAdd}
            onClick={addMember}
            className="mt-5 flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
          >
            + Add to family tree
          </button>
          {conds.length === 0 && (
            <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
              Select at least 1 condition to add this relative.
            </p>
          )}
        </section>

        <div className="space-y-5 lg:col-span-7">
          <section aria-label="Screening flags for you" className="pmd-surface-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                  <IconShield size={16} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Screening flags for you</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Heuristic early-screening prompts to discuss with your clinician.
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-black/10 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:border-white/12 dark:bg-white/[0.08] dark:text-slate-200">
                {flags.length} flag{flags.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="mt-4">
              {flags.length === 0 ? (
                <div className="pmd-surface-grouped rounded-xl p-6 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  No screening flags yet. Add affected relatives on the left to review tailored screening topics with your doctor.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {flags.map((f) => (
                    <div
                      key={f.condition}
                      className={`rounded-xl border p-3.5 ${
                        f.level === 'high'
                          ? 'border-rose-200 bg-rose-50/75 dark:border-rose-500/30 dark:bg-rose-500/10'
                          : 'border-amber-200 bg-amber-50/75 dark:border-amber-500/30 dark:bg-amber-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{f.condition}</span>
                        <Badge tone={f.level === 'high' ? 'critical' : 'low'}>
                          {f.level === 'high' ? 'Higher risk' : 'Elevated'}
                        </Badge>
                      </div>
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">{f.reason}</div>
                      <div className="mt-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                        Discuss with doctor: {f.screen}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section aria-label="Your family tree" className="pmd-surface-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                  <IconHeart size={16} />
                </span>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Your family tree</h2>
              </div>
              <span className="shrink-0 rounded-full border border-black/10 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:border-white/12 dark:bg-white/[0.08] dark:text-slate-200">
                {members.length} saved
              </span>
            </div>

            <div className="mt-4">
              {members.length === 0 ? (
                <div className="pmd-surface-grouped rounded-xl p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  No relatives added yet. Entries stay stored locally on this device.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {members.map((m) => (
                    <div key={m.id} className="flex items-start justify-between gap-3 rounded-xl border border-black/10 bg-slate-50/70 p-3.5 dark:border-white/12 dark:bg-white/[0.04]">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {relLabel(m.relativeId)}
                          {m.ageDx != null ? ` · diagnosed at ${m.ageDx}` : ''}
                        </div>
                        <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {m.conditions.map(condLabel).join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-pmd-native="true"
                        onClick={() => removeMember(m.id)}
                        className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export default FamilyHealth

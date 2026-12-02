import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE } from '../../lib/api'
import { useStore } from '../../lib/store'
import {
  buildIcePreConsultationSummary,
  CANONICAL_CONDITION_EXPLANATIONS,
  evaluateSharedDecisionMaking,
  evaluateTeachBackCheck,
  EXPLANATION_LEVEL_META,
  getExplainabilityCoverage,
  renderDiseaseExplanationAtLevel,
  type ExplanationLevel,
  type TeachBackItem,
} from '../../domains/clinical/humanUnderstandingEngine'

type HubTab = 'gateway' | 'queue' | 'orders' | 'understanding' | 'my_services'

const QUEUE_DEPARTMENTS = [
  { id: 'emergency', label: 'Emergency (IGD)' },
  { id: 'registration', label: 'Registration' },
  { id: 'outpatient', label: 'Outpatient Polyclinic' },
  { id: 'laboratory', label: 'Laboratory' },
  { id: 'radiology', label: 'Radiology' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'procedure', label: 'Procedure Room' },
  { id: 'surgery_prep', label: 'Surgery Prep' },
  { id: 'bpjs', label: 'BPJS / Insurance' },
  { id: 'cashier', label: 'Cashier' },
  { id: 'discharge', label: 'Discharge' },
] as const

interface PublicQueueEntry {
  readonly ticketCode: string
  readonly status: string
  readonly position: number
  readonly counterLabel?: string
  readonly esiLevel?: number
  readonly eta: {
    readonly measuredMinutes: number | null
    readonly uncertaintyMinutes: number | null
    readonly sampleCount: number
    readonly status: 'measured' | 'insufficient_samples'
  }
}

interface PublicQueueBoard {
  readonly department: string
  readonly organizationId: string
  readonly waitingCount: number
  readonly inServiceCount: number
  readonly entries: readonly PublicQueueEntry[]
}

interface MyServicesPayload {
  readonly appointments: ReadonlyArray<{
    readonly appointmentId: string
    readonly serviceType: string
    readonly status: string
    readonly startsAtIso: string
    readonly emergencyTriageBypass: boolean
  }>
  readonly queueTickets: ReadonlyArray<{
    readonly ticketCode: string
    readonly department: string
    readonly status: string
    readonly esiLevel?: number
  }>
  readonly careTasks: ReadonlyArray<{
    readonly taskId: string
    readonly orderType: string
    readonly destinationDepartment: string
    readonly description: string
    readonly status: string
  }>
}

function readBearerToken(): string | null {
  try {
    return localStorage.getItem('pmd-token')
  } catch {
    return null
  }
}

async function orchestrationFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = readBearerToken()
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const code = typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : `http_${res.status}`
    throw new Error(code)
  }
  return data as T
}

const DEFAULT_SDM_OPTIONS = [
  {
    optionId: 'lifestyle_plus_firstline',
    label: 'Structured lifestyle + guideline first-line therapy',
    baselineRiskPer100: 18,
    interventionRiskPer100: 11,
    harmRiskPer100: 3,
    horizonYears: 5,
    dailyBurdenSummary: '1 oral tablet daily + 150 min/week moderate activity + routine labs every 3–6 months.',
    costBurdenSummary: 'Covered by national formulary / generic tier; confirm institutional tariff before checkout.',
  },
  {
    optionId: 'lifestyle_monitoring_only',
    label: 'Structured lifestyle & active surveillance only',
    baselineRiskPer100: 18,
    interventionRiskPer100: 15,
    harmRiskPer100: 0.5,
    horizonYears: 5,
    dailyBurdenSummary: 'Daily nutrition & movement tracking + home measurement log; re-evaluate in 3 months.',
    costBurdenSummary: 'No medication cost; follow-up visit and laboratory monitoring still apply.',
  },
] as const

export function ServiceOrchestrationHub() {
  const { account } = useStore()
  const [tab, setTab] = useState<HubTab>('understanding')

  // Booking (Atomic Exclusive Slot Lock) state
  const [slotId, setSlotId] = useState('')
  const [providerId, setProviderId] = useState('')
  const [serviceType, setServiceType] = useState('outpatient_consultation')
  const [emergencyBypass, setEmergencyBypass] = useState(false)
  const [bookingBusy, setBookingBusy] = useState(false)
  const [bookingNotice, setBookingNotice] = useState<string | null>(null)
  const [activeLockId, setActiveLockId] = useState<string | null>(null)

  // Live Queue state
  const [department, setDepartment] = useState<string>('emergency')
  const [queueBoard, setQueueBoard] = useState<PublicQueueBoard | null>(null)
  const [queueError, setQueueError] = useState<string | null>(null)
  const [queueLoading, setQueueLoading] = useState(false)

  // Interdepartmental Orders state
  const [orderPatientId, setOrderPatientId] = useState('')
  const [orderEpisodeId, setOrderEpisodeId] = useState('')
  const [orderType, setOrderType] = useState<'lab' | 'radiology' | 'pharmacy' | 'transfer'>('lab')
  const [orderDestination, setOrderDestination] = useState('laboratory')
  const [orderDescription, setOrderDescription] = useState('')
  const [orderAiProposed, setOrderAiProposed] = useState(false)
  const [orderNotice, setOrderNotice] = useState<string | null>(null)

  // My Services state
  const [myServices, setMyServices] = useState<MyServicesPayload | null>(null)
  const [myServicesError, setMyServicesError] = useState<string | null>(null)

  // Human Understanding (ICE + 6-Level + SDM + Teach-Back) state
  const [verbatim, setVerbatim] = useState('')
  const [ideas, setIdeas] = useState('')
  const [concerns, setConcerns] = useState('')
  const [expectations, setExpectations] = useState('')
  const [functionalImpact, setFunctionalImpact] = useState('')
  const [redFlagsText, setRedFlagsText] = useState('')
  const [conditionId, setConditionId] = useState<string>(CANONICAL_CONDITION_EXPLANATIONS[0].id)
  const [explanationLevel, setExplanationLevel] = useState<ExplanationLevel>('level2_patient_actionable')
  const [teachBack, setTeachBack] = useState<TeachBackItem[]>([
    { domain: 'diagnosis_clarity', patientRestatement: '', confirmedClear: false },
    { domain: 'medication_plan', patientRestatement: '', confirmedClear: false },
    { domain: 'red_flag_action', patientRestatement: '', confirmedClear: false },
    { domain: 'followup_plan', patientRestatement: '', confirmedClear: false },
  ])

  const iceSummary = useMemo(
    () =>
      buildIcePreConsultationSummary({
        patientVerbatim: verbatim,
        ideas,
        concerns,
        expectations,
        functionalImpact,
        dailyLifeGoals: expectations.trim() ? [expectations.trim()] : [],
        barriers: [],
        redFlagSymptoms: redFlagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    [verbatim, ideas, concerns, expectations, functionalImpact, redFlagsText],
  )

  const explanation = useMemo(
    () => renderDiseaseExplanationAtLevel(conditionId, explanationLevel),
    [conditionId, explanationLevel],
  )
  const coverage = useMemo(() => getExplainabilityCoverage(), [])
  const sdmEvaluated = useMemo(() => evaluateSharedDecisionMaking(DEFAULT_SDM_OPTIONS), [])
  const teachBackEval = useMemo(() => evaluateTeachBackCheck(teachBack), [teachBack])

  const loadQueue = useCallback(async (dept: string) => {
    setQueueLoading(true)
    setQueueError(null)
    try {
      const res = await orchestrationFetch<{ board: PublicQueueBoard }>(`/api/orchestration/queues/${encodeURIComponent(dept)}`)
      setQueueBoard(res.board)
    } catch (err) {
      setQueueBoard(null)
      setQueueError(err instanceof Error ? err.message : 'queue_unavailable')
    } finally {
      setQueueLoading(false)
    }
  }, [])

  const loadMyServices = useCallback(async () => {
    setMyServicesError(null)
    try {
      const data = await orchestrationFetch<MyServicesPayload>('/api/orchestration/my-services')
      setMyServices(data)
    } catch (err) {
      setMyServices(null)
      setMyServicesError(err instanceof Error ? err.message : 'services_unavailable')
    }
  }, [])

  useEffect(() => {
    if (tab === 'queue') void loadQueue(department)
    if (tab === 'my_services') void loadMyServices()
  }, [tab, department, loadQueue, loadMyServices])

  const requestSlotLock = async () => {
    if (!slotId.trim() || !providerId.trim()) {
      setBookingNotice('Enter a verified schedule Slot ID and Provider ID from an institutional schedule before reserving.')
      return
    }
    setBookingBusy(true)
    setBookingNotice(null)
    try {
      const idem = `lock-${slotId.trim()}-${Date.now()}`
      const res = await orchestrationFetch<{ lock: { lockId: string; expiresAtMs: number } }>('/api/orchestration/locks', {
        method: 'POST',
        body: JSON.stringify({
          slotId: slotId.trim(),
          providerId: providerId.trim(),
          idempotencyKey: idem,
        }),
      })
      setActiveLockId(res.lock.lockId)
      setBookingNotice(`Exclusive slot lock acquired (${res.lock.lockId}). Complete confirmation before lease expiry.`)
    } catch (err) {
      setBookingNotice(`Slot lock declined: ${err instanceof Error ? err.message : 'unavailable'}`)
    } finally {
      setBookingBusy(false)
    }
  }

  const confirmBooking = async () => {
    if (!activeLockId) return
    setBookingBusy(true)
    setBookingNotice(null)
    try {
      const res = await orchestrationFetch<{ appointment: { appointmentId: string; status: string } }>(
        '/api/orchestration/appointments',
        {
          method: 'POST',
          body: JSON.stringify({
            lockId: activeLockId,
            slotId: slotId.trim(),
            providerId: providerId.trim(),
            serviceType,
            emergencyTriageBypass: emergencyBypass,
            idempotencyKey: `appt-${activeLockId}`,
          }),
        },
      )
      setActiveLockId(null)
      setBookingNotice(`Appointment confirmed (${res.appointment.appointmentId}) · status: ${res.appointment.status}.`)
    } catch (err) {
      setBookingNotice(`Appointment confirmation failed: ${err instanceof Error ? err.message : 'unavailable'}`)
    } finally {
      setBookingBusy(false)
    }
  }

  const submitAuthorizedOrder = async () => {
    if (!orderPatientId.trim() || !orderDescription.trim()) {
      setOrderNotice('Provide an authorized Patient ID and clinical order description.')
      return
    }
    setOrderNotice(null)
    try {
      const res = await orchestrationFetch<{ task: { taskId: string; status: string } }>('/api/orchestration/orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `ord-${orderPatientId.trim()}-${Date.now()}`,
          episodeId: orderEpisodeId.trim() || 'episode-active',
          encounterId: 'encounter-active',
          patientUserId: orderPatientId.trim(),
          orderType,
          sourceDepartment: 'outpatient',
          destinationDepartment: orderDestination,
          description: orderDescription.trim(),
          proposedByAi: orderAiProposed,
        }),
      })
      setOrderNotice(`Clinician-authorized care task created (${res.task.taskId}) · state: ${res.task.status}.`)
    } catch (err) {
      setOrderNotice(`Order blocked: ${err instanceof Error ? err.message : 'clinician_authorization_required'}`)
    }
  }

  const runStaffQueueAction = async (action: 'call_next' | 'complete' | 'recall') => {
    setQueueError(null)
    try {
      await orchestrationFetch(`/api/orchestration/queues/${encodeURIComponent(department)}/staff-action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      })
      await loadQueue(department)
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'staff_action_denied')
    }
  }

  const isDoctor = account?.role === 'dokter'
  const isStaff = account?.role === 'dokter' || account?.role === 'perawat' || account?.role === 'admin'

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-20 pt-4 sm:px-6">
      <header className="pmd-surface-card p-5 text-slate-900 dark:text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              PanaceaMed Unified Service &amp; Human Understanding OS
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Service Orchestration, Triage Queue &amp; Clinical Comprehension
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-700 dark:text-slate-300">
              One connected operational spine for verified appointments, ESI-prioritized hospital queues, clinician-authorized
              orders, and patient-centered human understanding (ICE, 6-level explanations, and Shared Decision-Making).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/visit-os"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 no-underline hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Visit OS
            </Link>
            <Link
              to="/clinical-hub"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white no-underline hover:bg-emerald-800"
            >
              Clinical Hub
            </Link>
          </div>
        </div>

        <nav aria-label="Service orchestration modules" className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'understanding', label: 'Human Understanding (ICE · 6-Level · SDM)' },
              { id: 'gateway', label: 'Verified Booking & Slot Lock' },
              { id: 'queue', label: 'Live Digital Queue (11 Depts)' },
              { id: 'orders', label: 'Interdepartmental Orders & SBAR' },
              { id: 'my_services', label: 'My Services Tracker' },
            ] as const
          ).map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`min-h-[44px] shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>
      </header>

      {tab === 'understanding' && (
        <section className="space-y-5" aria-label="Human Understanding Studio">
          {/* 1. ICE Pre-Consultation */}
          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">1. Pre-Consultation ICE Intake (Exact Patient Verbatim Preserved)</h2>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                Completeness: {iceSummary.completenessScore0100}%
              </span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Your exact words (never rewritten)
                <textarea
                  rows={3}
                  value={verbatim}
                  onChange={(e) => setVerbatim(e.target.value)}
                  placeholder="Describe what you feel in your own words..."
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Red-flag warning symptoms (comma-separated)
                <textarea
                  rows={3}
                  value={redFlagsText}
                  onChange={(e) => setRedFlagsText(e.target.value)}
                  placeholder="e.g., chest pressure, shortness of breath, fainting"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Ideas (what you think might be happening)
                <input
                  type="text"
                  value={ideas}
                  onChange={(e) => setIdeas(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Concerns (what worries you most)
                <input
                  type="text"
                  value={concerns}
                  onChange={(e) => setConcerns(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Expectations (what you hope from this visit)
                <input
                  type="text"
                  value={expectations}
                  onChange={(e) => setExpectations(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Daily life / functional impact
                <input
                  type="text"
                  value={functionalImpact}
                  onChange={(e) => setFunctionalImpact(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
            </div>
            {iceSummary.urgentTriageNotice && (
              <div role="alert" className="mt-3 rounded-xl border border-red-600 bg-red-50 p-3 text-xs font-bold text-red-900 dark:bg-red-950/60 dark:text-red-100">
                {iceSummary.urgentTriageNotice}
              </div>
            )}
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <p className="font-bold text-slate-800 dark:text-slate-100">Clinician Brief Preview (verbatim preserved intact)</p>
              <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {iceSummary.clinicianBrief}
              </pre>
            </div>
          </div>

          {/* 2. 6-Level Disease Explainability */}
          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">2. 6-Level Disease Explainability (Single Canonical Knowledge Object)</h2>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{coverage.coverageDisclosure}</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Canonical Condition
                <select
                  value={conditionId}
                  onChange={(e) => setConditionId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                >
                  {CANONICAL_CONDITION_EXPLANATIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.canonicalTitle} (ICD-10 {c.icd10} / ICD-11 {c.icd11})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Comprehension Depth (Level 1 → Level 6)
                <select
                  value={explanationLevel}
                  onChange={(e) => setExplanationLevel(e.target.value as ExplanationLevel)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                >
                  {EXPLANATION_LEVEL_META.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.audience}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {explanation && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold">{explanation.headline}</h3>
                  <span className="font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    v{explanation.version} · ICD-10 {explanation.icd10} · ICD-11 {explanation.icd11}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{explanation.explanation}</p>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">Key Points</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-800 dark:text-slate-200">
                      {explanation.keyPoints.map((kp) => (
                        <li key={kp}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">Urgent Red Flags</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-red-900 dark:text-red-200">
                      {explanation.redFlags.map((rf) => (
                        <li key={rf}>{rf}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Citations: {explanation.guidelineCitations.join(' · ')} · Last review: {explanation.lastEvidenceReviewIso}
                </p>
              </div>
            )}
          </div>

          {/* 3. Shared Decision-Making (Absolute Risk per 100) + Teach-Back */}
          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <h2 className="text-lg font-extrabold">3. Shared Decision-Making (Absolute Risk per 100) &amp; Supportive Teach-Back</h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              All benefits and harms are shown in absolute natural frequencies per 100 people (never relative-risk-only framing).
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {sdmEvaluated.map((opt) => (
                <div key={opt.optionId} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="text-sm font-extrabold">{opt.label}</p>
                  <p className="mt-1 text-xs text-slate-800 dark:text-slate-200">{opt.naturalFrequencyStatement}</p>
                  <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] font-bold">
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                      ARR: {opt.absoluteRiskReductionPer100}/100
                    </span>
                    <span className="rounded-md bg-slate-200 px-2 py-0.5 text-slate-900 dark:bg-white/10 dark:text-slate-200">
                      NNT: {opt.numberNeededToTreat ?? '—'}
                    </span>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                      Harm: {opt.harmRiskPer100}/100
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">Daily burden: {opt.dailyBurdenSummary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">Cost note: {opt.costBurdenSummary}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wide">Supportive Teach-Back Check</p>
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {teachBackEval.confirmedCount}/{teachBackEval.totalCount} confirmed clear
                </span>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {teachBack.map((item, idx) => (
                  <div key={item.domain} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-slate-950">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={item.confirmedClear}
                        onChange={(e) => {
                          const next = [...teachBack]
                          next[idx] = { ...item, confirmedClear: e.target.checked }
                          setTeachBack(next)
                        }}
                      />
                      <span>{item.domain.replace(/_/g, ' ')}</span>
                    </label>
                    <input
                      type="text"
                      value={item.patientRestatement}
                      onChange={(e) => {
                        const next = [...teachBack]
                        next[idx] = { ...item, patientRestatement: e.target.value }
                        setTeachBack(next)
                      }}
                      placeholder="In my own words..."
                      className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>
              {teachBackEval.supportiveClarifications.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                  {teachBackEval.supportiveClarifications.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {tab === 'gateway' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Verified Booking and Slot Lock">
          <div>
            <h2 className="text-lg font-extrabold">Atomic Exclusive Slot Reservation &amp; Verified Booking</h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              PanaceaMed does not invent doctors, fake availability, or fabricate tariffs. Enter a verified schedule Slot ID
              and Provider ID to acquire a single-winner exclusive slot lock via <code className="font-mono">/api/orchestration/locks</code>.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-bold">
              Verified Slot ID
              <input
                type="text"
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
                placeholder="e.g., slot-hosp-cardio-0900"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Verified Provider ID
              <input
                type="text"
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                placeholder="e.g., dr-verified-001"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Service Modality
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value="outpatient_consultation">Outpatient Consultation</option>
                <option value="telemedicine_consultation">Telemedicine Consultation</option>
                <option value="laboratory_exam">Laboratory Examination</option>
                <option value="radiology_exam">Radiology Examination</option>
                <option value="emergency_triage">Emergency Triage (Payment Exempt)</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={emergencyBypass} onChange={(e) => setEmergencyBypass(e.target.checked)} />
            <span>Emergency triage pathway — exempt from upfront payment gating</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={bookingBusy}
              onClick={requestSlotLock}
              className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              1. Acquire Exclusive Slot Lock
            </button>
            <button
              type="button"
              disabled={bookingBusy || !activeLockId}
              onClick={confirmBooking}
              className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
            >
              2. Confirm Appointment
            </button>
          </div>
          {bookingNotice && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">
              {bookingNotice}
            </p>
          )}
        </section>
      )}

      {tab === 'queue' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Live Hospital Digital Queue">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Live Department Queue &amp; ESI 1–5 Triage Priority</h2>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Public displays use non-identifying ticket codes only. Emergency triage priority is strictly independent of payment or subscription tier.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadQueue(department)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh Queue
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select hospital department queue"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              {QUEUE_DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {isStaff && (
              <>
                <button type="button" onClick={() => void runStaffQueueAction('call_next')} className="min-h-[44px] rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white">
                  Call Next
                </button>
                <button type="button" onClick={() => void runStaffQueueAction('recall')} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white">
                  Recall
                </button>
                <button type="button" onClick={() => void runStaffQueueAction('complete')} className="min-h-[44px] rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900">
                  Complete Current
                </button>
              </>
            )}
          </div>

          {queueLoading && <p className="text-xs text-slate-600 dark:text-slate-300">Loading live department queue...</p>}
          {queueError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Queue feed requires an authenticated session ({queueError}). No synthetic wait times are shown.
            </p>
          )}
          {queueBoard && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Department: {queueBoard.department} · Waiting: {queueBoard.waitingCount} · In Service: {queueBoard.inServiceCount}
              </p>
              {queueBoard.entries.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
                  No active queue tickets in this department right now.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {queueBoard.entries.map((entry) => (
                    <div key={entry.ticketCode} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-base font-extrabold">{entry.ticketCode}</span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                          {entry.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                        Position #{entry.position}
                        {entry.esiLevel ? ` · ESI Level ${entry.esiLevel}` : ''}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {entry.eta.status === 'measured' && entry.eta.measuredMinutes !== null
                          ? `Measured ETA: ~${entry.eta.measuredMinutes}m (±${entry.eta.uncertaintyMinutes ?? 0}m, n=${entry.eta.sampleCount})`
                          : `ETA withheld: insufficient measured timing samples (n=${entry.eta.sampleCount})`}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Interdepartmental Clinical Orders and SBAR">
          <div>
            <h2 className="text-lg font-extrabold">Clinician-Authorized Interdepartmental Orders &amp; Closed-Loop SBAR</h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              AI suggestions remain non-executable drafts until explicitly signed by an authorized physician (<code className="font-mono">dokter</code> role). Duplicate orders and allergen conflicts are rejected server-side.
            </p>
          </div>
          {!isDoctor && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Signed-in clinician role (<code className="font-mono">dokter</code>) is required to authorize clinical orders.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold">
              Authorized Patient ID
              <input
                type="text"
                value={orderPatientId}
                onChange={(e) => setOrderPatientId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Care Episode ID
              <input
                type="text"
                value={orderEpisodeId}
                onChange={(e) => setOrderEpisodeId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Order Category
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'lab' | 'radiology' | 'pharmacy' | 'transfer')}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value="lab">Laboratory Order</option>
                <option value="radiology">Radiology Order</option>
                <option value="pharmacy">Pharmacy Prescription</option>
                <option value="transfer">Department Transfer / SBAR Handover</option>
              </select>
            </label>
            <label className="block text-xs font-bold">
              Destination Department
              <input
                type="text"
                value={orderDestination}
                onChange={(e) => setOrderDestination(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
          </div>
          <label className="block text-xs font-bold">
            Clinical Order Description
            <input
              type="text"
              value={orderDescription}
              onChange={(e) => setOrderDescription(e.target.value)}
              placeholder="e.g., Complete Blood Count + High-sensitivity Troponin I"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={orderAiProposed} onChange={(e) => setOrderAiProposed(e.target.checked)} />
            <span>Originated from AI clinical draft (explicitly reviewed and countersigned by clinician)</span>
          </label>
          <button
            type="button"
            onClick={submitAuthorizedOrder}
            className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
          >
            Authorize &amp; Dispatch Order
          </button>
          {orderNotice && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">
              {orderNotice}
            </p>
          )}
        </section>
      )}

      {tab === 'my_services' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="My Services Activity Tracker">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">My Services &amp; Longitudinal Activity Tracker</h2>
            <button
              type="button"
              onClick={() => void loadMyServices()}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Sync Activity
            </button>
          </div>
          {myServicesError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Sign in to view your real appointments, queue tickets, and authorized care tasks ({myServicesError}).
            </p>
          )}
          {myServices && (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Appointments ({myServices.appointments.length})</p>
                {myServices.appointments.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No booked appointments yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.appointments.map((a) => (
                      <li key={a.appointmentId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-bold">{a.serviceType}</span> · {a.status}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Queue Tickets ({myServices.queueTickets.length})</p>
                {myServices.queueTickets.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No active queue tickets.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.queueTickets.map((t) => (
                      <li key={t.ticketCode} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-mono font-bold">{t.ticketCode}</span> · {t.department} ({t.status})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Care Tasks ({myServices.careTasks.length})</p>
                {myServices.careTasks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No active interdepartmental care tasks.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.careTasks.map((c) => (
                      <li key={c.taskId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-bold">{c.orderType}</span>: {c.description} ({c.status})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

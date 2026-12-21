/**
 * Clinical two-visit follow-up comparison engine — pure, deterministic, fail-closed.
 * Shares canonical LongitudinalPatientState across Body/Clinical (For You stays isolated).
 *
 * Invariants:
 * - Care-team authorization runs first; denied callers get `{ ok: false, reason }` with 0 metadata.
 * - Deltas require identical unit, method, sourceKind, protocol version, class, and chronology.
 * - Incompatible pairs remain two separate readings (date + source) with zero delta/unit conversion.
 * - Revoked, rejected, simulated, AI-draft, and future observations are excluded.
 * - Never generates diagnoses, therapy advice, AI calls, or automatic signatures.
 */
import {
  createLongitudinalPatientState,
  eventsForMetric,
  ingestLongitudinalEvent,
  isConsentActive,
  type ConsentEnvelope,
  type ConsentPurpose,
  type LongitudinalEvent,
  type LongitudinalPatientState,
  type SemanticState,
} from '../../../lib/panaceaLongitudinalState.ts'
import { emrVitalsToLongitudinalEvents, LABEL_METRIK_VITAL_EMR, type VitalTercatat } from '../../../lib/emrLongitudinalBridge.ts'
import { angka, asal, labelMetrik } from '../../../lib/perubahanLongitudinal.ts'
import type { Anamnesis, EMRRecord, SupportiveResult } from '../../../lib/types.ts'

export interface FollowUpActor {
  readonly id: string
  readonly role: string
  readonly strVerified: boolean
  readonly isOwner?: boolean
}

export interface FollowUpAccessPolicy {
  readonly careTeamIds: readonly string[]
}

export type FollowUpAccessDenialReason =
  | 'unauthenticated'
  | 'clinician_role_required'
  | 'str_unverified'
  | 'outside_care_team'
  | 'patient_mismatch'

export type FollowUpAccessDecision = { readonly ok: true } | { readonly ok: false; readonly reason: FollowUpAccessDenialReason }
export type FollowUpComparisonErrorReason = FollowUpAccessDenialReason | 'same_visit' | 'invalid_timestamp'
export type FollowUpIncomparabilityReason = 'units' | 'method' | 'source-kind' | 'protocol-version' | 'observation-type' | 'timestamp'

export const FOLLOW_UP_INCOMPARABILITY_LABEL: Readonly<Record<FollowUpIncomparabilityReason, string>> = {
  units: 'Recorded units differ — shown separately without unit conversion or delta.',
  method: 'Recorded measurement methods differ (e.g. home vs clinic) — shown separately without a delta.',
  'source-kind': 'Recorded sources differ — shown separately without a delta.',
  'protocol-version': 'Recorded measurement protocol changed — shown separately without a delta.',
  'observation-type': 'Observation classes differ (e.g. patient-reported vs clinician-entered) — shown separately without a delta.',
  timestamp: 'Readings share the same timestamp or are not ordered — shown separately without a delta.',
}

const OBSERVED_STATES = new Set<SemanticState>(['measured', 'imported', 'clinician-entered', 'patient-reported', 'clinician-reviewed'])

export type SupportiveResultTercatat = SupportiveResult & {
  readonly dicatatOleh?: { readonly id: string; readonly klinisi: boolean }
  readonly method?: string
  readonly encounterId?: string
}

export type FollowUpEncounterSnapshot = Pick<
  EMRRecord,
  'id' | 'patientId' | 'createdAt' | 'updatedAt' | 'anamnesis' | 'physicalExam' | 'problems' | 'plan'
> & {
  readonly signedAt?: string
  readonly signedBy?: string
  readonly signedById?: string
  readonly primaryDiagnosis?: EMRRecord['primaryDiagnosis']
  readonly closedAt?: string
  readonly previousEncounterId?: string
}

export interface FollowUpVisitWindow {
  readonly id: string
  readonly patientId: string
  readonly label?: string
  readonly openedAt: string
  readonly closedAt?: string
  readonly windowStartAt?: string
  readonly windowEndAt?: string
  readonly record?: FollowUpEncounterSnapshot
}

export interface TraceableObservation {
  readonly id: string
  readonly metric: string
  readonly label: string
  readonly value: number
  readonly unit: string
  readonly recordedAt: string
  readonly date: string
  readonly sourceKind: LongitudinalEvent['provenance']['sourceKind']
  readonly sourceId: string
  readonly method: string
  readonly sourceLabel: string
  readonly semanticState?: SemanticState
}

export interface ComparableObservationChange {
  readonly metric: string
  readonly label: string
  readonly unit: string
  readonly before: TraceableObservation
  readonly after: TraceableObservation
  readonly absoluteDelta: number
  readonly relativeDelta: number | null
  readonly sourceLabel: string
  readonly method: string
}

export interface IncomparableObservationPair {
  readonly metric: string
  readonly label: string
  readonly earlier: TraceableObservation
  readonly later: TraceableObservation
  readonly reason: FollowUpIncomparabilityReason
  readonly reasonLabel: string
}

export interface SingleVisitObservation {
  readonly metric: string
  readonly label: string
  readonly visitRole: 'earlier' | 'later'
  readonly visitId: string
  readonly observation: TraceableObservation
}

export interface FollowUpVisitContextSummary {
  readonly id: string
  readonly label: string
  readonly openedAt: string
  readonly date: string
  readonly chiefComplaint: string | null
  readonly problemTitles: readonly string[]
  readonly verifiedPlanItems: readonly string[]
  readonly signedBy: string | null
  readonly signedAt: string | null
}

export interface AuthorizedFollowUpComparison {
  readonly ok: true
  readonly patientId: string
  readonly comparedAt: string
  readonly earlierVisit: FollowUpVisitContextSummary
  readonly laterVisit: FollowUpVisitContextSummary
  readonly comparable: readonly ComparableObservationChange[]
  readonly incomparable: readonly IncomparableObservationPair[]
  readonly singleVisitOnly: readonly SingleVisitObservation[]
  readonly boundaries: {
    readonly observationComparisonOnly: true
    readonly containsAutoDiagnosis: false
    readonly containsTreatmentRecommendation: false
    readonly aiGenerated: false
  }
}

export type FollowUpComparisonResult = AuthorizedFollowUpComparison | { readonly ok: false; readonly reason: FollowUpComparisonErrorReason }

export interface FollowUpSoapDraft {
  readonly subjectiveNote: string
  readonly objectiveNote: string
  readonly provenanceNotice: string
  readonly containsAutoDiagnosis: false
  readonly containsTreatmentRecommendation: false
  readonly autoSigned: false
  readonly aiGenerated: false
}

const METHOD_DISPLAY: Readonly<Record<string, string>> = {
  'emr-vital:clinician-entered': 'Clinic EMR vital (clinician-entered)',
  'emr-vital:patient-reported': 'Home / self-reported vital (patient-reported)',
  'emr-vital:imported': 'Imported vital (source unspecified)',
  'emr-lab:clinician-entered': 'Clinic lab entry (clinician-entered)',
  'emr-lab:patient-reported': 'Patient-reported lab entry',
  'emr-lab:imported': 'Imported lab entry',
  'clinic-cuff': 'Clinic cuff (clinician-entered)',
  'home-cuff': 'Home cuff (patient-reported)',
  'clinic-scale': 'Clinic scale',
  'home-scale': 'Home scale',
  'venous-lab-analyzer': 'Venous lab analyzer',
  'capillary-glucometer': 'Capillary glucometer',
}

export function formatObservationSource(event: Pick<LongitudinalEvent, 'provenance' | 'semanticState'>): string {
  const method = event.provenance.method?.trim()
  if (method && METHOD_DISPLAY[method]) return METHOD_DISPLAY[method]
  const base = asal(method, event.provenance.sourceKind, 'dokter')
  return method ? `${method} (${base})` : base
}

/** Fail-closed care-team gate: empty/missing policy or outsiders are rejected before reading state. */
export function authorizeFollowUpAccess(
  actor: FollowUpActor | null | undefined,
  patientId: string,
  policy: FollowUpAccessPolicy | null | undefined,
): FollowUpAccessDecision {
  const actorId = actor?.id?.trim() ?? ''
  if (!actor || !actorId) return { ok: false, reason: 'unauthenticated' }
  if (actor.role !== 'dokter') return { ok: false, reason: 'clinician_role_required' }
  if (!actor.strVerified) return { ok: false, reason: 'str_unverified' }
  const pid = patientId.trim()
  if (!pid) return { ok: false, reason: 'patient_mismatch' }
  if (!(Array.isArray(policy?.careTeamIds) ? policy.careTeamIds : []).includes(actorId)) {
    return { ok: false, reason: 'outside_care_team' }
  }
  return { ok: true }
}

const parseFiniteIso = (value: string | undefined): number | null => {
  if (typeof value !== 'string' || !value.trim()) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

const normalizeLabMetricKey = (name: string): string => {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug ? `emr-lab.${slug}` : ''
}

const parsePositiveNum = (raw: string): number | null => {
  const trimmed = raw.trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null
  const n = Number(trimmed)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Projects EMR vitals, numeric labs, and canonical longitudinal events into one LongitudinalPatientState. */
export function buildClinicalFollowUpState(input: {
  readonly patientId: string
  readonly vitals: readonly VitalTercatat[]
  readonly supportive?: readonly SupportiveResultTercatat[]
  readonly extraEvents?: readonly LongitudinalEvent[]
  readonly consent: ConsentEnvelope
  readonly receivedAt: string
}): { readonly state: LongitudinalPatientState; readonly labels: Record<string, string>; readonly skipped: number } {
  let state = createLongitudinalPatientState(input.patientId, input.receivedAt)
  const labels: Record<string, string> = { ...LABEL_METRIK_VITAL_EMR }
  const vitalsProj = emrVitalsToLongitudinalEvents(input.vitals, input.patientId, input.consent, input.receivedAt)
  let skipped = vitalsProj.skipped
  const tryIngest = (ev: LongitudinalEvent) => {
    try {
      state = ingestLongitudinalEvent(state, ev).state
    } catch {
      skipped += 1
    }
  }
  for (const ev of vitalsProj.events) tryIngest(ev)

  const receivedMs = Date.parse(input.receivedAt)
  for (const item of input.supportive ?? []) {
    if (item.category !== 'Lab') continue
    const takenMs = parseFiniteIso(item.takenAt)
    const value = parsePositiveNum(item.value)
    const unit = item.unit?.trim() ?? ''
    const metric = normalizeLabMetricKey(item.name)
    if (takenMs === null || !Number.isFinite(receivedMs) || takenMs > receivedMs + 300_000 || value === null || !unit || !metric) {
      skipped += 1
      continue
    }
    const iso = new Date(takenMs).toISOString()
    const semanticState: SemanticState = item.dicatatOleh ? (item.dicatatOleh.klinisi ? 'clinician-entered' : 'patient-reported') : 'imported'
    labels[metric] = item.name.trim()
    tryIngest({
      id: `emr-supportive:${item.id}:${metric}`,
      subjectId: input.patientId,
      domain: 'lab',
      metric,
      value,
      unit,
      recordedAt: iso,
      confidence: 1,
      provenance: { sourceKind: 'clinical-system', sourceId: `panaceamed:supportive:${item.id}`, capturedAt: iso, receivedAt: input.receivedAt, method: item.method?.trim() || `emr-lab:${semanticState}` },
      consent: input.consent,
      review: { state: 'not-required' },
      semanticState,
      tags: ['ai-emr', ...(item.encounterId ? [`encounter:${item.encounterId}`] : [])],
    })
  }
  for (const extra of input.extraEvents ?? []) tryIngest(extra)
  return { state, labels, skipped }
}

function isObservedEligible(ev: LongitudinalEvent, patientId: string, purpose: ConsentPurpose, nowMs: number): ev is LongitudinalEvent<number> {
  if (ev.subjectId !== patientId || typeof ev.value !== 'number' || !Number.isFinite(ev.value)) return false
  const ms = parseFiniteIso(ev.recordedAt)
  if (ms === null || ms > nowMs || ev.review.state === 'rejected') return false
  if (!isConsentActive(ev.consent, purpose, nowMs)) return false
  return ev.semanticState === undefined || OBSERVED_STATES.has(ev.semanticState)
}

function incomparabilityReason(a: LongitudinalEvent<number>, b: LongitudinalEvent<number>): FollowUpIncomparabilityReason | null {
  const unitA = a.unit?.trim() ?? ''
  const unitB = b.unit?.trim() ?? ''
  if (!unitA || !unitB || unitA !== unitB) return 'units'
  const methodA = a.provenance.method?.trim() ?? ''
  const methodB = b.provenance.method?.trim() ?? ''
  if (!methodA || !methodB || methodA !== methodB) return 'method'
  if (a.provenance.sourceKind !== b.provenance.sourceKind) return 'source-kind'
  if ((a.provenance.version?.trim() ?? '') !== (b.provenance.version?.trim() ?? '')) return 'protocol-version'
  if ((a.semanticState ?? '') !== (b.semanticState ?? '')) return 'observation-type'
  if (Date.parse(a.recordedAt) >= Date.parse(b.recordedAt)) return 'timestamp'
  return null
}

const compatSig = (e: LongitudinalEvent<number>): string =>
  [e.unit?.trim() ?? '', e.provenance.method?.trim() ?? '', e.provenance.sourceKind, e.provenance.version?.trim() ?? '', e.semanticState ?? ''].join('|')

const toTraceable = (e: LongitudinalEvent<number>, labels: Record<string, string>): TraceableObservation => ({
  id: e.id,
  metric: e.metric,
  label: labelMetrik(e.metric, labels),
  value: e.value,
  unit: e.unit?.trim() ?? '',
  recordedAt: e.recordedAt,
  date: e.recordedAt.slice(0, 10),
  sourceKind: e.provenance.sourceKind,
  sourceId: e.provenance.sourceId,
  method: e.provenance.method?.trim() || 'unspecified',
  sourceLabel: formatObservationSource(e),
  ...(e.semanticState ? { semanticState: e.semanticState } : {}),
})

const summarizeVisit = (visit: FollowUpVisitWindow, fallbackLabel: string): FollowUpVisitContextSummary => ({
  id: visit.id,
  label: visit.label?.trim() || fallbackLabel,
  openedAt: visit.openedAt,
  date: visit.openedAt.slice(0, 10),
  chiefComplaint: visit.record?.anamnesis?.keluhanUtama?.trim() || null,
  problemTitles: (visit.record?.problems ?? []).map((p) => p.title.trim()).filter(Boolean),
  verifiedPlanItems: (visit.record?.plan ?? []).filter((p) => p.status === 'diverifikasi' && p.text.trim()).map((p) => p.text.trim()),
  signedBy: visit.record?.signedBy?.trim() || null,
  signedAt: visit.record?.signedAt?.trim() || null,
})

const latestByTime = (items: Iterable<LongitudinalEvent<number>>): LongitudinalEvent<number> | undefined =>
  [...items].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)).pop()

/** Compares two clinician-selected visits with fail-closed authz, consent, provenance, and chronological guards. */
export function compareAuthorizedFollowUpVisits(input: {
  readonly actor: FollowUpActor | null | undefined
  readonly policy: FollowUpAccessPolicy | null | undefined
  readonly patientId: string
  readonly state: LongitudinalPatientState
  readonly visitA: FollowUpVisitWindow
  readonly visitB: FollowUpVisitWindow
  readonly now: Date | string
  readonly consentPurpose?: ConsentPurpose
  readonly labels?: Record<string, string>
}): FollowUpComparisonResult {
  const auth = authorizeFollowUpAccess(input.actor, input.patientId, input.policy)
  if (!auth.ok) return { ok: false, reason: auth.reason }
  const pid = input.patientId.trim()
  if (input.state.subjectId !== pid || input.visitA.patientId !== pid || input.visitB.patientId !== pid) {
    return { ok: false, reason: 'patient_mismatch' }
  }
  if (input.visitA.id === input.visitB.id) return { ok: false, reason: 'same_visit' }

  const nowMs = input.now instanceof Date ? input.now.getTime() : parseFiniteIso(input.now)
  const openAMs = parseFiniteIso(input.visitA.openedAt)
  const openBMs = parseFiniteIso(input.visitB.openedAt)
  if (nowMs === null || !Number.isFinite(nowMs) || openAMs === null || openBMs === null) {
    return { ok: false, reason: 'invalid_timestamp' }
  }

  const [earlierVisit, laterVisit, earlierOpenMs, laterOpenMs] =
    openAMs <= openBMs ? [input.visitA, input.visitB, openAMs, openBMs] : [input.visitB, input.visitA, openBMs, openAMs]

  // Keep pre-visit triage vitals (<=2h or 25% of gap) with laterVisit; bound earlierVisit strictly before laterStartMs.
  const triageGraceMs = Math.min(2 * 3600_000, Math.floor(Math.max(0, laterOpenMs - earlierOpenMs) / 4))
  const laterStartMs = parseFiniteIso(laterVisit.windowStartAt) ?? (laterOpenMs - triageGraceMs)
  const laterEndMs = Math.min(nowMs, parseFiniteIso(laterVisit.windowEndAt) ?? parseFiniteIso(laterVisit.closedAt) ?? nowMs)
  const earlierStartMs = parseFiniteIso(earlierVisit.windowStartAt) ?? (earlierOpenMs - 24 * 3600_000)
  const earlierEndMs = Math.min(
    parseFiniteIso(earlierVisit.windowEndAt) ?? parseFiniteIso(earlierVisit.closedAt) ?? (laterStartMs > earlierStartMs ? laterStartMs - 1 : earlierOpenMs),
    laterStartMs > earlierStartMs ? laterStartMs - 1 : nowMs,
  )

  const purpose = input.consentPurpose ?? 'clinical-support'
  const labels = input.labels ?? {}
  const comparable: ComparableObservationChange[] = []
  const incomparable: IncomparableObservationPair[] = []
  const singleVisitOnly: SingleVisitObservation[] = []
  const pushIncomparable = (metric: string, earlierEv: LongitudinalEvent<number>, laterEv: LongitudinalEvent<number>, fallback?: FollowUpIncomparabilityReason) => {
    const reason = incomparabilityReason(earlierEv, laterEv) ?? fallback ?? 'method'
    incomparable.push({
      metric,
      label: labelMetrik(metric, labels),
      earlier: toTraceable(earlierEv, labels),
      later: toTraceable(laterEv, labels),
      reason,
      reasonLabel: FOLLOW_UP_INCOMPARABILITY_LABEL[reason],
    })
  }

  for (const metric of Object.keys(input.state.metricEventIds).sort()) {
    const eligible = eventsForMetric(input.state, metric).filter((ev) => isObservedEligible(ev, pid, purpose, nowMs))
    if (eligible.length === 0) continue
    const earlierBySig = new Map<string, LongitudinalEvent<number>>()
    const laterBySig = new Map<string, LongitudinalEvent<number>>()
    for (const ev of eligible) {
      const tags = ev.tags ?? []
      const hasE = tags.includes(`encounter:${earlierVisit.id}`)
      const hasL = tags.includes(`encounter:${laterVisit.id}`)
      const ms = Date.parse(ev.recordedAt)
      const bucket = hasL && !hasE ? 'later' : hasE && !hasL ? 'earlier' : ms >= laterStartMs && ms <= laterEndMs ? 'later' : ms >= earlierStartMs && ms <= earlierEndMs ? 'earlier' : null
      if (bucket === 'earlier') earlierBySig.set(compatSig(ev), ev)
      else if (bucket === 'later') laterBySig.set(compatSig(ev), ev)
    }
    if (earlierBySig.size === 0 && laterBySig.size === 0) continue

    const matched = new Set<string>()
    for (const [sig, beforeEv] of earlierBySig.entries()) {
      const afterEv = laterBySig.get(sig)
      if (!afterEv) continue
      matched.add(sig)
      if (incomparabilityReason(beforeEv, afterEv)) {
        pushIncomparable(metric, beforeEv, afterEv)
      } else {
        const before = toTraceable(beforeEv, labels)
        const after = toTraceable(afterEv, labels)
        const absoluteDelta = Number((after.value - before.value).toFixed(4))
        const relativeDelta = Math.abs(before.value) <= 1e-9 ? null : absoluteDelta / Math.abs(before.value)
        comparable.push({ metric, label: before.label, unit: after.unit, before, after, absoluteDelta, relativeDelta, sourceLabel: after.sourceLabel, method: after.method })
      }
    }

    const unmatchedE = [...earlierBySig.entries()].filter(([sig]) => !matched.has(sig)).map(([, ev]) => ev)
    const unmatchedL = [...laterBySig.entries()].filter(([sig]) => !matched.has(sig)).map(([, ev]) => ev)
    if (unmatchedE.length > 0 && unmatchedL.length > 0) {
      pushIncomparable(metric, latestByTime(unmatchedE)!, latestByTime(unmatchedL)!, 'method')
    } else if (unmatchedE.length > 0 && laterBySig.size > 0) {
      pushIncomparable(metric, latestByTime(unmatchedE)!, latestByTime(laterBySig.values())!, 'method')
    } else if (unmatchedL.length > 0 && earlierBySig.size > 0) {
      pushIncomparable(metric, latestByTime(earlierBySig.values())!, latestByTime(unmatchedL)!, 'method')
    } else if (unmatchedE.length > 0) {
      const obs = toTraceable(latestByTime(unmatchedE)!, labels)
      singleVisitOnly.push({ metric, label: obs.label, visitRole: 'earlier', visitId: earlierVisit.id, observation: obs })
    } else if (unmatchedL.length > 0) {
      const obs = toTraceable(latestByTime(unmatchedL)!, labels)
      singleVisitOnly.push({ metric, label: obs.label, visitRole: 'later', visitId: laterVisit.id, observation: obs })
    }
  }

  comparable.sort((a, b) => (Math.abs(b.relativeDelta ?? 0) - Math.abs(a.relativeDelta ?? 0)) || a.metric.localeCompare(b.metric))
  incomparable.sort((a, b) => a.metric.localeCompare(b.metric))
  singleVisitOnly.sort((a, b) => a.metric.localeCompare(b.metric))

  return {
    ok: true,
    patientId: pid,
    comparedAt: new Date(nowMs).toISOString(),
    earlierVisit: summarizeVisit(earlierVisit, 'Baseline visit'),
    laterVisit: summarizeVisit(laterVisit, 'Follow-up visit'),
    comparable,
    incomparable,
    singleVisitOnly,
    boundaries: { observationComparisonOnly: true, containsAutoDiagnosis: false, containsTreatmentRecommendation: false, aiGenerated: false },
  }
}

const formatSignedDelta = (delta: number, unit: string): string =>
  Math.abs(delta) < 1e-9 ? `0 ${unit}` : `${delta > 0 ? '+' : '−'}${angka(Math.abs(delta))} ${unit}`

/** Builds deterministic SOAP handoff text (no re-entry, no AI, no auto-diagnosis, no auto-sign). */
export function buildFollowUpSoapDraft(comparison: AuthorizedFollowUpComparison): FollowUpSoapDraft {
  const header = `Follow-up comparison (${comparison.earlierVisit.date} [${comparison.earlierVisit.id}] vs ${comparison.laterVisit.date} [${comparison.laterVisit.id}])`
  const subjLines: string[] = [header]
  if (comparison.earlierVisit.chiefComplaint) subjLines.push(`Prior visit (${comparison.earlierVisit.date}) chief complaint: ${comparison.earlierVisit.chiefComplaint}`)
  if (comparison.laterVisit.chiefComplaint) subjLines.push(`Follow-up visit (${comparison.laterVisit.date}) chief complaint: ${comparison.laterVisit.chiefComplaint}`)

  const objLines: string[] = [header]
  if (comparison.comparable.length > 0) {
    objLines.push('Comparable changes (same method and unit):')
    for (const r of comparison.comparable) {
      const pct = r.relativeDelta !== null ? ` (${r.relativeDelta >= 0 ? '+' : '−'}${Math.round(Math.abs(r.relativeDelta) * 100)}%)` : ''
      objLines.push(`- ${r.label}: ${angka(r.before.value)} → ${angka(r.after.value)} ${r.unit} (${formatSignedDelta(r.absoluteDelta, r.unit)}${pct}) · ${r.before.date} → ${r.after.date} · Source: ${r.sourceLabel}`)
    }
  } else {
    objLines.push('Comparable changes: none recorded with matching method and unit.')
  }
  if (comparison.incomparable.length > 0) {
    objLines.push('Shown separately (not compared — no delta calculated):')
    for (const p of comparison.incomparable) {
      objLines.push(`- ${p.label} [${p.reason}]: ${p.earlier.date} ${angka(p.earlier.value)} ${p.earlier.unit} (${p.earlier.sourceLabel}) | ${p.later.date} ${angka(p.later.value)} ${p.later.unit} (${p.later.sourceLabel})`)
    }
  }
  if (comparison.singleVisitOnly.length > 0) {
    objLines.push('Recorded in one visit only (no paired baseline/follow-up value):')
    for (const s of comparison.singleVisitOnly) {
      objLines.push(`- ${s.label}: ${s.observation.date} ${angka(s.observation.value)} ${s.observation.unit} (${s.observation.sourceLabel})`)
    }
  }

  const provenanceNotice = 'Observation summary copied from recorded longitudinal data without AI inference, diagnosis, or therapy recommendation. Clinician review and explicit signature required.'
  return {
    subjectiveNote: subjLines.join('\n'),
    objectiveNote: `${objLines.join('\n')}\nNote: ${provenanceNotice}`,
    provenanceNotice,
    containsAutoDiagnosis: false,
    containsTreatmentRecommendation: false,
    autoSigned: false,
    aiGenerated: false,
  }
}

const ANAMNESIS_KEYS: readonly (keyof Anamnesis)[] = [
  'keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan',
  'riwayatAlergi', 'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi',
]

/** Creates a clean, unsigned manual SOAP EMR record when AI is disabled. */
export function createManualEmptyEmrRecord(patientId: string, nowIso: string, id: string): EMRRecord {
  const pid = patientId.trim()
  if (!pid) throw new Error('patientId must not be blank')
  if (!id.trim()) throw new Error('record id must not be blank')
  if (parseFiniteIso(nowIso) === null) throw new Error('nowIso must be a valid ISO timestamp')
  const anamnesis = Object.fromEntries(ANAMNESIS_KEYS.map((k) => [k, ''])) as unknown as Anamnesis
  return {
    id: id.trim(),
    patientId: pid,
    createdAt: nowIso,
    updatedAt: nowIso,
    anamnesis,
    physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false },
    problems: [],
    plan: [],
    references: [],
  }
}

// Pure canonical two-visit clinical follow-up comparison engine.
// Operates over ONE patient identity and ONE canonical LongitudinalPatientState.
// Never generates diagnoses, therapy recommendations, synthetic readings, or auto-signatures.
import {
  createLongitudinalPatientState, ingestLongitudinalEvent, isConsentActive,
  type ConsentEnvelope, type ConsentPurpose, type LongitudinalEvent,
  type LongitudinalPatientState, type LongitudinalProvenance, type SemanticState,
} from '../../../lib/panaceaLongitudinalState.ts'
import { emrVitalsToLongitudinalEvents, LABEL_METRIK_VITAL_EMR, type VitalTercatat } from '../../../lib/emrLongitudinalBridge.ts'
import { angka, asal, labelMetrik, type SudutPandang } from '../../../lib/perubahanLongitudinal.ts'
import type { EMRRecord, SupportiveResult } from '../../../lib/types.ts'

const OBSERVED_STATES = new Set<SemanticState>(['measured', 'imported', 'clinician-entered', 'patient-reported', 'clinician-reviewed'])
export type FollowUpSourceKind = LongitudinalProvenance['sourceKind']
export type FollowUpIncomparabilityReason = 'units' | 'source-kind' | 'method' | 'protocol-version' | 'observation-type' | 'timestamp'
export type FollowUpDenialReason = 'unauthenticated' | 'not-clinician' | 'str-unverified' | 'outside-care-team'

export const FOLLOW_UP_INCOMPARABILITY_LABEL: Record<FollowUpIncomparabilityReason, string> = {
  units: 'Recorded units differ (no unit conversion applied — shown separately without a delta).',
  'source-kind': 'Recorded sources differ (readings kept separate without a delta).',
  method: 'Recorded measurement methods differ (e.g., clinic vs home — shown separately without a delta).',
  'protocol-version': 'Recorded measurement protocol changed (shown separately without a delta).',
  'observation-type': 'Readings represent different observation types (e.g., clinician-entered vs patient-reported — shown separately without a delta).',
  timestamp: 'Readings share the same timestamp (no longitudinal change computed).',
}

export interface FollowUpAccessContext {
  actorId: string
  actorRole: string
  strVerified?: boolean
  authorizedCareTeamIds?: readonly string[]
  policy?: 'care-team-strict' | 'session-scoped-preview'
}
export type FollowUpAccessDecision = { allowed: true; careTeamEnforced: boolean } | { allowed: false; reason: FollowUpDenialReason }

export function authorizeFollowUpCareTeam(access: FollowUpAccessContext): FollowUpAccessDecision {
  const actorId = String(access.actorId ?? '').trim()
  if (!actorId) return { allowed: false, reason: 'unauthenticated' }
  if (access.actorRole === 'owner') return { allowed: true, careTeamEnforced: true }
  if (access.actorRole !== 'dokter') return { allowed: false, reason: 'not-clinician' }
  if (access.strVerified !== true) return { allowed: false, reason: 'str-unverified' }
  if ((access.policy ?? 'care-team-strict') === 'session-scoped-preview') return { allowed: true, careTeamEnforced: false }
  return (access.authorizedCareTeamIds ?? []).includes(actorId) ? { allowed: true, careTeamEnforced: true } : { allowed: false, reason: 'outside-care-team' }
}

export interface FollowUpVisitRef {
  id: string; label?: string; recordedAt: string
  record?: Pick<EMRRecord, 'id' | 'createdAt' | 'updatedAt' | 'signedBy' | 'signedAt' | 'anamnesis' | 'problems' | 'plan' | 'primaryDiagnosis'>
}
export interface FollowUpObservationView {
  id: string; visitId: string; metric: string; label: string; value: number; unit: string
  recordedAt: string; date: string; sourceKind: FollowUpSourceKind; method: string
  version?: string; semanticState?: SemanticState; sourceLabel: string
}
export interface ComparableFollowUpRow {
  metric: string; label: string; unit: string; earlier: FollowUpObservationView; later: FollowUpObservationView
  absoluteDelta: number; relativeDelta: number | null
}
export interface NotComparableFollowUpRow {
  metric: string; label: string; reason: FollowUpIncomparabilityReason; reasonLabel: string
  delta: null; observations: readonly [FollowUpObservationView, FollowUpObservationView]
}
export interface SingleVisitObservationRow { visitSlot: 'earlier' | 'later'; observation: FollowUpObservationView }
export interface VisitNarrativeEntry { id: string; date: string; signed: boolean; signedBy?: string; chiefComplaint: string; problems: string[]; verifiedPlan: string[] }
export interface VisitNarrativeDiff { earlier: VisitNarrativeEntry; later: VisitNarrativeEntry; carriedProblemTitles: string[]; newProblemTitles: string[] }

export interface FollowUpComparisonResult {
  authorized: boolean; careTeamEnforced: boolean; denialReason?: FollowUpDenialReason; error?: 'same-visit' | 'invalid-time'
  subjectId: string | null
  earlierVisit: { id: string; label: string; recordedAt: string } | null
  laterVisit: { id: string; label: string; recordedAt: string } | null
  comparable: ComparableFollowUpRow[]; notComparable: NotComparableFollowUpRow[]; singleVisit: SingleVisitObservationRow[]
  visitNarrative: VisitNarrativeDiff | null
}

const text = (v?: string) => String(v ?? '').trim()
const metricSlug = (name: string) => { const s = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); return s ? `supportive.${s}` : '' }
const parseNum = (raw: string) => { const t = String(raw ?? '').trim(); if (!t || !/^-?\d+(?:\.\d+)?$/.test(t)) return null; const n = Number(t); return Number.isFinite(n) ? n : null }

function formatSourceLabel(method: string | undefined, sourceKind: FollowUpSourceKind, semanticState: SemanticState | undefined, sudut: SudutPandang): string {
  const base = asal(method, sourceKind, sudut), clean = text(method), parts = [base]
  if (clean && !clean.startsWith('emr-vital:') && clean !== base) parts.push(clean)
  else if (semanticState && semanticState !== 'measured' && !base.includes(semanticState)) parts.push(semanticState)
  return parts.join(' · ')
}

/** Projects numeric EMR supportive/lab results into canonical LongitudinalEvent records (one longitudinal state). */
export function emrSupportiveToLongitudinalEvents(results: readonly SupportiveResult[], subjectId: string, consent: ConsentEnvelope, receivedAt: string) {
  const events: LongitudinalEvent<number>[] = [], labels: Record<string, string> = {}
  let skipped = 0
  const maxMs = Date.parse(receivedAt) + 5 * 60_000, grantedMs = Date.parse(consent.grantedAt)
  for (const r of results) {
    const t = Date.parse(r.takenAt), value = parseNum(r.value), metric = metricSlug(r.name), unit = text(r.unit)
    if (!Number.isFinite(t) || !Number.isFinite(maxMs) || t > maxMs || value === null || !metric || !unit) { skipped++; continue }
    const iso = new Date(t).toISOString()
    const semanticState: SemanticState = r.dicatatOleh ? (r.dicatatOleh.klinisi ? 'clinician-entered' : 'patient-reported') : 'imported'
    const method = text(r.measurementMethod) || `emr-supportive:${r.category.toLowerCase()}`
    const sourceKind: FollowUpSourceKind = r.sourceKind ?? 'clinical-system'
    const encTag = text(r.encounterId) ? [`encounter:${text(r.encounterId)}`] : []
    const rev = text(r.revokedAt), revMs = rev ? Date.parse(rev) : Number.NaN
    const eventConsent: ConsentEnvelope = !rev ? consent : (Number.isFinite(revMs) && Number.isFinite(grantedMs) && revMs >= grantedMs ? { ...consent, revokedAt: new Date(revMs).toISOString() } : { ...consent, granted: false })
    labels[metric] = text(r.name)
    events.push({
      id: `emr-supportive:${r.id}:${metric}`, subjectId, domain: r.category === 'Lab' ? 'lab' : 'other', metric, value, unit, recordedAt: iso, confidence: 1,
      provenance: { sourceKind, sourceId: `panaceamed:supportive:${r.id}`, capturedAt: iso, receivedAt, method },
      consent: eventConsent, review: { state: 'not-required' }, semanticState, tags: ['ai-emr', `semantic-state:${semanticState}`, ...encTag],
    })
  }
  return { events, labels, skipped }
}

/** Builds one canonical LongitudinalPatientState for a patient from existing EMR vitals, supportive results, and canonical events. */
export function buildClinicalFollowUpState(params: {
  subjectId: string; vitals: readonly VitalTercatat[]; supportive?: readonly SupportiveResult[]
  extraEvents?: readonly LongitudinalEvent[]; asOf: Date; consentGrantedAt?: string
}) {
  const receivedAt = params.asOf.toISOString()
  const consent: ConsentEnvelope = { granted: true, purposes: ['clinical-support'], grantedAt: params.consentGrantedAt ?? '1970-01-01T00:00:00.000Z' }
  let state = createLongitudinalPatientState(params.subjectId, receivedAt)
  const vOut = emrVitalsToLongitudinalEvents(params.vitals, params.subjectId, consent, receivedAt)
  const sOut = emrSupportiveToLongitudinalEvents(params.supportive ?? [], params.subjectId, consent, receivedAt)
  const labels: Record<string, string> = { ...LABEL_METRIK_VITAL_EMR, ...sOut.labels }
  let skipped = vOut.skipped + sOut.skipped
  for (const e of [...vOut.events, ...sOut.events, ...(params.extraEvents ?? [])]) {
    try { state = ingestLongitudinalEvent(state, e).state } catch { skipped++ }
  }
  return { state, labels, skipped }
}

const startOfUtcDayMs = (ms: number) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) }

function assignVisitId(e: LongitudinalEvent<number>, sortedVisits: readonly { id: string; atMs: number; windowStartMs: number }[]): string | null {
  const tag = e.tags?.find((t) => t.startsWith('encounter:'))
  if (tag) return tag.slice('encounter:'.length).trim() || null
  const t = Date.parse(e.recordedAt)
  if (!Number.isFinite(t) || !sortedVisits.length || t < sortedVisits[0]!.windowStartMs) return null
  let chosen: string | null = null
  for (const v of sortedVisits) { if (t >= v.windowStartMs) chosen = v.id; else break }
  return chosen
}

const compKey = (e: LongitudinalEvent<number>) => JSON.stringify([text(e.unit), e.provenance.sourceKind, text(e.provenance.method), text(e.provenance.version), e.semanticState ?? ''])

function incomparabilityReason(a: LongitudinalEvent<number>, b: LongitudinalEvent<number>): FollowUpIncomparabilityReason | null {
  if (!text(a.unit) || !text(b.unit) || text(a.unit) !== text(b.unit)) return 'units'
  if (a.provenance.sourceKind !== b.provenance.sourceKind) return 'source-kind'
  if (!text(a.provenance.method) || !text(b.provenance.method) || text(a.provenance.method) !== text(b.provenance.method)) return 'method'
  if (text(a.provenance.version) !== text(b.provenance.version)) return 'protocol-version'
  if (a.semanticState !== b.semanticState) return 'observation-type'
  if (Date.parse(a.recordedAt) >= Date.parse(b.recordedAt)) return 'timestamp'
  return null
}

function toView(e: LongitudinalEvent<number>, visitId: string, labels: Record<string, string>, sudut: SudutPandang): FollowUpObservationView {
  return {
    id: e.id, visitId, metric: e.metric, label: labelMetrik(e.metric, labels), value: e.value, unit: text(e.unit),
    recordedAt: e.recordedAt, date: e.recordedAt.slice(0, 10), sourceKind: e.provenance.sourceKind,
    method: text(e.provenance.method) || 'unspecified', ...(e.provenance.version ? { version: e.provenance.version } : {}),
    ...(e.semanticState ? { semanticState: e.semanticState } : {}),
    sourceLabel: formatSourceLabel(e.provenance.method, e.provenance.sourceKind, e.semanticState, sudut),
  }
}

function buildVisitNarrative(earlier: FollowUpVisitRef, later: FollowUpVisitRef): VisitNarrativeDiff | null {
  if (!earlier.record && !later.record) return null
  const ext = (v: FollowUpVisitRef): VisitNarrativeEntry => ({
    id: v.id, date: (v.record?.createdAt ?? v.recordedAt).slice(0, 10), signed: Boolean(v.record?.signedAt),
    ...(v.record?.signedBy ? { signedBy: v.record.signedBy } : {}),
    chiefComplaint: text(v.record?.anamnesis?.keluhanUtama) || '—',
    problems: (v.record?.problems ?? []).map((p) => text(p.title)).filter(Boolean),
    verifiedPlan: (v.record?.plan ?? []).filter((i) => i.status === 'diverifikasi').map((i) => text(i.text)).filter(Boolean),
  })
  const eInfo = ext(earlier), lInfo = ext(later), prevSet = new Set(eInfo.problems.map((p) => p.toLowerCase()))
  return {
    earlier: eInfo, later: lInfo,
    carriedProblemTitles: lInfo.problems.filter((p) => prevSet.has(p.toLowerCase())),
    newProblemTitles: lInfo.problems.filter((p) => !prevSet.has(p.toLowerCase())),
  }
}

export function compareFollowUpVisits(params: {
  access: FollowUpAccessContext; state: LongitudinalPatientState; visitA: FollowUpVisitRef; visitB: FollowUpVisitRef
  allVisits?: readonly FollowUpVisitRef[]; asOf: Date; consentPurpose?: ConsentPurpose; labels?: Record<string, string>; sudut?: SudutPandang
}): FollowUpComparisonResult {
  const decision = authorizeFollowUpCareTeam(params.access)
  const empty = { earlierVisit: null, laterVisit: null, comparable: [], notComparable: [], singleVisit: [], visitNarrative: null }
  if (!decision.allowed) return { authorized: false, careTeamEnforced: true, denialReason: decision.reason, subjectId: null, ...empty }

  const asOfMs = params.asOf.getTime(), tA = Date.parse(params.visitA.recordedAt), tB = Date.parse(params.visitB.recordedAt)
  if (!Number.isFinite(asOfMs) || !Number.isFinite(tA) || !Number.isFinite(tB)) {
    return { authorized: true, careTeamEnforced: decision.careTeamEnforced, error: 'invalid-time', subjectId: params.state.subjectId, ...empty }
  }
  if (params.visitA.id === params.visitB.id) {
    return { authorized: true, careTeamEnforced: decision.careTeamEnforced, error: 'same-visit', subjectId: params.state.subjectId, ...empty }
  }

  const [earlierVisit, laterVisit] = tA <= tB ? [params.visitA, params.visitB] : [params.visitB, params.visitA]
  const consentPurpose: ConsentPurpose = params.consentPurpose ?? 'clinical-support'
  const labels = { ...LABEL_METRIK_VITAL_EMR, ...(params.labels ?? {}) }
  const sudut: SudutPandang = params.sudut ?? 'dokter'

  const pool = new Map<string, FollowUpVisitRef>()
  for (const v of [earlierVisit, laterVisit, ...(params.allVisits ?? [])]) if (!pool.has(v.id)) pool.set(v.id, v)
  const rawVisits = [...pool.values()].map((v) => ({ id: v.id, atMs: Date.parse(v.recordedAt) })).filter((v) => Number.isFinite(v.atMs)).sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id))
  const sortedAllVisits = rawVisits.map((v, i) => {
    const dayStart = startOfUtcDayMs(v.atMs)
    return { ...v, windowStartMs: i === 0 ? Math.min(v.atMs, dayStart) : (dayStart > rawVisits[i - 1]!.atMs ? dayStart : v.atMs) }
  })

  const byMetric = new Map<string, { earlier: LongitudinalEvent<number>[]; later: LongitudinalEvent<number>[] }>()
  for (const e of Object.values(params.state.eventsById)) {
    if (e.subjectId !== params.state.subjectId || typeof e.value !== 'number' || !Number.isFinite(e.value)) continue
    const recMs = Date.parse(e.recordedAt)
    if (!Number.isFinite(recMs) || recMs > asOfMs || e.review.state === 'rejected') continue
    if (!isConsentActive(e.consent, consentPurpose, asOfMs)) continue
    if (e.semanticState && !OBSERVED_STATES.has(e.semanticState)) continue
    const assigned = assignVisitId(e as LongitudinalEvent<number>, sortedAllVisits)
    if (assigned !== earlierVisit.id && assigned !== laterVisit.id) continue
    const bucket = byMetric.get(e.metric) ?? { earlier: [], later: [] }
    ;(assigned === earlierVisit.id ? bucket.earlier : bucket.later).push(e as LongitudinalEvent<number>)
    byMetric.set(e.metric, bucket)
  }

  const comparable: ComparableFollowUpRow[] = [], notComparable: NotComparableFollowUpRow[] = [], singleVisit: SingleVisitObservationRow[] = []
  const asc = (list: LongitudinalEvent<number>[]) => list.slice().sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt) || a.id.localeCompare(b.id))
  const last = <T,>(list: T[]): T => list[list.length - 1]

  for (const [metric, bucket] of [...byMetric.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const eList = asc(bucket.earlier), lList = asc(bucket.later)
    if (!eList.length && lList.length) { singleVisit.push({ visitSlot: 'later', observation: toView(last(lList), laterVisit.id, labels, sudut) }); continue }
    if (!lList.length && eList.length) { singleVisit.push({ visitSlot: 'earlier', observation: toView(last(eList), earlierVisit.id, labels, sudut) }); continue }

    const eByKey = new Map<string, LongitudinalEvent<number>>(), lByKey = new Map<string, LongitudinalEvent<number>>()
    for (const e of eList) eByKey.set(compKey(e), e)
    for (const e of lList) lByKey.set(compKey(e), e)
    const matchedE = new Set<string>(), matchedL = new Set<string>()

    for (const [k, eObs] of eByKey.entries()) {
      const lObs = lByKey.get(k)
      if (!lObs) continue
      matchedE.add(eObs.id); matchedL.add(lObs.id)
      const reason = incomparabilityReason(eObs, lObs)
      const eView = toView(eObs, earlierVisit.id, labels, sudut), lView = toView(lObs, laterVisit.id, labels, sudut)
      if (reason || eObs.id === lObs.id) {
        const finalReason = reason ?? 'timestamp'
        notComparable.push({ metric, label: eView.label, reason: finalReason, reasonLabel: FOLLOW_UP_INCOMPARABILITY_LABEL[finalReason], delta: null, observations: [eView, lView] })
      } else {
        const absoluteDelta = Number((lObs.value - eObs.value).toFixed(4))
        comparable.push({ metric, label: eView.label, unit: eView.unit, earlier: eView, later: lView, absoluteDelta, relativeDelta: eObs.value !== 0 ? absoluteDelta / Math.abs(eObs.value) : null })
      }
    }

    const unE = [...eByKey.values()].filter((e) => !matchedE.has(e.id))
    const unL = [...lByKey.values()].filter((e) => !matchedL.has(e.id))
    const pair = unE.length && unL.length ? [last(unE), last(unL)] : unE.length && lList.length ? [last(unE), last(lList)] : unL.length && eList.length ? [last(eList), last(unL)] : null
    if (pair) {
      const [eObs, lObs] = pair
      const reason = incomparabilityReason(eObs, lObs) ?? 'method'
      notComparable.push({ metric, label: labelMetrik(metric, labels), reason, reasonLabel: FOLLOW_UP_INCOMPARABILITY_LABEL[reason], delta: null, observations: [toView(eObs, earlierVisit.id, labels, sudut), toView(lObs, laterVisit.id, labels, sudut)] })
    }
  }

  return {
    authorized: true, careTeamEnforced: decision.careTeamEnforced, subjectId: params.state.subjectId,
    earlierVisit: { id: earlierVisit.id, label: text(earlierVisit.label) || earlierVisit.recordedAt.slice(0, 10), recordedAt: earlierVisit.recordedAt },
    laterVisit: { id: laterVisit.id, label: text(laterVisit.label) || laterVisit.recordedAt.slice(0, 10), recordedAt: laterVisit.recordedAt },
    comparable, notComparable, singleVisit, visitNarrative: buildVisitNarrative(earlierVisit, laterVisit),
  }
}

const SOAP_FOOTER = 'Note: Factual recorded comparison only; clinician review required (no automated diagnosis or therapy recommendation).'

export function formatFollowUpComparisonForSoap(result: FollowUpComparisonResult): string {
  if (!result.authorized || !result.earlierVisit || !result.laterVisit) return ''
  const lines = [`[Follow-up comparison ${result.earlierVisit.recordedAt.slice(0, 10)} (${result.earlierVisit.id}) -> ${result.laterVisit.recordedAt.slice(0, 10)} (${result.laterVisit.id})]`]
  if (result.comparable.length) {
    lines.push('Comparable observations:')
    for (const r of result.comparable) {
      const s = r.absoluteDelta >= 0 ? '+' : '-'
      const pct = r.relativeDelta !== null ? ` (${s}${Math.round(Math.abs(r.relativeDelta) * 100)}%)` : ''
      lines.push(`- ${r.label}: ${angka(r.earlier.value)} -> ${angka(r.later.value)} ${r.unit} (${s}${angka(Math.abs(r.absoluteDelta))} ${r.unit}${pct}) | ${r.earlier.date} vs ${r.later.date} | source: ${r.later.sourceLabel}`)
    }
  }
  if (result.notComparable.length) {
    lines.push('Separate observations (not compared — no delta computed):')
    for (const r of result.notComparable) {
      const [a, b] = r.observations
      lines.push(`- ${r.label} [${r.reasonLabel}]`, `  • ${a.date}: ${angka(a.value)} ${a.unit} (source: ${a.sourceLabel})`, `  • ${b.date}: ${angka(b.value)} ${b.unit} (source: ${b.sourceLabel})`)
    }
  }
  if (result.singleVisit.length) {
    lines.push('Single-visit observations (no paired reading in the other visit):')
    for (const { observation: o } of result.singleVisit) lines.push(`- ${o.label}: ${angka(o.value)} ${o.unit} (${o.date}; source: ${o.sourceLabel})`)
  }
  if (lines.length === 1) lines.push('No recorded numeric observations available in the selected visits.')
  lines.push(SOAP_FOOTER)
  return lines.join('\n')
}

export function mergeFollowUpSummaryIntoNote(existingNote: string, summaryBlock: string): string {
  const block = summaryBlock.trim()
  if (!block) return existingNote
  const firstLine = block.split('\n')[0] ?? '', existing = existingNote.trim()
  if (!existing) return block
  if (firstLine && existing.includes(firstLine)) {
    const startIdx = existing.indexOf(firstLine), endIdx = existing.indexOf(SOAP_FOOTER, startIdx)
    if (endIdx !== -1) return [existing.slice(0, startIdx).trimEnd(), block, existing.slice(endIdx + SOAP_FOOTER.length).trimStart()].filter(Boolean).join('\n\n')
  }
  return `${existing}\n\n${block}`
}

// Kewajiban klinis yang belum selesai untuk satu pasien, dihitung dari kejadian keselamatan, rujukan
// dan hasil lab. Murni: tidak mengubah apa pun, dan menutup kunjungan tidak pernah menyelesaikannya.
//   blocking = true  -> kunjungan tidak boleh ditutup tanpa penyelesaian atau pengesampingan terdokumentasi
//   blocking = false -> boleh dibawa ke kunjungan berikutnya bila disebut eksplisit beserta penanggung jawabnya
import { verifyTrail } from '../../labResults/domain/lifecycle.js'
import { REFERRAL_FINISHED, referralLifecycle, resultLifecycle } from '../../labResults/domain/definitions.js'
import { rujukanBerisiko } from '../../labResults/service/labResultsService.js'
import type { HasilLabRekam, RujukanRekam } from '../../labResults/service/labResultsService.js'
import { HIGH_RISK_LEVEL, isFinished, isOverdue, safetyLifecycle } from './safetyEvent.js'
import type { SafetyEvent } from './safetyEvent.js'

export const INTERLOCK_POLICY_VERSION = 'encounter-close-1'

export type ObligationReason =
  | 'safety-event-open' | 'safety-event-unresolved' | 'dismissal-needs-second-clinician'
  | 'referral-not-handed-over' | 'referral-open' | 'referral-declined' | 'receiving-facility-unavailable'
  | 'patient-refused-no-plan' | 'capacity-assessment-pending' | 'awaiting-specialist-answer'
  | 'critical-result-not-acted-on' | 'result-not-reviewed' | 'result-not-closed'
  | 'record-integrity'

export interface Obligation {
  kind: 'safety-event' | 'referral' | 'lab-result'
  id: string
  reason: ObligationReason
  blocking: boolean
  /** Teks yang ditulis orang (temuan, alasan rujukan, nama pemeriksaan), bukan ringkasan buatan. */
  label: string
  status: string
  level: number | null
  ownerId: string | null
  dueAt: string | null
  overdue: boolean
}

type Core = Pick<Obligation, 'reason' | 'blocking'>
const sah = (lc: Parameters<typeof verifyTrail>[0], r: { id: string; status: string; trail: unknown }): boolean => {
  if (!Array.isArray(r.trail) || r.trail.some((e) => !e || typeof e !== 'object')) return false
  const v = verifyTrail(lc, r.id, r.trail)
  return v.ok && v.status === r.status
}

function dariKejadian(e: SafetyEvent): Core | null {
  if (isFinished(e.status)) return null
  const tinggi = e.level >= HIGH_RISK_LEVEL
  if (e.status === 'dismissed') return tinggi ? { reason: 'dismissal-needs-second-clinician', blocking: false } : null
  if (e.level === 0) return null
  return { reason: e.status === 'open' ? 'safety-event-open' : 'safety-event-unresolved', blocking: tinggi }
}

function dariRujukan(r: RujukanRekam): Core | null {
  if (REFERRAL_FINISHED.includes(r.status)) return null
  const berisiko = rujukanBerisiko(r)
  switch (r.status) {
    case 'capacity_review': return { reason: 'capacity-assessment-pending', blocking: true }
    case 'patient_refused': return { reason: 'patient-refused-no-plan', blocking: berisiko }
    case 'facility_unavailable': return { reason: 'receiving-facility-unavailable', blocking: berisiko }
    case 'declined': return { reason: 'referral-declined', blocking: berisiko }
    // Pasien sudah diserahterimakan: menunggu jawaban tidak menahan kunjungan di fasilitas pengirim.
    case 'completed': case 'result_returned': return { reason: 'awaiting-specialist-answer', blocking: false }
    default: return berisiko ? { reason: 'referral-not-handed-over', blocking: true } : { reason: 'referral-open', blocking: false }
  }
}

function dariHasil(h: HasilLabRekam): Core | null {
  if (h.status === 'closed') return null
  // Setelah tindakan dicatat, hasil tidak lagi menahan kunjungan, tetapi tetap terbuka sampai ditinjau, diberitahukan dan ditutup.
  if (h.critical && !h.criticalAction) return { reason: 'critical-result-not-acted-on', blocking: true }
  return { reason: h.status === 'received' || h.status === 'pending_review' ? 'result-not-reviewed' : 'result-not-closed', blocking: false }
}

export interface ObligationSources { events: readonly SafetyEvent[]; referrals: readonly RujukanRekam[]; results: readonly HasilLabRekam[] }

export function openObligations(patientId: string, tenantId: string, src: ObligationSources, now: Date): Obligation[] {
  const out: Obligation[] = []
  const milik = (r: { patientId: string; tenantId: string }) => r.patientId === patientId && r.tenantId === tenantId
  const rusak: Core = { reason: 'record-integrity', blocking: true }
  for (const e of src.events.filter(milik)) {
    const c = sah(safetyLifecycle, e) ? dariKejadian(e) : rusak
    if (c) out.push({ kind: 'safety-event', id: e.id, ...c, label: e.findings, status: e.status, level: e.level, ownerId: e.owner?.id ?? null, dueAt: e.due?.at ?? null, overdue: isOverdue(e, now) })
  }
  for (const r of src.referrals.filter(milik)) {
    const c = sah(referralLifecycle, r) ? dariRujukan(r) : rusak
    if (c) out.push({ kind: 'referral', id: r.id, ...c, label: `${r.reason} (${r.toFacility})`, status: r.status, level: null, ownerId: null, dueAt: null, overdue: false })
  }
  for (const h of src.results.filter(milik)) {
    const c = sah(resultLifecycle, h) ? dariHasil(h) : rusak
    if (c) out.push({ kind: 'lab-result', id: h.id, ...c, label: h.item.name, status: h.status, level: null, ownerId: null, dueAt: null, overdue: false })
  }
  // Yang menahan lebih dulu, lalu yang terlambat, lalu tingkat tertinggi; id sebagai penentu terakhir agar urutan tetap.
  return out.sort((x, y) => Number(y.blocking) - Number(x.blocking) || Number(y.overdue) - Number(x.overdue) || (y.level ?? -1) - (x.level ?? -1) || x.id.localeCompare(y.id))
}

export interface CloseRequest { carryForward?: unknown; override?: unknown }
export interface CloseDecisionRecord {
  policyVersion: string
  decidedAt: string
  decidedBy: string
  carriedForward: { ids: string[]; responsibleId: string; followUp: string } | null
  override: { ids: string[]; rationale: string; evidence: string; alternativePlan: string } | null
}
export type CloseDecision =
  | { ok: true; record: CloseDecisionRecord | null; overridden: Obligation[] }
  | { ok: false; error: 'unresolved_safety_obligations' | 'carry_forward_required'; missing: string[]; obligations: Obligation[]; policyVersion: string }

const teks = (v: unknown): string | undefined => { const t = typeof v === 'string' ? v.trim() : ''; return t && t.length <= 1000 ? t : undefined }
const objek = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

/**
 * Boleh menutup kunjungan? Tanpa kewajiban: ya, tanpa isian tambahan. Pengesampingan selalu mungkin bagi
 * klinisi yang bertanggung jawab, tetapi harus menyebut alasan, bukti dan rencana, dan tidak menghapus kewajibannya.
 */
export function decideClose(obligations: Obligation[], req: CloseRequest, actorId: string, bisaBertanggungJawab: (userId: string) => boolean, now: Date): CloseDecision {
  if (!obligations.length) return { ok: true, record: null, overridden: [] }
  const tolak = (error: 'unresolved_safety_obligations' | 'carry_forward_required', missing: string[]): CloseDecision =>
    ({ ok: false, error, missing, obligations, policyVersion: INTERLOCK_POLICY_VERSION })
  const menahan = obligations.filter((o) => o.blocking), dibawa = obligations.filter((o) => !o.blocking)

  let override: CloseDecisionRecord['override'] = null
  if (menahan.length) {
    if (req.override === undefined) return tolak('unresolved_safety_obligations', [])
    const b = objek(req.override), rationale = teks(b.rationale), evidence = teks(b.evidence), alternativePlan = teks(b.alternativePlan)
    const kurang = [...(rationale ? [] : ['override.rationale']), ...(evidence ? [] : ['override.evidence']), ...(alternativePlan ? [] : ['override.alternativePlan'])]
    // Daftar id harus disebut: pengesampingan tidak boleh menyapu item yang belum dilihat klinisi.
    const ids = Array.isArray(b.ids) ? b.ids : []
    kurang.push(...menahan.filter((o) => !ids.includes(o.id)).map((o) => `override.ids:${o.id}`))
    if (kurang.length || !rationale || !evidence || !alternativePlan) return tolak('unresolved_safety_obligations', kurang)
    override = { ids: menahan.map((o) => o.id), rationale, evidence, alternativePlan }
  }

  let carriedForward: CloseDecisionRecord['carriedForward'] = null
  if (dibawa.length) {
    const b = objek(req.carryForward), ids = Array.isArray(b.ids) ? b.ids : [], followUp = teks(b.followUp)
    const responsibleId = typeof b.responsibleId === 'string' && bisaBertanggungJawab(b.responsibleId) ? b.responsibleId : undefined
    const kurang = [...dibawa.filter((o) => !ids.includes(o.id)).map((o) => `carryForward.ids:${o.id}`), ...(followUp ? [] : ['carryForward.followUp']), ...(responsibleId ? [] : ['carryForward.responsibleId'])]
    if (kurang.length || !followUp || !responsibleId) return tolak('carry_forward_required', kurang)
    carriedForward = { ids: dibawa.map((o) => o.id), responsibleId, followUp }
  }
  return { ok: true, record: { policyVersion: INTERLOCK_POLICY_VERSION, decidedAt: now.toISOString(), decidedBy: actorId, carriedForward, override }, overridden: menahan }
}

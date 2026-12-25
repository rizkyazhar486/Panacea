// Use-case kejadian keselamatan klinis. Tanpa HTTP dan tanpa penyimpanan: port, waktu dan id disuntikkan.
import { transition, verifyTrail } from '../../labResults/domain/lifecycle.js'
import type { Actor, TransitionRejection } from '../../labResults/domain/lifecycle.js'
import { TENANT_PRAKTIK } from '../../labResults/service/labResultsService.js'
import type { HasilLabRekam, RepoRekam, RujukanRekam } from '../../labResults/service/labResultsService.js'
import { evaluateDisposition } from '../domain/disposition.js'
import type { SafetyLevel } from '../domain/disposition.js'
import { decideClose, openObligations } from '../domain/obligations.js'
import type { CloseDecision, CloseRequest, Obligation } from '../domain/obligations.js'
import { ENTRY_KINDS, HIGH_RISK_LEVEL, RESOLUTIONS, SAFETY_STATUSES, isFinished, isOverdue, needsOtherClinician, safetyLifecycle } from '../domain/safetyEvent.js'
import type { SafetyEvent } from '../domain/safetyEvent.js'

export interface SafetyContext {
  events: RepoRekam<SafetyEvent>
  referrals: RepoRekam<RujukanRekam>
  results: RepoRekam<HasilLabRekam>
  now: () => Date
  newId: (prefix: string) => string
  /** Klinisi aktif dalam tim perawatan pasien: satu-satunya yang bisa menjadi penanggung jawab. */
  careTeamClinicians: (patientId: string) => string[]
}

export type SafetyRejection = TransitionRejection | 'invalid-input' | 'evidence-required' | 'not-found' | 'forbidden' | 'stale-status' | 'trail-corrupt' | 'level-below-policy' | 'owner-not-in-care-team' | 'second-clinician-required'
export type SafetyResult<T> = { ok: true; value: T } | { ok: false; reason: SafetyRejection; missing?: string[] }
const gagal = (reason: SafetyRejection, missing?: string[]): { ok: false; reason: SafetyRejection; missing?: string[] } => ({ ok: false, reason, ...(missing?.length ? { missing } : {}) })

export const MAX_TEXT = 1000, MAX_ID = 80
const teks = (v: unknown, max = MAX_TEXT): string | undefined => { const t = typeof v === 'string' ? v.trim() : ''; return t && t.length <= max ? t : undefined }
const objek = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const WAKTU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

const PELAPOR: readonly Actor['role'][] = ['clinician', 'nurse', 'lab-staff']
const merawat = (a: Actor, patientId: string) => (a.patientIds ?? []).includes(patientId)
/** Admin membaca untuk operasional; pasien tidak melihat catatan internal lewat rute ini. */
const bolehBaca = (a: Actor, r: { tenantId: string; patientId: string }) =>
  a.tenantId === r.tenantId && (a.role === 'admin' || (PELAPOR.includes(a.role) && merawat(a, r.patientId)))

export type SafetyView = SafetyEvent & { overdue: boolean; missing: string[] }
/** Kekurangan yang tampak apa adanya: tidak ada penanggung jawab, batas waktu, atau pemberitahuan pasien. */
export function view(k: SafetyContext, e: SafetyEvent): SafetyView {
  const selesai = isFinished(e.status)
  return {
    ...e, overdue: isOverdue(e, k.now()),
    missing: selesai ? [] : [
      ...(e.owner ? [] : ['owner']), ...(e.due ? [] : ['due']),
      ...(e.entries.some((x) => x.kind === 'patient-informed' || x.kind === 'patient-unreachable') ? [] : ['patient-informed']),
    ],
  }
}

function batasWaktu(x: unknown, by: string, now: Date): SafetyResult<SafetyEvent['due']> {
  if (x === undefined || x === null) return { ok: true, value: null }
  const b = objek(x), basis = teks(b.basis)
  if (typeof b.at !== 'string' || !WAKTU.test(b.at) || !Number.isFinite(Date.parse(b.at)) || Date.parse(b.at) <= now.getTime()) return gagal('invalid-input', ['due.at'])
  if (!basis) return gagal('evidence-required', ['due.basis'])
  return { ok: true, value: { at: new Date(b.at).toISOString(), basis, by } }
}

export interface RaiseInput {
  patientId?: unknown; findings?: unknown; rationale?: unknown; requiredResponse?: unknown; protocol?: unknown
  disposition?: unknown; level?: unknown; ownerId?: unknown; due?: unknown; referralId?: unknown
}

export function raiseEvent(k: SafetyContext, a: Actor, m: RaiseInput, source?: 'close-override' | 'authority-override'): SafetyResult<SafetyEvent> {
  if (a.tenantId !== TENANT_PRAKTIK) return gagal('tenant-mismatch')
  if (!PELAPOR.includes(a.role)) return gagal('role-not-permitted')
  const patientId = teks(m.patientId, MAX_ID)
  if (!patientId) return gagal('invalid-input', ['patientId'])
  if (!merawat(a, patientId)) return gagal('forbidden')
  const findings = teks(m.findings), rationale = teks(m.rationale), requiredResponse = teks(m.requiredResponse)
  if (!findings || !rationale || !requiredResponse) return gagal('evidence-required', [...(findings ? [] : ['findings']), ...(rationale ? [] : ['rationale']), ...(requiredResponse ? [] : ['requiredResponse'])])
  const protocol = m.protocol === undefined || m.protocol === null || m.protocol === '' ? null : teks(m.protocol)
  if (protocol === undefined) return gagal('invalid-input', ['protocol'])

  const disposition = evaluateDisposition(m.disposition)
  // Tanpa pilihan tingkat, kebijakan yang menentukan. Pelapor boleh menaikkan, tidak menurunkan.
  if (m.level !== undefined && !(Number.isInteger(m.level) && (m.level as number) >= 0 && (m.level as number) <= 4)) return gagal('invalid-input', ['level'])
  const level = (m.level ?? disposition.minimumLevel) as SafetyLevel
  if (level < disposition.minimumLevel) return gagal('level-below-policy')

  const now = k.now(), at = now.toISOString()
  const due = batasWaktu(m.due, a.actorId, now)
  if (!due.ok) return due
  const tim = k.careTeamClinicians(patientId)
  const ownerId = m.ownerId === undefined ? (a.role === 'clinician' ? a.actorId : undefined) : teks(m.ownerId, MAX_ID)
  if (m.ownerId !== undefined && (!ownerId || !(tim.includes(ownerId) || ownerId === a.actorId && a.role === 'clinician'))) return gagal('owner-not-in-care-team')
  const referralId = m.referralId === undefined ? null : teks(m.referralId, MAX_ID)
  if (referralId === undefined || (referralId && !rujukanPasien(k, patientId, referralId))) return gagal('invalid-input', ['referralId'])

  const e: SafetyEvent = {
    id: k.newId('safety'), tenantId: a.tenantId, patientId, status: safetyLifecycle.initial,
    source: source ?? (a.role as 'clinician' | 'nurse' | 'lab-staff'), level, disposition, findings, rationale, requiredResponse, protocol,
    identifiedAt: at, raisedBy: a.actorId, owner: ownerId ? { id: ownerId, assignedBy: a.actorId, at } : null,
    due: due.value, referralId, entries: [], resolution: null, dismissal: null, trail: [],
  }
  k.events.put(e)
  return { ok: true, value: e }
}

function rujukanPasien(k: SafetyContext, patientId: string, id: string): RujukanRekam | undefined {
  const r = k.referrals.get(id)
  return r && r.patientId === patientId && r.tenantId === TENANT_PRAKTIK ? r : undefined
}

function ambil(k: SafetyContext, a: Actor, id: string, expectedStatus?: unknown): SafetyResult<SafetyEvent> {
  const e = k.events.get(id)
  if (!e || !bolehBaca(a, e)) return gagal('not-found') // tidak membocorkan keberadaan
  if (expectedStatus !== undefined && expectedStatus !== e.status) return gagal('stale-status')
  const v = verifyTrail(safetyLifecycle, e.id, e.trail)
  if (!v.ok || v.status !== e.status) return gagal('trail-corrupt')
  return { ok: true, value: e }
}

export interface AdvanceInput { to?: unknown; expectedStatus?: unknown; resolution?: unknown; dismissal?: unknown; referralId?: unknown; reason?: unknown }

export function advanceEvent(k: SafetyContext, a: Actor, id: string, m: AdvanceInput): SafetyResult<SafetyEvent> {
  const g = ambil(k, a, id, m.expectedStatus)
  if (!g.ok) return g
  const e = g.value
  const to = SAFETY_STATUSES.find((s) => s === m.to)
  if (!to) return gagal('invalid-input', ['to'])
  const at = k.now().toISOString()
  const r = transition(safetyLifecycle, { subjectId: e.id, tenantId: e.tenantId, current: e.status, target: to, actor: a, at, trail: e.trail })
  if (!r.ok) return gagal(r.reason)
  const isi: Partial<SafetyEvent> = {}
  const stempel = { at, by: a.actorId }
  // Klinisi yang mengambil alih kejadian tanpa pemilik menjadi penanggung jawabnya.
  if ((to === 'acknowledged' || to === 'acting') && a.role === 'clinician' && !e.owner) isi.owner = { id: a.actorId, assignedBy: a.actorId, at }
  if (to === 'resolved') {
    const u = selesaikan(k, a, e, m); if (!u.ok) return u
    Object.assign(isi, u.value, { resolution: { ...u.value.resolution, ...stempel } })
  }
  if (to === 'dismissed') {
    const b = objek(m.dismissal), rationale = teks(b.rationale), evidence = teks(b.evidence), alternativePlan = teks(b.alternativePlan)
    if (!rationale || !evidence || !alternativePlan) return gagal('evidence-required', [...(rationale ? [] : ['dismissal.rationale']), ...(evidence ? [] : ['dismissal.evidence']), ...(alternativePlan ? [] : ['dismissal.alternativePlan'])])
    // Pengesampingan penutupan kunjungan tidak boleh dihapus oleh orang yang membuatnya.
    if (needsOtherClinician(e) && e.raisedBy === a.actorId) return gagal('second-clinician-required')
    isi.dismissal = { rationale, evidence, alternativePlan, ...stempel }
  }
  if (to === 'dismissal_confirmed' && e.dismissal?.by === a.actorId) return gagal('second-clinician-required')
  if (to === 'open') {
    const alasan = teks(m.reason)
    if (!alasan) return gagal('evidence-required', ['reason'])
    isi.entries = [...e.entries, { kind: 'note', text: `Reopened: ${alasan}`.slice(0, MAX_TEXT + 10), ...stempel }]
  }
  const baru: SafetyEvent = { ...e, ...isi, status: r.status, trail: [...e.trail, r.entry] }
  k.events.put(baru)
  return { ok: true, value: baru }
}

/** Selesai = ada tindakan tercatat SEJAK terakhir dibuka, pasien diberi tahu (atau tidak terjangkau), dan hasilnya disebut. */
function selesaikan(k: SafetyContext, a: Actor, e: SafetyEvent, m: AdvanceInput): SafetyResult<Pick<SafetyEvent, 'referralId'> & { resolution: { outcome: (typeof RESOLUTIONS)[number]; note: string } }> {
  if (needsOtherClinician(e) && e.raisedBy === a.actorId) return gagal('second-clinician-required')
  const b = objek(m.resolution), outcome = RESOLUTIONS.find((o) => o === b.outcome), note = teks(b.note)
  const kurang = [...(outcome ? [] : ['resolution.outcome']), ...(note ? [] : ['resolution.note'])]
  const dibukaLagi = [...e.trail].reverse().find((t) => t.to === 'open')?.at ?? ''
  if (!e.entries.some((x) => (x.kind === 'action' || x.kind === 'consultation') && x.at >= dibukaLagi)) kurang.push('action')
  if (outcome !== 'patient-died' && !e.entries.some((x) => (x.kind === 'patient-informed' || x.kind === 'patient-unreachable') && x.at >= dibukaLagi)) kurang.push('patient-informed')
  const referralId = m.referralId === undefined ? e.referralId : teks(m.referralId, MAX_ID) ?? null
  const rujukan = referralId ? rujukanPasien(k, e.patientId, referralId) : undefined
  if (referralId && !rujukan) return gagal('invalid-input', ['referralId'])
  // Hasil yang mengaku pasien sudah berpindah atau menolak harus didukung rujukan yang memang sampai di sana.
  if ((outcome === 'referred-and-handed-over' || outcome === 'transferred-emergency') && !(rujukan && ['completed', 'result_returned', 'closed'].includes(rujukan.status))) kurang.push('referral.handover')
  if (outcome === 'patient-refused-with-plan' && !(rujukan && rujukan.status === 'closed_without_transfer' && rujukan.refusals?.length)) kurang.push('referral.refusal')
  if (kurang.length || !outcome || !note) return gagal('evidence-required', kurang)
  return { ok: true, value: { referralId, resolution: { outcome, note } } }
}

export function addEntry(k: SafetyContext, a: Actor, id: string, m: { kind?: unknown; text?: unknown }): SafetyResult<SafetyEvent> {
  const g = ambil(k, a, id)
  if (!g.ok) return g
  if (!PELAPOR.includes(a.role)) return gagal('role-not-permitted')
  const kind = ENTRY_KINDS.find((x) => x === m.kind), text = teks(m.text)
  if (!kind) return gagal('invalid-input', ['kind'])
  if (!text) return gagal('evidence-required', ['text'])
  // Tindakan dan konsultasi adalah pernyataan klinisi; perawat/lab mencatat pengamatan dan kontak pasien.
  if ((kind === 'action' || kind === 'consultation') && !(a.role === 'clinician' && a.authorizedClinician === true)) return gagal('role-not-permitted')
  if (isFinished(g.value.status) && kind !== 'note') return gagal('not-allowed-step')
  const baru: SafetyEvent = { ...g.value, entries: [...g.value.entries, { kind, text, at: k.now().toISOString(), by: a.actorId }] }
  k.events.put(baru)
  return { ok: true, value: baru }
}

/** Ganti penanggung jawab dan/atau batas waktu. Riwayat pergantian tersimpan di entries. */
export function assignEvent(k: SafetyContext, a: Actor, id: string, m: { ownerId?: unknown; due?: unknown; reason?: unknown }): SafetyResult<SafetyEvent> {
  const g = ambil(k, a, id)
  if (!g.ok) return g
  if (a.role !== 'clinician' && a.role !== 'admin') return gagal('role-not-permitted')
  const e = g.value
  if (isFinished(e.status)) return gagal('not-allowed-step')
  const ownerId = m.ownerId === undefined ? undefined : teks(m.ownerId, MAX_ID), reason = teks(m.reason)
  if (m.ownerId === undefined && m.due === undefined) return gagal('invalid-input', ['ownerId'])
  if (m.ownerId !== undefined && (!ownerId || !k.careTeamClinicians(e.patientId).includes(ownerId))) return gagal('owner-not-in-care-team')
  if (!reason) return gagal('evidence-required', ['reason'])
  // Batas waktu klinis ditetapkan klinisi, bukan admin.
  if (m.due !== undefined && a.role !== 'clinician') return gagal('role-not-permitted')
  const now = k.now(), at = now.toISOString()
  const due = batasWaktu(m.due, a.actorId, now)
  if (!due.ok) return due
  const baru: SafetyEvent = {
    ...e, ...(ownerId ? { owner: { id: ownerId, assignedBy: a.actorId, at } } : {}), ...(m.due !== undefined ? { due: due.value } : {}),
    entries: [...e.entries, { kind: 'owner-changed', text: `${e.owner?.id ?? 'unassigned'} -> ${ownerId ?? e.owner?.id ?? 'unassigned'}; due ${e.due?.at ?? 'not set'} -> ${m.due !== undefined ? due.value?.at ?? 'not set' : e.due?.at ?? 'not set'}: ${reason}`, at, by: a.actorId }],
  }
  k.events.put(baru)
  return { ok: true, value: baru }
}

export function readEvent(k: SafetyContext, a: Actor, id: string): SafetyResult<SafetyEvent> {
  const e = k.events.get(id)
  return e && bolehBaca(a, e) ? { ok: true, value: e } : gagal('not-found')
}

/** Terlambat dulu, lalu tingkat tertinggi, lalu yang paling lama. */
export function listEvents(k: SafetyContext, a: Actor, f: { patientId?: string; openOnly?: boolean } = {}): SafetyView[] {
  return k.events.all().filter((e) => bolehBaca(a, e) && (!f.patientId || e.patientId === f.patientId) && (!f.openOnly || !isFinished(e.status)))
    .map((e) => view(k, e))
    .sort((x, y) => Number(y.overdue) - Number(x.overdue) || y.level - x.level || x.identifiedAt.localeCompare(y.identifiedAt) || x.id.localeCompare(y.id))
}

export function patientObligations(k: SafetyContext, patientId: string): Obligation[] {
  return openObligations(patientId, TENANT_PRAKTIK, { events: k.events.all(), referrals: k.referrals.all(), results: k.results.all() }, k.now())
}
export function listObligations(k: SafetyContext, a: Actor, patientId: unknown): SafetyResult<Obligation[]> {
  const pid = teks(patientId, MAX_ID)
  if (!pid) return gagal('invalid-input', ['patientId'])
  return bolehBaca(a, { tenantId: TENANT_PRAKTIK, patientId: pid }) ? { ok: true, value: patientObligations(k, pid) } : gagal('forbidden')
}

/** Keputusan menutup kunjungan. Pemanggil sudah memastikan akses pasien, peran klinisi dan rekam bertanda tangan. */
export function decideEncounterClose(k: SafetyContext, patientId: string, actorId: string, req: CloseRequest): CloseDecision {
  const tim = k.careTeamClinicians(patientId)
  return decideClose(patientObligations(k, patientId), req, actorId, (id) => id === actorId || tim.includes(id), k.now())
}

/** Pengesampingan dicatat sebagai kejadian baru yang hanya bisa diselesaikan klinisi lain. */
export function recordCloseOverride(k: SafetyContext, a: Actor, patientId: string, d: Extract<CloseDecision, { ok: true }>): SafetyResult<SafetyEvent> | null {
  const o = d.record?.override
  if (!o) return null
  return raiseEvent(k, a, {
    patientId, findings: `Encounter closed with ${o.ids.length} unresolved safety item(s): ${o.ids.join(', ')}`.slice(0, MAX_TEXT), rationale: `${o.rationale.slice(0, 480)} | Evidence: ${o.evidence.slice(0, 480)}`,
    requiredResponse: `Second clinician reviews this decision. Plan given: ${o.alternativePlan}`.slice(0, MAX_TEXT),
    // Pertanyaan disposisi sengaja tidak dijawab: tidak ada yang menilainya di sini, jadi tercatat 'unknown'.
  }, 'close-override')
}

/** Jadwal darurat yang jalan walau wewenang atau sumber dayanya belum terverifikasi. */
export function recordAuthorityOverride(k: SafetyContext, a: Actor, patientId: string, m: { procedure: string; reasons: readonly string[]; rationale: string }): SafetyResult<SafetyEvent> {
  return raiseEvent(k, a, {
    patientId, level: HIGH_RISK_LEVEL, rationale: m.rationale,
    findings: `Emergency procedure scheduled with unverified items: ${m.procedure.slice(0, 200)} (${m.reasons.join(', ')})`.slice(0, MAX_TEXT),
    requiredResponse: 'Another clinician reviews who performed the procedure, on what basis, and what still needs to be verified.',
  }, 'authority-override')
}

export const needsTeamAlert = (e: Pick<SafetyEvent, 'level'>): boolean => e.level >= HIGH_RISK_LEVEL

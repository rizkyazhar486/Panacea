// Use-case pemantauan: rencana dari klinisi, penilaian tiap pengamatan, dan penyapuan berkala untuk jadwal yang terlewat
// dan batas waktu yang lewat. Sistem hanya MEMBUKA kejadian dan memanggil orang; menilai, menyelesaikan dan
// mengesampingkan tetap tindakan klinisi lewat clinicalSafetyService.
import type { Actor } from '../../labResults/domain/lifecycle.js'
import { TENANT_PRAKTIK } from '../../labResults/service/labResultsService.js'
import type { RepoRekam } from '../../labResults/service/labResultsService.js'
import { evaluateDisposition } from '../domain/disposition.js'
import type { SafetyLevel, Tri } from '../domain/disposition.js'
import { HIGH_RISK_LEVEL, isFinished, isOverdue, safetyLifecycle } from '../domain/safetyEvent.js'
import type { SafetyEvent } from '../domain/safetyEvent.js'
import { MEASUREMENTS, NUMERIC, NUMERIC_KEYS, assess, missedIntervals, missingFrom, nextDue, readObservation } from '../domain/surveillance.js'
import type { Assessment, Eligibility, MonitoringPlan, Observation } from '../domain/surveillance.js'
import { MAX_ID, MAX_TEXT } from './clinicalSafetyService.js'
import type { SafetyContext, SafetyRejection, SafetyResult } from './clinicalSafetyService.js'

export interface SurveillanceContext extends SafetyContext {
  plans: RepoRekam<MonitoringPlan>
  /** Tanda vital tersimpan pasien ini, sesuai urutan masuk. */
  readings: (patientId: string) => readonly unknown[]
}
const gagal = (reason: SafetyRejection, missing?: string[]): { ok: false; reason: SafetyRejection; missing?: string[] } => ({ ok: false, reason, ...(missing?.length ? { missing } : {}) })
const teks = (v: unknown, max = MAX_TEXT): string | undefined => { const t = typeof v === 'string' ? v.trim() : ''; return t && t.length <= max ? t : undefined }
const objek = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const tri = (v: unknown): Tri => (v === 'yes' || v === 'no' ? v : 'unknown')
const bulat = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const WAKTU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
/** Batas kewajaran masukan: 5 menit sampai 7 hari, dan rencana paling lama 90 hari sebelum ditulis ulang. */
const MIN_EVERY = 5, MAX_EVERY = 7 * 24 * 60, MAX_DAYS = 90

const klinisiTim = (a: Actor, patientId: string): SafetyRejection | null =>
  a.tenantId !== TENANT_PRAKTIK ? 'tenant-mismatch' : a.role !== 'clinician' ? 'role-not-permitted' : a.authorizedClinician !== true ? 'clinician-not-authorized' : (a.patientIds ?? []).includes(patientId) ? null : 'forbidden'
const aktif = (k: SurveillanceContext, patientId: string) => k.plans.all().find((p) => p.patientId === patientId && p.tenantId === TENANT_PRAKTIK && !p.ended)

export function startPlan(k: SurveillanceContext, a: Actor, m: Record<string, unknown>): SafetyResult<MonitoringPlan> {
  const patientId = teks(m.patientId, MAX_ID)
  if (!patientId) return gagal('invalid-input', ['patientId'])
  const larang = klinisiTim(a, patientId); if (larang) return gagal(larang)
  if (aktif(k, patientId)) return gagal('not-allowed-step', ['active-plan'])
  const reason = teks(m.reason), basis = teks(m.basis)
  if (!reason || !basis) return gagal('evidence-required', [...(reason ? [] : ['reason']), ...(basis ? [] : ['basis'])])
  const now = k.now(), salah: string[] = []
  const measurements = Array.isArray(m.measurements) ? MEASUREMENTS.filter((x) => (m.measurements as unknown[]).includes(x)) : []
  if (!measurements.length || (m.measurements as unknown[]).length !== measurements.length) salah.push('measurements')
  if (!bulat(m.everyMinutes, MIN_EVERY, MAX_EVERY)) salah.push('everyMinutes')
  const until = typeof m.until === 'string' && WAKTU.test(m.until) ? Date.parse(m.until) : NaN
  if (!(until > now.getTime() && until <= now.getTime() + MAX_DAYS * 86_400_000)) salah.push('until')
  const respond = m.respondWithinMinutes ?? null, rise = m.reviewIfScoreRisesBy ?? null
  if (respond !== null && !bulat(respond, 1, MAX_EVERY)) salah.push('respondWithinMinutes')
  if (rise !== null && !bulat(rise, 1, 20)) salah.push('reviewIfScoreRisesBy')
  if (m.acceptPatientReadings !== undefined && typeof m.acceptPatientReadings !== 'boolean') salah.push('acceptPatientReadings')
  const limits: MonitoringPlan['limits'] = {}
  for (const [key, x] of Object.entries(objek(m.limits))) {
    const p = NUMERIC_KEYS.find((n) => n === key), { min, max } = objek(x)
    const wajar = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && p !== undefined && v >= NUMERIC[p][0] && v <= NUMERIC[p][1])
    if (!p || !wajar(min) || !wajar(max) || (min === undefined && max === undefined) || (min !== undefined && max !== undefined && (min as number) >= (max as number))) { salah.push(`limits.${key.slice(0, 20)}`); continue }
    limits[p] = { ...(min === undefined ? {} : { min: min as number }), ...(max === undefined ? {} : { max: max as number }) }
  }
  if (salah.length) return gagal('invalid-input', salah)
  const responsibleId = m.responsibleId === undefined ? a.actorId : teks(m.responsibleId, MAX_ID)
  if (!responsibleId || !(responsibleId === a.actorId || k.careTeamClinicians(patientId).includes(responsibleId))) return gagal('owner-not-in-care-team')
  const e = objek(m.eligibility)
  const eligibility: Eligibility = { aged16OrOver: tri(e.aged16OrOver), pregnant: tri(e.pregnant), hypercapnicOxygenTarget: tri(e.hypercapnicOxygenTarget) }
  const plan: MonitoringPlan = {
    id: k.newId('monitor'), tenantId: a.tenantId, patientId, reason, basis, measurements, everyMinutes: m.everyMinutes as number, limits, eligibility,
    respondWithinMinutes: respond as number | null, reviewIfScoreRisesBy: rise as number | null, acceptPatientReadings: m.acceptPatientReadings === true, responsibleId,
    startedAt: now.toISOString(), startedBy: a.actorId, until: new Date(until).toISOString(), lastCompleteAt: null, lastScore: null, missed: null, ended: null,
  }
  k.plans.put(plan)
  return { ok: true, value: plan }
}

export function endPlan(k: SurveillanceContext, a: Actor, id: string, m: { reason?: unknown }): SafetyResult<MonitoringPlan> {
  const p = k.plans.get(id)
  if (!p || !bolehBaca(a, p)) return gagal('not-found')
  const larang = klinisiTim(a, p.patientId); if (larang) return gagal(larang)
  if (p.ended) return gagal('not-allowed-step')
  const reason = teks(m.reason)
  if (!reason) return gagal('evidence-required', ['reason'])
  const baru: MonitoringPlan = { ...p, ended: { at: k.now().toISOString(), by: a.actorId, reason } }
  k.plans.put(baru)
  return { ok: true, value: baru }
}

const bolehBaca = (a: Actor, p: { tenantId: string; patientId: string }) =>
  a.tenantId === p.tenantId && (a.role === 'admin' || ((a.role === 'clinician' || a.role === 'nurse') && (a.patientIds ?? []).includes(p.patientId)))
/** Pengukuran terakhir sejak rencana dimulai. `missing` = yang diminta rencana tetapi tidak diukur saat itu. */
export interface RecentReading { takenAt: string; values: Observation['values']; onOxygen: boolean | null; consciousness: Observation['consciousness']; concern: string | null; missing: string[]; byStaff: boolean }
const MAX_RECENT = 5
function recentReadings(k: SurveillanceContext, p: MonitoringPlan): RecentReading[] {
  const out: RecentReading[] = []
  for (const v of k.readings(p.patientId)) {
    const o = readObservation(v, k.now()), b = objek(v)
    if (!o.takenAt || o.takenAt < p.startedAt) continue
    out.push({ takenAt: o.takenAt, values: o.values, onOxygen: o.onOxygen, consciousness: o.consciousness, concern: o.concern, missing: missingFrom(p, o), byStaff: objek(b.dicatatOleh).klinisi === true || typeof objek(b.dicatatPerawat).id === 'string' })
  }
  return out.sort((x, y) => y.takenAt.localeCompare(x.takenAt)).slice(0, MAX_RECENT)
}
export type PlanView = MonitoringPlan & { nextDueAt: string | null; missedIntervals: number; recent: RecentReading[] }
export const planView = (k: SurveillanceContext, p: MonitoringPlan): PlanView => ({ ...p, nextDueAt: p.ended ? null : new Date(nextDue(p)).toISOString(), missedIntervals: missedIntervals(p, k.now()), recent: p.ended ? [] : recentReadings(k, p) })
export function listPlans(k: SurveillanceContext, a: Actor, patientId?: string): PlanView[] {
  return k.plans.all().filter((p) => bolehBaca(a, p) && (!patientId || p.patientId === patientId)).map((p) => planView(k, p))
    .sort((x, y) => Number(!!x.ended) - Number(!!y.ended) || y.missedIntervals - x.missedIntervals || x.startedAt.localeCompare(y.startedAt) || x.id.localeCompare(y.id))
}

/** Yang harus dipanggil. `recipients` kosong = tidak ada klinisi yang bisa dihubungi, dan pemanggil wajib mencatatnya. */
export interface Alert { eventId: string | null; patientId: string; kind: 'deterioration' | 'missed' | 'overdue' | 'plan-ended'; recipients: string[] }
const penerima = (k: SafetyContext, patientId: string, cadangan: string | null): string[] => { const tim = k.careTeamClinicians(patientId); return tim.length ? tim : cadangan ? [cadangan] : [] }

type Kelompok = 'deterioration' | 'missed'
/** Satu kejadian terbuka per kelompok. Tim dipanggil lagi hanya bila tingkatnya naik atau jenis tandanya baru; selebihnya menambah catatan. */
function bukaAtauTambah(k: SurveillanceContext, p: MonitoringPlan, group: Kelompok, codes: string[], level: SafetyLevel, findings: string, rationale: string, requiredResponse: string): { event: SafetyEvent; panggil: boolean } {
  const now = k.now(), at = now.toISOString()
  const lama = k.events.all().find((e) => e.surveillance?.planId === p.id && e.surveillance.group === group && !isFinished(e.status) && e.status !== 'dismissed')
  if (lama) {
    const naik = level > lama.level, tandaBaru = codes.filter((c) => !lama.surveillance!.codes.includes(c))
    const event: SafetyEvent = { ...lama, surveillance: { ...lama.surveillance!, codes: [...lama.surveillance!.codes, ...tandaBaru] }, level: naik ? level : lama.level, entries: [...lama.entries, { kind: 'note', text: `${naik ? `Level raised from ${lama.level} to ${level}. ` : ''}${findings}`.slice(0, MAX_TEXT), at, by: 'surveillance' }] }
    k.events.put(event)
    return { event, panggil: naik || tandaBaru.length > 0 }
  }
  const event: SafetyEvent = {
    id: k.newId('safety'), tenantId: p.tenantId, patientId: p.patientId, status: safetyLifecycle.initial, source: 'surveillance', surveillance: { planId: p.id, group, codes },
    // Tidak ada orang yang menjawab pertanyaan disposisi di sini, jadi semuanya tercatat 'unknown'.
    level, disposition: evaluateDisposition(undefined), findings: findings.slice(0, MAX_TEXT), rationale: rationale.slice(0, MAX_TEXT), requiredResponse, protocol: p.basis,
    identifiedAt: at, raisedBy: 'surveillance', owner: { id: p.responsibleId, assignedBy: p.startedBy, at },
    due: p.respondWithinMinutes === null ? null : { at: new Date(now.getTime() + p.respondWithinMinutes * 60_000).toISOString(), basis: p.basis, by: p.startedBy },
    referralId: null, entries: [], resolution: null, dismissal: null, trail: [],
  }
  k.events.put(event)
  return { event, panggil: true }
}

/** Yang dianggap ada oleh layar tanda vital biasa. Bila satu saja kosong, pengukuran hanya tampil di pemantauan. */
const INTI = ['respRate', 'spo2', 'systolic', 'heartRate', 'tempC'] as const
/** Pengamatan dari perawat atau dokter yang ditugaskan. Hanya bidang yang dikenal yang tersimpan; identitas pencatat dari sesi. */
export function staffObservation(k: SurveillanceContext, a: Actor, id: string, m: Record<string, unknown>): SafetyResult<{ patientId: string; vital: Record<string, unknown> & { id: string } }> {
  const p = k.plans.get(id)
  if (!p || a.role === 'admin' || !bolehBaca(a, p)) return gagal('not-found')
  if (p.ended) return gagal('not-allowed-step')
  const obsId = teks(m.id, MAX_ID)
  if (!obsId) return gagal('invalid-input', ['id'])
  const o = readObservation(m, k.now())
  // Salah ketik ditolak di sini karena pencatatnya masih di depan layar; tidak ada yang disimpan sebagai angka palsu.
  // Diastolik tidak dinilai, tetapi disimpan bila diukur.
  const dia = m.diastolic === undefined || m.diastolic === null ? null : m.diastolic
  const diaSah = dia === null || (typeof dia === 'number' && dia >= 10 && dia <= 200 && o.values.systolic !== undefined && dia < o.values.systolic)
  const salah = [...o.invalid, ...(diaSah ? [] : ['diastolic']), ...(o.takenAt ? [] : ['takenAt'])]
  if (salah.length) return gagal('invalid-input', salah)
  if (!Object.keys(o.values).length && o.onOxygen === null && !o.consciousness && !o.concern) return gagal('evidence-required', ['measurement'])
  return { ok: true, value: { patientId: p.patientId, vital: {
    id: obsId, takenAt: o.takenAt, ...o.values, ...(dia === null ? {} : { diastolic: dia }), ...(dia !== null && INTI.every((x) => o.values[x] !== undefined) ? {} : { sebagian: true }), ...(o.onOxygen === null ? {} : { onOxygen: o.onOxygen }), ...(o.consciousness ? { consciousness: o.consciousness } : {}), ...(o.concern ? { concern: o.concern } : {}),
    ...(a.role === 'nurse' ? { dicatatPerawat: { id: a.actorId } } : { dicatatOleh: { id: a.actorId, klinisi: true } }),
  } } }
}

export interface ObserveResult { planId: string; assessment: Assessment; countsAsMonitoring: boolean; event: SafetyEvent | null; alert: Alert | null }
/** Dipanggil sekali untuk tiap tanda vital yang baru tersimpan. null = pasien ini tidak sedang dipantau. */
export function observe(k: SurveillanceContext, patientId: string, vital: unknown, recorder: { id: string; clinical: boolean }): ObserveResult | null {
  const p = aktif(k, patientId)
  if (!p) return null
  const now = k.now(), o = readObservation(vital, now)
  // Skor pembanding harus lebih lama dari pengamatan ini; kiriman yang datang terlambat tidak dibandingkan ke belakang.
  const pembanding = p.lastScore && o.takenAt && p.lastScore.at < o.takenAt ? p.lastScore.score : null
  const assessment = assess(p, o, pembanding)
  const countsAsMonitoring = o.takenAt !== null && !assessment.missing.length && (recorder.clinical || p.acceptPatientReadings)
  const plan: MonitoringPlan = {
    ...p,
    ...(countsAsMonitoring && o.takenAt && (!p.lastCompleteAt || o.takenAt > p.lastCompleteAt) ? { lastCompleteAt: o.takenAt } : {}),
    ...(assessment.score !== null && o.takenAt && (!p.lastScore || o.takenAt > p.lastScore.at) ? { lastScore: { score: assessment.score, at: o.takenAt } } : {}),
  }
  k.plans.put(plan)
  if (!assessment.signals.length) return { planId: p.id, assessment, countsAsMonitoring, event: null, alert: null }
  const asal = recorder.clinical ? 'recorded by staff' : 'reported by the patient'
  const kurang = assessment.missing.length ? ` Not measured: ${assessment.missing.join(', ')}.` : ''
  const h = bukaAtauTambah(k, plan, 'deterioration', assessment.signals.map((s) => s.code), assessment.level,
    `${assessment.signals.map((s) => s.detail).join('. ')}. Reading ${o.takenAt ?? 'with no valid time'}, ${asal}.${kurang}`,
    `Crossed a limit of the monitoring plan (${assessment.policyVersion}): ${assessment.signals.map((s) => s.code).join(', ')}`,
    assessment.level === 4 ? 'Emergency assessment of the patient now' : 'Urgent review of the patient by a clinician')
  return { planId: p.id, assessment, countsAsMonitoring, event: h.event, alert: h.panggil ? { eventId: h.event.id, patientId, kind: 'deterioration', recipients: penerima(k, patientId, p.responsibleId) } : null }
}

/** Dipanggil berkala dan sekali saat server hidup, sehingga celah selama server mati ikut terlihat. Aman diulang. */
export function sweep(k: SurveillanceContext): Alert[] {
  const now = k.now(), alerts: Alert[] = []
  for (const p of k.plans.all().filter((x) => !x.ended)) {
    const n = missedIntervals(p, now), dueAt = new Date(nextDue(p)).toISOString()
    let plan = p
    if (n && !(p.missed?.dueAt === dueAt && p.missed.intervals >= n)) {
      const celahBaru = p.missed?.dueAt !== dueAt
      const memburuk = k.events.all().some((e) => e.surveillance?.planId === p.id && e.surveillance.group === 'deterioration' && !isFinished(e.status) && e.level >= HIGH_RISK_LEVEL)
      let e = k.events.all().find((x) => x.surveillance?.planId === p.id && x.surveillance.group === 'missed' && !isFinished(x.status) && x.status !== 'dismissed')
      const naik = !e || (memburuk && e.level < HIGH_RISK_LEVEL)
      if (celahBaru || naik) {
        e = bukaAtauTambah(k, p, 'missed', ['missed-observation'], memburuk ? HIGH_RISK_LEVEL : 2,
          `No complete observation since ${p.lastCompleteAt ?? `monitoring started at ${p.startedAt}`}; one was due ${dueAt}.${memburuk ? ' An alert for deterioration is still open.' : ''}`,
          `Planned every ${p.everyMinutes} minutes. The patient's condition since then is not known.`, 'See the patient, record the observation, and decide whether monitoring here is still enough').event
      }
      // Ulangi panggilan tiap jadwal yang lewat hanya selama belum ada orang yang mengambilnya.
      if (celahBaru || naik || e?.status === 'open') alerts.push({ eventId: e?.id ?? null, patientId: p.patientId, kind: 'missed', recipients: penerima(k, p.patientId, p.responsibleId) })
      plan = { ...plan, missed: { dueAt, intervals: n } }
    }
    if (now.getTime() >= Date.parse(p.until)) {
      plan = { ...plan, ended: { at: now.toISOString(), by: null, reason: 'Planned end reached' } }
      alerts.push({ eventId: null, patientId: p.patientId, kind: 'plan-ended', recipients: penerima(k, p.patientId, p.responsibleId) })
    }
    if (plan !== p) k.plans.put(plan)
  }
  for (const e of k.events.all()) {
    if (e.tenantId !== TENANT_PRAKTIK || !isOverdue(e, now) || e.overdueAlertedFor === e.due?.at) continue
    k.events.put({ ...e, overdueAlertedFor: e.due!.at })
    alerts.push({ eventId: e.id, patientId: e.patientId, kind: 'overdue', recipients: penerima(k, e.patientId, e.owner?.id ?? null) })
  }
  return alerts
}

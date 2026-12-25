// Pemantauan perburukan (murni, deterministik, berversi). TANPA AI. Yang ditetapkan klinisi: apa yang diukur, tiap berapa
// lama, batas pribadi pasien, dan siapa yang bertanggung jawab. Yang dari luar: tabel poin NEWS2 (Royal College of
// Physicians 2017, skala SpO2 1), hanya untuk orang berusia 16 tahun ke atas yang tidak hamil.
// Data yang tidak diukur tetap disebut tidak diukur: tidak pernah nol, tidak pernah normal, tidak pernah aman.
// clinically_reviewed = false: pemetaan skor ke tingkat menunggu tinjauan klinisi independen.
import type { SafetyLevel, Tri } from './disposition.js'

export const SURVEILLANCE_POLICY_VERSION = 'surveillance-1'

/** Batas kewajaran masukan (salah ketik), bukan ambang klinis; sama dengan kalkulator NEWS2 di layar. */
export const NUMERIC = { respRate: [1, 80], spo2: [30, 100], systolic: [20, 300], heartRate: [10, 300], tempC: [20, 45] } as const
export type NumericMeasurement = keyof typeof NUMERIC
export const NUMERIC_KEYS = Object.keys(NUMERIC) as NumericMeasurement[]
export const MEASUREMENTS = [...NUMERIC_KEYS, 'onOxygen', 'consciousness'] as const
export type Measurement = (typeof MEASUREMENTS)[number]
export const CONSCIOUSNESS = ['alert', 'confused', 'voice', 'pain', 'unresponsive'] as const
export type Consciousness = (typeof CONSCIOUSNESS)[number]

export interface Observation {
  /** null = waktu tidak sah atau di masa depan: nilainya tetap dinilai, tetapi tidak dihitung sebagai pemantauan. */
  takenAt: string | null
  values: Partial<Record<NumericMeasurement, number>>
  onOxygen: boolean | null
  consciousness: Consciousness | null
  concern: string | null
  /** Terisi tetapi mustahil (termasuk 0 dari kotak kosong). Diperlakukan sebagai tidak terukur. */
  invalid: Measurement[]
}

const objek = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
/** Selisih jam perangkat yang wajar; lebih dari ini waktunya tidak dipercaya. */
const CLOCK_SKEW_MS = 5 * 60_000

export function readObservation(vital: unknown, now: Date): Observation {
  const b = objek(vital), values: Observation['values'] = {}, invalid: Measurement[] = []
  for (const k of NUMERIC_KEYS) {
    const v = b[k]
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'number' && Number.isFinite(v) && v >= NUMERIC[k][0] && v <= NUMERIC[k][1]) values[k] = v
    else invalid.push(k)
  }
  if (b.onOxygen !== undefined && b.onOxygen !== null && typeof b.onOxygen !== 'boolean') invalid.push('onOxygen')
  const consciousness = CONSCIOUSNESS.find((c) => c === b.consciousness) ?? null
  if (b.consciousness !== undefined && b.consciousness !== null && !consciousness) invalid.push('consciousness')
  const t = typeof b.takenAt === 'string' && ISO.test(b.takenAt) ? Date.parse(b.takenAt) : NaN
  return {
    takenAt: Number.isFinite(t) && t <= now.getTime() + CLOCK_SKEW_MS ? new Date(Math.min(t, now.getTime())).toISOString() : null,
    values, onOxygen: typeof b.onOxygen === 'boolean' ? b.onOxygen : null, consciousness,
    concern: typeof b.concern === 'string' && b.concern.trim() ? b.concern.trim().slice(0, 500) : null, invalid,
  }
}
/** Yang diminta rencana tetapi tidak terukur pada pengamatan ini. */
export const missingFrom = (p: { measurements: readonly Measurement[] }, o: Observation): Measurement[] => p.measurements.filter((m) => !terukur(o, m))
const terukur = (o: Observation, m: Measurement): boolean => (m === 'onOxygen' ? o.onOxygen !== null : m === 'consciousness' ? o.consciousness !== null : o.values[m] !== undefined)

/** Siapa yang boleh dinilai dengan NEWS2. Tidak tahu = tidak dinilai, dan alasannya disebut. */
export interface Eligibility { aged16OrOver: Tri; pregnant: Tri; hypercapnicOxygenTarget: Tri }
export type NotEligibleReason = 'under-16' | 'pregnant' | 'needs-oxygen-scale-2' | 'age-unknown' | 'pregnancy-unknown' | 'oxygen-target-unknown'
export function notEligible(e: Eligibility): NotEligibleReason[] {
  const out: NotEligibleReason[] = []
  if (e.aged16OrOver !== 'yes') out.push(e.aged16OrOver === 'no' ? 'under-16' : 'age-unknown')
  if (e.pregnant !== 'no') out.push(e.pregnant === 'yes' ? 'pregnant' : 'pregnancy-unknown')
  if (e.hypercapnicOxygenTarget !== 'no') out.push(e.hypercapnicOxygenTarget === 'yes' ? 'needs-oxygen-scale-2' : 'oxygen-target-unknown')
  return out
}

// [batas atas pita, poin]; pita terakhir tanpa batas. Harus identik dengan src/domains/clinical-calculators/engine/news2.ts,
// dan clinicalSurveillance.uji.ts membandingkan keduanya untuk setiap nilai.
const TABLE: Record<NumericMeasurement, readonly (readonly [number, number])[]> = {
  respRate: [[8, 3], [11, 1], [20, 0], [24, 2], [Infinity, 3]],
  spo2: [[91, 3], [93, 2], [95, 1], [Infinity, 0]],
  systolic: [[90, 3], [100, 2], [110, 1], [219, 0], [Infinity, 3]],
  heartRate: [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [Infinity, 3]],
  tempC: [[35, 3], [36, 1], [38, 0], [39, 1], [Infinity, 2]],
}
export interface EarlyWarning {
  /** Jumlah poin dari yang terukur. Bila `missing` tidak kosong, ini batas BAWAH, bukan skor. */
  points: number
  single3: Measurement[]
  missing: Measurement[]
}
export function earlyWarning(o: Observation): EarlyWarning {
  const poin: Partial<Record<Measurement, number>> = {}
  for (const k of NUMERIC_KEYS) { const v = o.values[k]; if (v !== undefined) poin[k] = TABLE[k].find(([atas]) => v <= atas)![1] }
  if (o.onOxygen !== null) poin.onOxygen = o.onOxygen ? 2 : 0
  if (o.consciousness !== null) poin.consciousness = o.consciousness === 'alert' ? 0 : 3
  return { points: Object.values(poin).reduce((a, b) => a + b, 0), single3: MEASUREMENTS.filter((m) => poin[m] === 3), missing: MEASUREMENTS.filter((m) => poin[m] === undefined) }
}

export interface PersonalLimit { min?: number; max?: number }
export type SignalCode = 'early-warning-emergency' | 'early-warning-urgent' | 'early-warning-single-extreme' | 'early-warning-rising' | 'personal-limit' | 'concern'
export interface Signal { code: SignalCode; level: SafetyLevel; detail: string }
export interface Assessment {
  policyVersion: string
  /** Skor hanya ada bila pasien termasuk populasi NEWS2 DAN ketujuh pengukuran ada. */
  score: number | null
  atLeast: number | null
  notScored: (NotEligibleReason | Measurement)[]
  /** Pengukuran yang diminta rencana tetapi tidak ada pada pengamatan ini. */
  missing: Measurement[]
  invalid: Measurement[]
  signals: Signal[]
  level: SafetyLevel
}
export interface AssessmentRules {
  measurements: readonly Measurement[]
  eligibility: Eligibility
  limits: Partial<Record<NumericMeasurement, PersonalLimit>>
  reviewIfScoreRisesBy: number | null
}

export function assess(rules: AssessmentRules, o: Observation, previousScore: number | null): Assessment {
  const signals: Signal[] = [], alasan = notEligible(rules.eligibility)
  let score: number | null = null, atLeast: number | null = null, notScored: Assessment['notScored'] = alasan
  if (!alasan.length) {
    const w = earlyWarning(o), kira = w.missing.length ? `at least ${w.points}` : String(w.points)
    notScored = w.missing
    if (!w.missing.length) score = w.points
    if (w.missing.length < MEASUREMENTS.length) atLeast = w.points
    // Data yang kurang hanya bisa menaikkan jumlah ini, jadi batas bawah yang sudah melewati ambang tetap berlaku.
    if (w.points >= 7) signals.push({ code: 'early-warning-emergency', level: 4, detail: `NEWS2 ${kira} (7 or more)` })
    else if (w.points >= 5) signals.push({ code: 'early-warning-urgent', level: 2, detail: `NEWS2 ${kira} (5 or 6)` })
    if (w.points < 7 && w.single3.length) signals.push({ code: 'early-warning-single-extreme', level: 2, detail: `Scores 3 on its own: ${w.single3.join(', ')}` })
    if (score !== null && previousScore !== null && rules.reviewIfScoreRisesBy !== null && score - previousScore >= rules.reviewIfScoreRisesBy) {
      signals.push({ code: 'early-warning-rising', level: 2, detail: `NEWS2 rose from ${previousScore} to ${score}` })
    }
  }
  for (const k of NUMERIC_KEYS) {
    const l = rules.limits[k], v = o.values[k]
    if (l && v !== undefined && ((l.min !== undefined && v < l.min) || (l.max !== undefined && v > l.max))) signals.push({ code: 'personal-limit', level: 2, detail: `${k} ${v}, limit set for this patient ${l.min ?? ''}-${l.max ?? ''}` })
  }
  if (o.concern) signals.push({ code: 'concern', level: 2, detail: `Concern reported: ${o.concern}` })
  return {
    policyVersion: SURVEILLANCE_POLICY_VERSION, score, atLeast, notScored, missing: missingFrom(rules, o), invalid: o.invalid, signals,
    level: signals.reduce<SafetyLevel>((m, s) => (s.level > m ? s.level : m), 0),
  }
}

export interface MonitoringPlan extends AssessmentRules {
  id: string; tenantId: string; patientId: string
  reason: string
  everyMinutes: number
  /** Siapa atau protokol apa yang menetapkan jarak dan batas ini. Sistem tidak punya nilai bawaan. */
  basis: string
  respondWithinMinutes: number | null
  acceptPatientReadings: boolean
  responsibleId: string
  startedAt: string; startedBy: string; until: string
  lastCompleteAt: string | null
  lastScore: { score: number; at: string } | null
  /** Jadwal terlewat yang sudah dilaporkan, agar satu celah tidak dilaporkan berulang tiap menit. */
  missed: { dueAt: string; intervals: number } | null
  ended: { at: string; by: string | null; reason: string } | null
}
export const nextDue = (p: Pick<MonitoringPlan, 'lastCompleteAt' | 'startedAt' | 'everyMinutes'>): number => Date.parse(p.lastCompleteAt ?? p.startedAt) + p.everyMinutes * 60_000
/** Berapa jadwal yang sudah lewat tanpa pengamatan lengkap; 0 = belum terlambat. */
export const missedIntervals = (p: MonitoringPlan, now: Date): number => (p.ended || now.getTime() <= nextDue(p) ? 0 : Math.floor((now.getTime() - nextDue(p)) / (p.everyMinutes * 60_000)) + 1)

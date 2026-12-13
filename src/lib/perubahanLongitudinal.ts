// Pengurutan "What changed" di atas status longitudinal kanonik — murni, teruji di Node.
import { numericMetricTrend, metricSnapshot, eventsForMetric, isConsentActive, type LongitudinalEvent, type LongitudinalPatientState, type SemanticState } from './panaceaLongitudinalState.ts'
import { JENIS_LAB } from './lab.ts'

export const JENDELA_HARI = 180
const LABEL: Record<string, string> = {
  systolic: 'Systolic BP', diastolic: 'Diastolic BP', heartRate: 'Heart rate', restingHr: 'Resting heart rate',
  weightKg: 'Weight', spo2: 'SpO₂', temperatureC: 'Temperature', respiratoryRate: 'Respiratory rate', vo2max: 'VO₂max',
  glucose: 'Glucose', hrvMs: 'HRV', sleepH: 'Sleep',
  // Longitudinal device-bridge metric ids (kebab-case)
  'resting-heart-rate': 'Resting heart rate',
  'heart-rate': 'Heart rate',
  'blood-pressure-systolic': 'Systolic BP',
  'blood-pressure-diastolic': 'Diastolic BP',
  'sleep-duration': 'Sleep',
  hrv: 'HRV',
  'active-energy': 'Active energy',
  'basal-energy': 'Basal energy',
  'dietary-energy': 'Dietary energy',
  'dietary-protein': 'Protein',
  'dietary-carbohydrate': 'Carbohydrate',
  'dietary-fat': 'Fat',
  'dietary-fiber': 'Fiber',
  'dietary-sugar': 'Sugar',
  'dietary-sodium': 'Sodium',
  'dietary-potassium': 'Potassium',
  'dietary-calcium': 'Calcium',
  'dietary-iron': 'Iron',
  'dietary-magnesium': 'Magnesium',
  'dietary-zinc': 'Zinc',
  'dietary-selenium': 'Selenium',
  'dietary-iodine': 'Iodine',
  'dietary-vitamin-a': 'Vitamin A',
  'dietary-vitamin-c': 'Vitamin C',
  'dietary-vitamin-d': 'Vitamin D',
  'dietary-vitamin-e': 'Vitamin E',
  'dietary-vitamin-k': 'Vitamin K',
  'dietary-vitamin-b6': 'Vitamin B6',
  'dietary-vitamin-b12': 'Vitamin B12',
  'dietary-folate': 'Folate',
  'dietary-biotin': 'Biotin',
  'dietary-thiamin': 'Thiamin',
  'dietary-riboflavin': 'Riboflavin',
  'dietary-niacin': 'Niacin',
  'dietary-caffeine': 'Caffeine',
  'alcohol-consumption': 'Alcohol',
  'dietary-water': 'Water',
  'waist-circumference': 'Waist',
  'blood-glucose': 'Blood glucose',
  'cycling-distance': 'Cycling distance',
  'cycling-power': 'Cycling power',
  'swim-distance': 'Swim distance',
  'stair-speed-ascent': 'Stair ascent speed',
  'uv-exposure-index': 'UV index',
  'nutrition.dietary-energy': 'Logged energy',
  'nutrition.dietary-protein': 'Logged protein',
  'nutrition.dietary-carbohydrate': 'Logged carbohydrate',
  'nutrition.dietary-fat': 'Logged fat',
  'logged-sleep-duration': 'Logged sleep',
  'wellness-sleep-duration': 'Logged sleep',
  'water-intake': 'Water',
  'exercise-duration': 'Exercise',
  'training-rpe': 'Training effort',
}
export const labelMetrik = (m: string, labels: Record<string, string> = {}) => {
  if (labels[m]) return labels[m]
  if (m.startsWith('review.lab.')) return `Doctor review · ${JENIS_LAB.find((j) => j.id === m.slice(11))?.nama ?? m.slice(11)}`
  if (m.startsWith('lab.')) return JENIS_LAB.find((j) => j.id === m.slice(4))?.nama ?? m.slice(4)
  if (LABEL[m]) return LABEL[m]
  const kunci = m.split('.').pop() ?? m
  if (LABEL[kunci]) return LABEL[kunci]
  if (kunci.includes('-')) {
    return kunci.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  }
  return kunci.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
}
export type SudutPandang = 'pasien' | 'dokter'
// Label asal dari sudut pandang pembaca: pasien membaca 'your lab report', dokter membaca 'patient-transcribed'.
export const asal = (method?: string, kind?: string, sudut: SudutPandang = 'pasien') => sudut === 'dokter'
  ? (method === 'clinician-review' ? 'clinician review' : method?.startsWith('daily-questionnaire:') ? 'patient daily check-in' : method === 'patient-transcribed-lab-report' ? 'patient-transcribed lab report' : kind === 'wearable' || kind === 'device' ? 'device' : kind === 'clinical-system' ? 'clinical record' : 'patient-recorded')
  : method === 'clinician-review' ? 'by your doctor' : method?.startsWith('daily-questionnaire:') ? 'daily check-in' : method === 'patient-transcribed-lab-report' ? 'from your lab report' : kind === 'wearable' || kind === 'device' ? 'from a device' : kind === 'clinical-system' ? 'clinical record' : 'self-recorded'
export const angka = (x: number) => Number(x.toFixed(Math.abs(x) < 10 ? 2 : 1)).toString()

const OBSERVED_STATES = new Set<SemanticState>(['measured', 'imported', 'clinician-entered', 'patient-reported', 'clinician-reviewed'])

type ComparisonReason = 'units' | 'source-kind' | 'method' | 'protocol-version' | 'observation-type' | 'timestamp'

export const comparisonReasonLabel: Record<ComparisonReason, string> = {
  units: 'Recorded units differ. No conversion was applied.',
  'source-kind': 'Recorded sources differ. The readings may not be directly comparable.',
  method: 'Recorded measurement methods differ.',
  'protocol-version': 'The recorded measurement protocol changed.',
  'observation-type': 'The readings represent different kinds of evidence.',
  timestamp: 'Both readings were recorded at the same time.',
}

function comparisonReason(earlier: LongitudinalEvent, later: LongitudinalEvent): ComparisonReason | null {
  if (earlier.unit !== later.unit) return 'units'
  if (earlier.provenance.sourceKind !== later.provenance.sourceKind) return 'source-kind'
  if (earlier.provenance.method !== later.provenance.method) return 'method'
  if (earlier.provenance.version !== later.provenance.version) return 'protocol-version'
  if (earlier.semanticState !== later.semanticState) return 'observation-type'
  return null
}

/** A display decision based on recorded metadata, not validation of device equivalence. */
export function evaluasiPerubahan(state: LongitudinalPatientState, kini: Date, batas = 5) {
  const rows: { m: string; t: NonNullable<ReturnType<typeof numericMetricTrend>>; s: NonNullable<ReturnType<typeof metricSnapshot>>; before: LongitudinalEvent<number>; latest: LongitudinalEvent<number>; ranking: number }[] = []
  const withheld: { m: string; reason: ComparisonReason; earlierAt: string; laterAt: string }[] = []
  const at = kini.getTime()
  if (!Number.isFinite(at)) return { rows, withheld }
  const sinceMs = at - JENDELA_HARI * 864e5
  const sejak = new Date(sinceMs).toISOString()
  for (const m of Object.keys(state.metricEventIds)) {
    const events = eventsForMetric(state, m).filter((e): e is LongitudinalEvent<number> => (
      typeof e.value === 'number' && Number.isFinite(e.value) &&
      Date.parse(e.recordedAt) >= sinceMs && Date.parse(e.recordedAt) <= at &&
      e.review.state !== 'rejected' && isConsentActive(e.consent, 'personal-visualization', at) &&
      (!e.semanticState || OBSERVED_STATES.has(e.semanticState))
    ))
    if (events.length < 2) continue
    const before = events[0], latest = events[events.length - 1]
    // Point to an actual conflicting record, which may not be the first one.
    const conflict = events.slice(0, -1).reverse().find((e) => comparisonReason(e, latest) !== null)
    const reason = conflict ? comparisonReason(conflict, latest)
      : Date.parse(before.recordedAt) >= Date.parse(latest.recordedAt) ? 'timestamp' : null
    if (reason) {
      withheld.push({ m, reason, earlierAt: (conflict ?? before).recordedAt, laterAt: latest.recordedAt })
      continue
    }
    const scope = { ...state, metricEventIds: { [m]: events.map((e) => e.id) } }
    const t = numericMetricTrend(scope, m, sejak), s = metricSnapshot(scope, m)
    if (t && t.relativeDelta !== null && s) rows.push({ m, t, s, before, latest, ranking: Math.abs(t.relativeDelta) })
  }
  rows.sort((a, b) => b.ranking - a.ranking)
  withheld.sort((a, b) => Date.parse(b.laterAt) - Date.parse(a.laterAt) || a.m.localeCompare(b.m))
  return { rows: rows.slice(0, batas), withheld: withheld.slice(0, batas) }
}

export function perubahanTeratas(state: LongitudinalPatientState, kini: Date, batas = 5) {
  return evaluasiPerubahan(state, kini, batas).rows
}

// ── Timeline pribadi: "kapan", dari status kanonik yang sama ────────────────
export interface HariTimeline {
  tanggal: string
  butir: { id: string; metric: string; label: string; value: number | string; unit?: string; asal: string; keadaan?: import('./panaceaLongitudinalState').SemanticState }[]
}

/** Event dikelompokkan per tanggal (UTC, sesuai recordedAt), terbaru di atas. */
export function timelineHarian(state: LongitudinalPatientState, batasHari = 30, labels: Record<string, string> = {}, sudut: SudutPandang = 'pasien'): HariTimeline[] {
  const perHari = new Map<string, HariTimeline['butir']>()
  for (const e of Object.values(state.eventsById)) {
    if (typeof e.value !== 'number' && typeof e.value !== 'string' && typeof e.value !== 'boolean') continue
    const t = e.recordedAt.slice(0, 10)
    const d = perHari.get(t) ?? []
    d.push({ id: e.id, metric: e.metric, label: labelMetrik(e.metric, labels), value: typeof e.value === 'boolean' ? (e.value ? 'Yes' : 'No') : e.value, unit: e.unit, asal: asal(e.provenance.method, e.provenance.sourceKind, sudut), ...(e.semanticState ? { keadaan: e.semanticState } : {}) })
    perHari.set(t, d)
  }
  return [...perHari.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, batasHari)
    .map(([tanggal, butir]) => ({ tanggal, butir: butir.sort((a, b) => a.label.localeCompare(b.label)) }))
}

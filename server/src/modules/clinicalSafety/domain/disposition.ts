// Kebijakan disposisi keselamatan (murni, deterministik, berversi). TANPA AI, tanpa ambang klinis:
// setiap masukan dijawab orang yang memeriksa pasien, mesin hanya menggabungkannya.
//
//   EskalasiWajib = E OR R OR NOT C OR NOT F OR U OR NOT M
//
// Jawaban yang tidak ada atau tidak dikenal = 'unknown', dan 'unknown' TIDAK PERNAH dihitung aman.
// clinically_reviewed = false: pemetaan jawaban ke tingkat menunggu tinjauan klinisi independen.
export const DISPOSITION_POLICY_VERSION = 'disposition-1'

export type Tri = 'yes' | 'no' | 'unknown'

/** Pertanyaan disposisi, satu huruf per suku rumus di atas. */
export const DISPOSITION_QUESTIONS = ['emergency', 'referralIndicated', 'withinCompetency', 'withinFacilityCapability', 'dangerousUncertainty', 'monitoringAvailable'] as const
export type DispositionQuestion = (typeof DISPOSITION_QUESTIONS)[number]
export type DispositionInput = Record<DispositionQuestion, Tri>

/** 0 rutin, 1 pemantauan ditingkatkan, 2 konsultasi wajib, 3 alur rujukan wajib, 4 eskalasi darurat. */
export type SafetyLevel = 0 | 1 | 2 | 3 | 4
export type DispositionReason =
  | 'emergency-present' | 'referral-indicated' | 'outside-competency' | 'outside-facility-capability'
  | 'dangerous-uncertainty' | 'monitoring-unavailable'
  | `${DispositionQuestion}-unknown`

export interface Disposition {
  policyVersion: string
  input: DispositionInput
  escalationRequired: boolean
  /** Tingkat TERENDAH yang boleh dicatat; klinisi boleh menaikkan, tidak menurunkan. */
  minimumLevel: SafetyLevel
  /** Terurut menurut prioritas: darurat, rujukan, kompetensi/fasilitas, ketidakpastian, pemantauan. */
  reasons: DispositionReason[]
}

const tri = (v: unknown): Tri => (v === 'yes' || v === 'no' ? v : 'unknown')

export function normalizeDispositionInput(x: unknown): DispositionInput {
  const b = (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>
  return Object.fromEntries(DISPOSITION_QUESTIONS.map((q) => [q, tri(Object.prototype.hasOwnProperty.call(b, q) ? b[q] : undefined)])) as DispositionInput
}

// Satu baris per pertanyaan, dalam urutan prioritas. `unsafe` = jawaban yang memicu eskalasi.
const RULES: readonly { q: DispositionQuestion; unsafe: 'yes' | 'no'; reason: DispositionReason; level: SafetyLevel }[] = [
  { q: 'emergency', unsafe: 'yes', reason: 'emergency-present', level: 4 },
  { q: 'referralIndicated', unsafe: 'yes', reason: 'referral-indicated', level: 3 },
  { q: 'withinCompetency', unsafe: 'no', reason: 'outside-competency', level: 3 },
  { q: 'withinFacilityCapability', unsafe: 'no', reason: 'outside-facility-capability', level: 3 },
  { q: 'dangerousUncertainty', unsafe: 'yes', reason: 'dangerous-uncertainty', level: 2 },
  { q: 'monitoringAvailable', unsafe: 'no', reason: 'monitoring-unavailable', level: 2 },
]
/** Tidak tahu bukan aman dan bukan pula vonis darurat: orang lain yang berwenang harus ikut menilai. */
const UNKNOWN_LEVEL: SafetyLevel = 2

export function evaluateDisposition(raw: unknown): Disposition {
  const input = normalizeDispositionInput(raw)
  const reasons: DispositionReason[] = []
  let minimumLevel: SafetyLevel = 0
  for (const r of RULES) {
    const answer = input[r.q]
    if (answer !== r.unsafe && answer !== 'unknown') continue
    reasons.push(answer === 'unknown' ? `${r.q}-unknown` : r.reason)
    const level = answer === 'unknown' ? UNKNOWN_LEVEL : r.level
    if (level > minimumLevel) minimumLevel = level
  }
  return { policyVersion: DISPOSITION_POLICY_VERSION, input, escalationRequired: reasons.length > 0, minimumLevel, reasons }
}

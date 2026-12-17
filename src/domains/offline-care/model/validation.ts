// Validasi entri SOAP offline. Batas vital di sini adalah batas KEMUNGKINAN FISIK untuk
// menangkap salah ketik (mis. suhu 370), BUKAN rentang normal klinis. Nilai ekstrem yang
// mungkin terjadi pada pasien kritis tetap diterima; nilai yang mustahil ditolak.
import type { SoapDraft, VitalSigns } from './types.ts'

export interface ValidationIssue { field: string; code: 'required' | 'too_long' | 'not_a_number' | 'impossible_value' | 'diastolic_not_below_systolic' }

const BATAS_MUSTAHIL: Record<keyof VitalSigns, readonly [number, number]> = {
  systolicMmHg: [0, 350],
  diastolicMmHg: [0, 250],
  heartRateBpm: [0, 350],
  respiratoryRatePerMin: [0, 100],
  temperatureC: [20, 46],
  spo2Percent: [0, 100],
  weightKg: [0.2, 500],
  heightCm: [20, 260],
}

export const MAX_TEXT = 8000
export const MAX_CHIEF_COMPLAINT = 500

export function validateVitals(v: VitalSigns): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  for (const key of Object.keys(BATAS_MUSTAHIL) as (keyof VitalSigns)[]) {
    const value = v[key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) { issues.push({ field: `vitals.${key}`, code: 'not_a_number' }); continue }
    const [lo, hi] = BATAS_MUSTAHIL[key]
    if (value < lo || value > hi) issues.push({ field: `vitals.${key}`, code: 'impossible_value' })
  }
  if (typeof v.systolicMmHg === 'number' && typeof v.diastolicMmHg === 'number' && Number.isFinite(v.systolicMmHg) && Number.isFinite(v.diastolicMmHg) && v.diastolicMmHg >= v.systolicMmHg) {
    issues.push({ field: 'vitals.diastolicMmHg', code: 'diastolic_not_below_systolic' })
  }
  return issues
}

export function validateSoapDraft(d: SoapDraft): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const cc = d.subjective.chiefComplaint.trim()
  if (!cc) issues.push({ field: 'subjective.chiefComplaint', code: 'required' })
  else if (cc.length > MAX_CHIEF_COMPLAINT) issues.push({ field: 'subjective.chiefComplaint', code: 'too_long' })
  const texts: [string, string][] = [
    ['subjective.history', d.subjective.history], ['subjective.pastHistory', d.subjective.pastHistory],
    ['subjective.medications', d.subjective.medications], ['subjective.allergies', d.subjective.allergies],
    ['objective.vitalsNote', d.objective.vitalsNote], ['objective.general', d.objective.general], ['objective.systems', d.objective.systems],
  ]
  for (const [field, text] of texts) if (text.length > MAX_TEXT) issues.push({ field, code: 'too_long' })
  d.assessment.problems.forEach((p, i) => {
    if (!p.title.trim()) issues.push({ field: `assessment.problems.${i}.title`, code: 'required' })
    if (p.title.length > 300 || p.basis.length > MAX_TEXT) issues.push({ field: `assessment.problems.${i}`, code: 'too_long' })
  })
  d.plan.items.forEach((p, i) => {
    if (!p.text.trim()) issues.push({ field: `plan.items.${i}.text`, code: 'required' })
    if (p.text.length > MAX_TEXT) issues.push({ field: `plan.items.${i}.text`, code: 'too_long' })
  })
  return [...issues, ...validateVitals(d.objective.vitals)]
}

export function emptySoapDraft(): SoapDraft {
  return {
    subjective: { chiefComplaint: '', history: '', pastHistory: '', medications: '', allergies: '' },
    objective: { vitals: {}, vitalsNote: '', general: '', systems: '' },
    assessment: { problems: [] },
    plan: { items: [] },
  }
}

/** Ubah teks isian angka menjadi angka; kosong = tidak diukur. Koma desimal Indonesia diterima. */
export function parseVitalInput(raw: string): number | undefined | 'invalid' {
  const t = raw.trim().replace(',', '.')
  if (!t) return undefined
  if (!/^-?\d+(\.\d+)?$/.test(t)) return 'invalid'
  return Number(t)
}

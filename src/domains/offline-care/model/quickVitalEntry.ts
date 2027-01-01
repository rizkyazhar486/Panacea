// Isian cepat tanda vital. Mulai KOSONG dan tidak pernah menebak: angka yang tidak diukur bukan angka normal, dan kotak
// kosong bukan nol. Sebelumnya formulir ini terisi 120/80, 78, 16, 36,6 dan 98 sehingga satu ketukan mencatat pasien normal.
import { parseVitalInput, validateVitals } from './validation.ts'

export const QUICK_VITAL_FIELDS = [
  { key: 'systolic', label: 'Systolic', bound: 'systolicMmHg' },
  { key: 'diastolic', label: 'Diastolic', bound: 'diastolicMmHg' },
  { key: 'heartRate', label: 'Pulse', bound: 'heartRateBpm' },
  { key: 'respRate', label: 'RR', bound: 'respiratoryRatePerMin' },
  { key: 'tempC', label: 'Temp', bound: 'temperatureC' },
  { key: 'spo2', label: 'SpO₂', bound: 'spo2Percent' },
] as const
export type QuickVitalKey = (typeof QUICK_VITAL_FIELDS)[number]['key']
export type QuickVitalDraft = Readonly<Record<QuickVitalKey | 'glucose', string>>
export const EMPTY_QUICK_VITAL: QuickVitalDraft = { systolic: '', diastolic: '', heartRate: '', respRate: '', tempC: '', spo2: '', glucose: '' }

export type QuickVitalResult =
  | { ok: true; value: Record<QuickVitalKey, number> & { glucose?: number } }
  | { ok: false; missing: string[]; invalid: string[] }

/** Lengkap dan mungkin secara fisik, atau tidak disimpan sama sekali. Batasnya batas salah ketik, bukan rentang normal. */
export function readQuickVital(draft: QuickVitalDraft): QuickVitalResult {
  const missing: string[] = [], invalid: string[] = [], value: Partial<Record<QuickVitalKey, number>> = {}
  for (const f of QUICK_VITAL_FIELDS) {
    const v = parseVitalInput(draft[f.key])
    if (v === undefined) missing.push(f.label)
    else if (v === 'invalid' || validateVitals({ [f.bound]: v }).length) invalid.push(f.label)
    else value[f.key] = v
  }
  if (value.systolic !== undefined && value.diastolic !== undefined && value.diastolic >= value.systolic) invalid.push('Diastolic must be below systolic')
  const glucose = parseVitalInput(draft.glucose)
  if (glucose === 'invalid' || (glucose !== undefined && glucose <= 0)) invalid.push('Blood Glucose')
  if (missing.length || invalid.length || glucose === 'invalid') return { ok: false, missing, invalid }
  return { ok: true, value: { ...(value as Record<QuickVitalKey, number>), ...(glucose === undefined ? {} : { glucose }) } }
}

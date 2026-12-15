// "Since last visit" — what differs between the previous closed encounter and the
// current draft, for the clinician who reads it before writing today's SOAP note.
//
// Descriptive only: it lists what was added, dropped or moved, and by how much a
// vital sign changed. It never labels a value normal or abnormal, never suggests a
// diagnosis and never calls a model. Everything runs locally on data the clinician
// can already see, so no patient record leaves the device for this view.

export interface EncounterSnapshot {
  closedAt?: string
  anamnesis?: { keluhanUtama?: string }
  problems?: ReadonlyArray<{ title: string }>
  primaryDiagnosis?: { code: string; title: string }
  plan?: ReadonlyArray<{ text: string; status: string }>
}

export interface VitalReading {
  takenAt: string
  systolic: number
  diastolic: number
  heartRate: number
  respRate: number
  tempC: number
  spo2: number
  glucose?: number
}

export type VitalKey = 'systolic' | 'diastolic' | 'heartRate' | 'respRate' | 'tempC' | 'spo2' | 'glucose'

export const VITAL_LABEL: Record<VitalKey, { label: string; unit: string }> = {
  systolic: { label: 'Systolic BP', unit: 'mmHg' },
  diastolic: { label: 'Diastolic BP', unit: 'mmHg' },
  heartRate: { label: 'Heart rate', unit: '/min' },
  respRate: { label: 'Respiratory rate', unit: '/min' },
  tempC: { label: 'Temperature', unit: '°C' },
  spo2: { label: 'SpO₂', unit: '%' },
  glucose: { label: 'Glucose', unit: 'mg/dL' },
}

const VITAL_ORDER: readonly VitalKey[] = ['systolic', 'diastolic', 'heartRate', 'respRate', 'tempC', 'spo2', 'glucose']

export interface VitalChange {
  key: VitalKey
  before: number
  after: number
  delta: number
  beforeAt: string
  afterAt: string
}

export type DiagnosisChange =
  | { kind: 'none' }
  | { kind: 'same'; code: string; title: string }
  | { kind: 'added'; code: string; title: string }
  | { kind: 'removed'; code: string; title: string }
  | { kind: 'changed'; from: { code: string; title: string }; to: { code: string; title: string } }

export interface SinceLastVisit {
  previousClosedAt?: string
  chiefComplaint: { before: string; now: string; changed: boolean }
  problems: { added: string[]; dropped: string[]; continued: string[] }
  diagnosis: DiagnosisChange
  verifiedPlan: { added: string[]; dropped: string[]; continued: string[] }
  vitals: VitalChange[]
  /** True when a reading exists on only one side, so the vitals list cannot compare. */
  vitalsIncomplete: boolean
}

const norm = (s: string | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

function diff(before: readonly string[], now: readonly string[]) {
  const seen = new Map<string, string>()
  for (const t of before) if (norm(t)) seen.set(norm(t), t.trim())
  const nowMap = new Map<string, string>()
  for (const t of now) if (norm(t)) nowMap.set(norm(t), t.trim())
  return {
    added: [...nowMap].filter(([k]) => !seen.has(k)).map(([, v]) => v),
    dropped: [...seen].filter(([k]) => !nowMap.has(k)).map(([, v]) => v),
    continued: [...nowMap].filter(([k]) => seen.has(k)).map(([, v]) => v),
  }
}

const time = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : NaN
}

function latest(vitals: readonly VitalReading[], test: (t: number) => boolean) {
  let best: VitalReading | undefined
  for (const v of vitals) {
    const t = time(v.takenAt)
    if (!Number.isFinite(t) || !test(t)) continue
    if (!best || t > time(best.takenAt)) best = v
  }
  return best
}

const round = (n: number) => Math.round(n * 10) / 10

export function compareWithLastVisit(
  previous: EncounterSnapshot,
  current: EncounterSnapshot,
  vitals: readonly VitalReading[] = [],
): SinceLastVisit {
  const verified = (e: EncounterSnapshot) => (e.plan ?? []).filter((p) => p.status === 'diverifikasi').map((p) => p.text)
  const before = previous.anamnesis?.keluhanUtama?.trim() ?? ''
  const now = current.anamnesis?.keluhanUtama?.trim() ?? ''

  const a = previous.primaryDiagnosis
  const b = current.primaryDiagnosis
  let diagnosis: DiagnosisChange = { kind: 'none' }
  if (a && b) diagnosis = norm(a.code) === norm(b.code) ? { kind: 'same', code: b.code, title: b.title } : { kind: 'changed', from: a, to: b }
  else if (b) diagnosis = { kind: 'added', code: b.code, title: b.title }
  else if (a) diagnosis = { kind: 'removed', code: a.code, title: a.title }

  // Without a closing time there is no boundary between "then" and "now", so
  // the vitals comparison is withheld rather than guessed.
  const cut = previous.closedAt ? time(previous.closedAt) : NaN
  const then = Number.isFinite(cut) ? latest(vitals, (t) => t <= cut) : undefined
  const since = Number.isFinite(cut) ? latest(vitals, (t) => t > cut) : undefined
  const changes: VitalChange[] = []
  if (then && since) {
    for (const key of VITAL_ORDER) {
      const x = then[key]
      const y = since[key]
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue
      changes.push({ key, before: x, after: y, delta: round(y - x), beforeAt: then.takenAt, afterAt: since.takenAt })
    }
  }

  return {
    previousClosedAt: previous.closedAt,
    chiefComplaint: { before, now, changed: norm(before) !== norm(now) },
    problems: diff((previous.problems ?? []).map((p) => p.title), (current.problems ?? []).map((p) => p.title)),
    diagnosis,
    verifiedPlan: diff(verified(previous), verified(current)),
    vitals: changes,
    vitalsIncomplete: !(then && since),
  }
}

/** The closed encounter that ended last, or undefined when none has a valid closing time. */
export function lastClosed<T extends { closedAt: string }>(encounters: readonly T[]): T | undefined {
  let best: T | undefined
  for (const e of encounters) {
    if (!Number.isFinite(time(e.closedAt))) continue
    if (!best || time(e.closedAt) > time(best.closedAt)) best = e
  }
  return best
}

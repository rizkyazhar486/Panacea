// Pemantauan pasien di layar. Murni: tanpa React/fetch. Server (server/src/modules/clinicalSafety/domain/surveillance.ts)
// yang menilai; modul ini hanya membaca kontraknya dan menyusun isian. Yang tidak diukur tetap disebut tidak diukur.
export const NUMBERS = [
  { key: 'respRate', label: 'Breathing rate', unit: '/min', min: 1, max: 80 },
  { key: 'spo2', label: 'SpO₂', unit: '%', min: 30, max: 100 },
  { key: 'systolic', label: 'Systolic', unit: 'mmHg', min: 20, max: 300 },
  { key: 'heartRate', label: 'Pulse', unit: '/min', min: 10, max: 300 },
  { key: 'tempC', label: 'Temperature', unit: '°C', min: 20, max: 45 },
] as const
export type NumberKey = (typeof NUMBERS)[number]['key']
export const MEASURES = [...NUMBERS.map((n) => ({ key: n.key as string, label: n.label as string })), { key: 'onOxygen', label: 'Oxygen use' }, { key: 'consciousness', label: 'Alertness' }]
export const ALERTNESS = [
  { id: 'alert', label: 'Alert' }, { id: 'confused', label: 'New confusion' }, { id: 'voice', label: 'Responds to voice' },
  { id: 'pain', label: 'Responds to pain' }, { id: 'unresponsive', label: 'Unresponsive' },
] as const
export const measureLabel = (k: string): string => (k === 'diastolic' ? 'Diastolic' : k === 'takenAt' ? 'Time measured' : MEASURES.find((m) => m.key === k)?.label ?? 'A measurement')
export const labels = (keys: readonly string[]): string => keys.map(measureLabel).join(', ')

// ── Membaca server ───────────────────────────────────────────────────────────────────────────────────────────────
export interface Reading { takenAt: string; values: Partial<Record<NumberKey, number>>; onOxygen: boolean | null; consciousness: string | null; concern: string | null; missing: string[]; byStaff: boolean }
export interface Plan {
  id: string; patientId: string; reason: string; basis: string; everyMinutes: number; until: string; measurements: string[]
  nextDueAt: string | null; missedIntervals: number; lastScore: { score: number; at: string } | null; recent: Reading[]; ended: boolean
}
export interface Monitoring { on: boolean; watching: boolean; plans: Plan[] }

const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every(str)

function reading(r: unknown): Reading | null {
  if (!obj(r) || !str(r.takenAt) || !obj(r.values) || !strs(r.missing) || typeof r.byStaff !== 'boolean') return null
  const values: Reading['values'] = {}
  for (const n of NUMBERS) { const v = r.values[n.key]; if (num(v)) values[n.key] = v }
  return { takenAt: r.takenAt, values, onOxygen: typeof r.onOxygen === 'boolean' ? r.onOxygen : null, consciousness: str(r.consciousness) ? r.consciousness : null, concern: str(r.concern) ? r.concern : null, missing: r.missing, byStaff: r.byStaff }
}
/** Fail closed: bentuk yang tidak dikenal menjadi null, bukan "tidak ada yang dipantau". */
export function parseMonitoring(raw: unknown): Monitoring | null {
  if (!obj(raw) || typeof raw.on !== 'boolean' || typeof raw.watching !== 'boolean' || !Array.isArray(raw.plans)) return null
  const plans: Plan[] = []
  for (const p of raw.plans) {
    if (!obj(p) || !str(p.id) || !str(p.patientId) || !str(p.reason) || !str(p.basis) || !num(p.everyMinutes) || !str(p.until) || !strs(p.measurements) || !num(p.missedIntervals) || !Array.isArray(p.recent)) return null
    const recent = p.recent.map(reading)
    if (recent.includes(null)) return null
    plans.push({
      id: p.id, patientId: p.patientId, reason: p.reason, basis: p.basis, everyMinutes: p.everyMinutes, until: p.until, measurements: p.measurements,
      nextDueAt: str(p.nextDueAt) ? p.nextDueAt : null, missedIntervals: p.missedIntervals, recent: recent as Reading[], ended: p.ended !== null && p.ended !== undefined,
      lastScore: obj(p.lastScore) && num(p.lastScore.score) && str(p.lastScore.at) ? { score: p.lastScore.score, at: p.lastScore.at } : null,
    })
  }
  return { on: raw.on, watching: raw.watching, plans }
}

/** Kalimat keadaan. Mati atau macet tidak pernah terbaca sebagai "tidak ada masalah". null = berjalan. */
export function monitoringWarning(m: Pick<Monitoring, 'on' | 'watching'>): string | null {
  if (!m.on) return 'Automatic monitoring is switched off. Nobody is alerted when a reading is missed or a patient gets worse.'
  if (!m.watching) return 'Automatic checks have stopped. Missed readings may not raise an alert, so check these patients yourself.'
  return null
}

export function readingText(r: Reading): string {
  const v = r.values, out = NUMBERS.filter((n) => v[n.key] !== undefined).map((n) => `${n.label} ${v[n.key]}${n.unit}`)
  if (r.onOxygen !== null) out.push(r.onOxygen ? 'On oxygen' : 'On room air')
  if (r.consciousness) out.push(ALERTNESS.find((a) => a.id === r.consciousness)?.label ?? 'Alertness not recognised')
  if (r.concern) out.push(`Concern: ${r.concern}`)
  return `${out.join(' · ') || 'Nothing measured'}${r.missing.length ? ` · Not measured: ${labels(r.missing)}` : ''}`
}
export function everyText(minutes: number): string {
  const [n, u] = minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute']
  return n === 1 ? `Every ${u}` : `Every ${n} ${u}s`
}

// ── Isian pengukuran ─────────────────────────────────────────────────────────────────────────────────────────────
export type ObservationDraft = Record<NumberKey | 'diastolic' | 'onOxygen' | 'consciousness' | 'concern' | 'takenAt', string>
/** Semua kosong. Tidak ada angka, kesadaran, atau pemakaian oksigen yang diandaikan. */
export const EMPTY_OBSERVATION: ObservationDraft = { respRate: '', spo2: '', systolic: '', diastolic: '', heartRate: '', tempC: '', onOxygen: '', consciousness: '', concern: '', takenAt: '' }
const angka = (s: string): number | null | undefined => { const t = s.trim().replace(',', '.'); return t === '' ? undefined : /^\d{1,3}(\.\d+)?$/.test(t) ? Number(t) : null }
const waktu = (s: string): string | null => { const t = s ? new Date(s) : null; return t && !Number.isNaN(t.getTime()) ? t.toISOString() : null }

export interface ObservationCheck { body: Record<string, unknown> | null; invalid: string[]; missing: string[] }
/** `missing` tidak menahan penyimpanan: pengukuran sebagian tetap berguna, tetapi tidak dihitung sebagai jadwal terpenuhi. */
export function readObservationDraft(d: ObservationDraft, asked: readonly string[], now: Date): ObservationCheck {
  const body: Record<string, unknown> = {}, invalid: string[] = []
  for (const n of NUMBERS) {
    const v = angka(d[n.key])
    if (v === undefined) continue
    if (v === null || v < n.min || v > n.max) invalid.push(n.key); else body[n.key] = v
  }
  const dia = angka(d.diastolic)
  if (dia !== undefined) { if (dia === null || dia < 10 || dia > 200 || typeof body.systolic !== 'number' || dia >= body.systolic) invalid.push('diastolic'); else body.diastolic = dia }
  if (d.onOxygen) body.onOxygen = d.onOxygen === 'yes'
  if (d.consciousness) body.consciousness = d.consciousness
  if (d.concern.trim()) body.concern = d.concern.trim()
  const adaIsi = Object.keys(body).some((k) => k !== 'diastolic')
  const at = d.takenAt ? waktu(d.takenAt) : now.toISOString()
  if (!at || Date.parse(at) > now.getTime() + 60_000) invalid.push('takenAt'); else body.takenAt = at
  return { body: adaIsi && !invalid.length ? body : null, invalid, missing: asked.filter((k) => body[k] === undefined && !invalid.includes(k)) }
}

export interface SavedReading { tone: 'alert' | 'info'; lines: string[] }
/** Membacakan jawaban server apa adanya. Skor rendah tidak pernah disebut aman. null = bentuk tidak dikenal. */
export function savedText(raw: unknown): SavedReading | null {
  if (!obj(raw)) return null
  if (raw.duplicate === true) return { tone: 'info', lines: ['This reading was already saved.'] }
  const a = raw.assessment
  if (!obj(a) || typeof raw.countsAsMonitoring !== 'boolean' || !Array.isArray(a.signals) || !strs(a.missing) || !strs(a.notScored)) return null
  const sinyal = a.signals.filter(obj), darurat = a.level === 4
  const lines = [
    ...(sinyal.length ? [darurat ? 'Emergency level. See the patient now and follow your emergency procedure.' : 'This reading needs an urgent review by a clinician.', ...sinyal.map((s) => String(s.detail))] : ['Saved. No alert was raised. This does not mean the patient is safe.']),
    num(a.score) ? `NEWS2 score: ${a.score}.` : `No NEWS2 score: ${a.notScored.map((k) => NO_SCORE[k] ?? `${measureLabel(k)} not measured`).join(', ') || 'not enough information'}.`,
    ...(raw.countsAsMonitoring ? [] : [`This did not complete the planned reading${a.missing.length ? `. Not measured: ${labels(a.missing)}` : ''}.`]),
  ]
  return { tone: sinyal.length ? 'alert' : 'info', lines }
}
const NO_SCORE: Record<string, string> = {
  'under-16': 'the patient is under 16', pregnant: 'the patient is pregnant', 'needs-oxygen-scale-2': 'the patient has a special oxygen target',
  'age-unknown': 'age 16 or over not confirmed', 'pregnancy-unknown': 'pregnancy not ruled out', 'oxygen-target-unknown': 'oxygen target not confirmed',
}

// ── Isian rencana ────────────────────────────────────────────────────────────────────────────────────────────────
export type Tri = 'yes' | 'no' | 'unknown'
export interface PlanDraft {
  reason: string; basis: string; every: string; unit: '' | 'minutes' | 'hours' | 'days'; until: string; measurements: string[]
  aged16OrOver: Tri; pregnant: Tri; hypercapnicOxygenTarget: Tri
  respondWithin: string; risesBy: string; acceptPatientReadings: boolean; limits: Partial<Record<NumberKey, { min: string; max: string }>>
}
/** Tanpa nilai bawaan: jarak, dasar, dan apa yang diukur adalah keputusan klinisi. */
export const EMPTY_PLAN: PlanDraft = {
  reason: '', basis: '', every: '', unit: '', until: '', measurements: [], aged16OrOver: 'unknown', pregnant: 'unknown', hypercapnicOxygenTarget: 'unknown',
  respondWithin: '', risesBy: '', acceptPatientReadings: false, limits: {},
}
export const ELIGIBILITY = [
  { id: 'aged16OrOver', label: 'Aged 16 or over?' }, { id: 'pregnant', label: 'Pregnant?' }, { id: 'hypercapnicOxygenTarget', label: 'Special oxygen target for CO₂ retention?' },
] as const
const UNIT = { minutes: 1, hours: 60, days: 1440 } as const
const bulat = (s: string, min: number, max: number): number | null => { const v = angka(s); return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null }

export function readPlanDraft(d: PlanDraft, patientId: string, now: Date): { body: Record<string, unknown> | null; problems: string[] } {
  const problems: string[] = []
  if (!d.reason.trim()) problems.push('Why the patient is monitored')
  if (!d.measurements.length) problems.push('What to measure')
  const n = angka(d.every), menit = d.unit && typeof n === 'number' ? n * UNIT[d.unit] : null
  if (menit === null || !Number.isInteger(menit) || menit < 5 || menit > 7 * 1440) problems.push('How often, from 5 minutes to 7 days')
  if (!d.basis.trim()) problems.push('Who or what set this schedule')
  const until = waktu(d.until)
  if (!until || Date.parse(until) <= now.getTime() || Date.parse(until) > now.getTime() + 90 * 86_400_000) problems.push('An end within 90 days')
  const respond = d.respondWithin.trim() ? bulat(d.respondWithin, 1, 999) : undefined, rise = d.risesBy.trim() ? bulat(d.risesBy, 1, 20) : undefined
  if (respond === null) problems.push('Response time in whole minutes')
  if (rise === null) problems.push('Score rise from 1 to 20')
  const limits: Record<string, { min?: number; max?: number }> = {}
  for (const x of NUMBERS) {
    const l = d.limits[x.key], min = angka(l?.min ?? ''), max = angka(l?.max ?? '')
    if (min === undefined && max === undefined) continue
    const sah = (v: number | null | undefined) => v === undefined || (v !== null && v >= x.min && v <= x.max)
    if (!sah(min) || !sah(max) || (typeof min === 'number' && typeof max === 'number' && min >= max)) problems.push(`Limits for ${x.label}`)
    else limits[x.key] = { ...(typeof min === 'number' ? { min } : {}), ...(typeof max === 'number' ? { max } : {}) }
  }
  if (problems.length) return { body: null, problems }
  return { problems, body: {
    patientId, reason: d.reason.trim(), basis: d.basis.trim(), everyMinutes: menit, until, measurements: d.measurements, acceptPatientReadings: d.acceptPatientReadings, limits,
    eligibility: { aged16OrOver: d.aged16OrOver, pregnant: d.pregnant, hypercapnicOxygenTarget: d.hypercapnicOxygenTarget },
    ...(respond === undefined ? {} : { respondWithinMinutes: respond }), ...(rise === undefined ? {} : { reviewIfScoreRisesBy: rise }),
  } }
}

const ERROR_TEXT: Record<string, string> = {
  'surveillance-off': 'Automatic monitoring is switched off on the server. Nothing was saved.',
  'not-allowed-step': 'This patient already has an active plan, or this plan has ended. The list was refreshed.',
  'invalid-input': 'The server found a value it cannot accept. Nothing was saved.',
  'evidence-required': 'Something required is missing. Nothing was saved.',
  'clinician-not-authorized': 'Your registration is not verified yet.',
  'role-not-permitted': 'Only a clinician on the care team can do this.',
  forbidden: 'You are not assigned to this patient.', 'not-found': 'You are not assigned to this patient, or the plan was removed.',
}
export const monitoringErrorText = (code: string): string => (Object.prototype.hasOwnProperty.call(ERROR_TEXT, code) ? ERROR_TEXT[code] : 'The server did not accept this. Nothing was saved.')

// Bukti yang wajib ada pada rujukan: persetujuan, penolakan pasien yang terinformasi, penerimaan oleh
// orang yang disebut namanya, dan serah terima SBAR. Murni validasi bentuk: tidak ada bidang yang
// diisi server, dan penilaian kapasitas selalu pernyataan pemeriksa, bukan kesimpulan mesin.
export const URGENCIES = ['routine', 'urgent', 'emergency'] as const
export type ReferralUrgency = (typeof URGENCIES)[number]

export const CONSENT_STATUSES = ['pending', 'consented', 'emergency-basis'] as const
export interface ReferralConsent { status: (typeof CONSENT_STATUSES)[number]; note: string; at: string; by: string }

/** Empat kemampuan untuk keputusan INI. Semuanya harus dinyatakan utuh oleh pemeriksa. */
export const CAPACITY_ABILITIES = ['understands', 'appreciates', 'reasons', 'communicates'] as const
export type CapacityAbility = (typeof CAPACITY_ABILITIES)[number]
export interface CapacityAssessment { abilities: Record<CapacityAbility, boolean>; basis: string }

const REFUSAL_TEXT = ['declinedItem', 'informationGiven', 'patientReasons', 'questionsAsked', 'comprehensionEvidence', 'alternativesOffered', 'recommendation', 'safetyNet', 'followUp'] as const
export type RefusalText = (typeof REFUSAL_TEXT)[number]
export interface InformedRefusal extends Record<RefusalText, string> {
  capacity: CapacityAssessment
  /** null = tidak ada saksi; dicatat apa adanya. */
  witness: string | null
  at: string
  by: string
}

export interface ReferralAcceptance { acceptedBy: string; channel: string; at: string; recordedBy: string }
const SBAR = ['situation', 'background', 'assessment', 'recommendation'] as const
export interface ReferralHandover extends Record<(typeof SBAR)[number], string> { receivedBy: string; at: string; by: string }

export type Checked<T> = { ok: true; value: T } | { ok: false; missing: string[] }
type Stamp = { at: string; by: string }
const MAX = 1000

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
const text = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t && t.length <= MAX ? t : undefined
}
const texts = <K extends string>(b: Record<string, unknown>, keys: readonly K[], missing: string[]): Record<K, string> =>
  Object.fromEntries(keys.map((k) => { const t = text(b[k]); if (!t) missing.push(k); return [k, t ?? ''] })) as Record<K, string>

export function checkConsent(x: unknown, s: Stamp): Checked<ReferralConsent> {
  const b = obj(x), missing: string[] = []
  const status = CONSENT_STATUSES.find((c) => c === b.status)
  if (!status) missing.push('consent.status')
  const note = text(b.note)
  if (!note) missing.push('consent.note')
  return status && note ? { ok: true, value: { status, note, ...s } } : { ok: false, missing }
}

export function checkRefusal(x: unknown, s: Stamp): Checked<InformedRefusal> {
  const b = obj(x), missing: string[] = []
  const isi = texts(b, REFUSAL_TEXT, missing)
  const c = obj(b.capacity), abilities = obj(c.abilities)
  for (const a of CAPACITY_ABILITIES) if (typeof abilities[a] !== 'boolean') missing.push(`capacity.${a}`)
  const basis = text(c.basis)
  if (!basis) missing.push('capacity.basis')
  const witness = b.witness === undefined || b.witness === null ? null : text(b.witness)
  if (witness === undefined) missing.push('witness')
  if (missing.length || !basis || witness === undefined) return { ok: false, missing }
  return { ok: true, value: { ...isi, capacity: { abilities: Object.fromEntries(CAPACITY_ABILITIES.map((a) => [a, abilities[a] === true])) as Record<CapacityAbility, boolean>, basis }, witness, ...s } }
}
export const hasDecisionCapacity = (r: Pick<InformedRefusal, 'capacity'>): boolean => CAPACITY_ABILITIES.every((a) => r.capacity.abilities[a] === true)

export function checkAcceptance(x: unknown, s: Stamp): Checked<ReferralAcceptance> {
  const b = obj(x), missing: string[] = []
  const v = texts(b, ['acceptedBy', 'channel'] as const, missing)
  return missing.length ? { ok: false, missing } : { ok: true, value: { ...v, at: s.at, recordedBy: s.by } }
}

export function checkHandover(x: unknown, s: Stamp): Checked<ReferralHandover> {
  const b = obj(x), missing: string[] = []
  const v = texts(b, [...SBAR, 'receivedBy'] as const, missing)
  return missing.length ? { ok: false, missing } : { ok: true, value: { ...v, ...s } }
}

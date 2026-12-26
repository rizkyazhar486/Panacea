// Rujukan di layar. Murni: tanpa React/fetch. Server (server/src/modules/labResults) adalah satu-satunya otoritas;
// modul ini membaca kontraknya, menyebut langkah yang boleh ditawarkan, dan menyusun isian. Tidak ada isian yang diandaikan.
export const REFERRAL_STATUSES = ['requested', 'accepted', 'scheduled', 'completed', 'result_returned', 'closed', 'declined', 'cancelled',
  'patient_refused', 'capacity_review', 'facility_unavailable', 'closed_without_transfer'] as const
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number]
export const KINDS = [{ id: 'specialist', label: 'Specialist' }, { id: 'lab', label: 'Laboratory' }, { id: 'imaging', label: 'Imaging' }, { id: 'other', label: 'Other' }] as const
export const URGENCIES = [{ id: 'routine', label: 'Routine' }, { id: 'urgent', label: 'Urgent' }, { id: 'emergency', label: 'Emergency' }] as const
export const CONSENTS = [{ id: 'consented', label: 'Patient agreed' }, { id: 'pending', label: 'Not decided yet' }, { id: 'emergency-basis', label: 'Emergency, patient cannot decide' }] as const
export const ABILITIES = [
  { id: 'understands', label: 'Understands the information' }, { id: 'appreciates', label: 'Sees how it applies to them' },
  { id: 'reasons', label: 'Can weigh the options' }, { id: 'communicates', label: 'Can express a choice' },
] as const
export type Side = 'clinician' | 'nurse'

const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0
const cari = <T extends { id: string }>(daftar: readonly T[], id: unknown): T | undefined => daftar.find((d) => d.id === id)

// ── Membaca server ───────────────────────────────────────────────────────────────────────────────────────────────
export interface Referral {
  id: string; patientId: string; status: ReferralStatus; kind: string; reason: string; toFacility: string
  urgency: string | null; transfer: boolean; consent: { status: string; note: string } | null
  acceptance: { acceptedBy: string; channel: string; at: string } | null; handover: { receivedBy: string; at: string } | null
  refusal: { declinedItem: string; patientReasons: string; at: string } | null
  attempts: { toFacility: string; reason: string }[]; plan: { alternativePlan: string; followUp: string } | null
  closeReason: string | null; returnNote: string | null; lastStepAt: string | null
}
const teks = <K extends string>(x: unknown, keys: readonly K[]): Record<K, string> | null => {
  if (!obj(x)) return null
  const out = {} as Record<K, string>
  for (const k of keys) { const v = x[k]; if (!str(v)) return null; out[k] = v }
  return out
}
/** Fail closed: satu rujukan yang tidak terbaca menolak seluruh daftar, supaya tidak ada yang hilang diam-diam. */
export function parseReferrals(raw: unknown): Referral[] | null {
  if (!obj(raw) || !Array.isArray(raw.referrals)) return null
  const out: Referral[] = []
  for (const r of raw.referrals) {
    const inti = teks(r, ['id', 'patientId', 'reason', 'toFacility'] as const)
    if (!inti || !obj(r) || !Array.isArray(r.trail)) return null
    const status = REFERRAL_STATUSES.find((s) => s === r.status), kind = cari(KINDS, r.kind)
    if (!status || !kind || (r.urgency !== undefined && !cari(URGENCIES, r.urgency))) return null
    const baca = <K extends string>(nilai: unknown, keys: readonly K[]) => (nilai === undefined ? null : teks(nilai, keys) ?? 'rusak' as const)
    const refusals = r.refusals === undefined ? [] : r.refusals, upaya = r.attempts === undefined ? [] : r.attempts
    if (!Array.isArray(refusals) || !Array.isArray(upaya)) return null
    const consent = baca(r.consent, ['status', 'note'] as const), acceptance = baca(r.acceptance, ['acceptedBy', 'channel', 'at'] as const), handover = baca(r.handover, ['receivedBy', 'at'] as const)
    const refusal = baca(refusals[refusals.length - 1], ['declinedItem', 'patientReasons', 'at'] as const), plan = baca(r.withoutTransfer, ['alternativePlan', 'followUp'] as const)
    const attempts = upaya.map((u) => teks(u, ['toFacility', 'reason'] as const))
    if (consent === 'rusak' || acceptance === 'rusak' || handover === 'rusak' || refusal === 'rusak' || plan === 'rusak' || attempts.includes(null)) return null
    const akhir: unknown = r.trail[r.trail.length - 1]
    out.push({
      ...inti, status, kind: kind.label, urgency: str(r.urgency) ? r.urgency : null, transfer: r.transfer === true, consent, acceptance, handover, refusal, plan,
      attempts: attempts as Referral['attempts'], closeReason: str(r.closeReason) ? r.closeReason : null, returnNote: str(r.returnNote) ? r.returnNote : null,
      lastStepAt: obj(akhir) && str(akhir.at) ? akhir.at : null,
    })
  }
  return out
}
/** Sama dengan `rujukanBerisiko` server. */
export const isHighRisk = (r: Pick<Referral, 'urgency' | 'transfer'>): boolean => r.transfer || r.urgency === 'urgent' || r.urgency === 'emergency'
export const isFinished = (s: ReferralStatus): boolean => s === 'closed' || s === 'cancelled' || s === 'closed_without_transfer'

export function statusText(r: Pick<Referral, 'status' | 'toFacility' | 'urgency' | 'transfer'>): string {
  const berisiko = isHighRisk(r)
  switch (r.status) {
    case 'requested': return `Waiting for ${r.toFacility} to accept`
    case 'accepted': return `${r.toFacility} accepted. Nothing is arranged yet`
    case 'scheduled': return berisiko ? 'Arranged. The patient is not handed over yet' : 'Appointment arranged'
    case 'completed': return `${berisiko ? 'Handed over' : 'Visit done'}. Waiting for the answer`
    case 'result_returned': return 'The answer is back. Read it, then close'
    case 'declined': return `${r.toFacility} declined. Send it elsewhere or record another plan`
    case 'facility_unavailable': return `${r.toFacility} is not available. Send it elsewhere or record another plan`
    case 'patient_refused': return 'The patient refused. Record another plan, or send it again if they change their mind'
    case 'capacity_review': return 'Decision capacity still has to be assessed'
    case 'closed': return 'Closed'
    case 'cancelled': return 'Cancelled'
    case 'closed_without_transfer': return 'Closed without a referral. Another plan is recorded'
  }
}

// ── Langkah ──────────────────────────────────────────────────────────────────────────────────────────────────────
interface Step { to: ReferralStatus; label: string; by: readonly Side[] }
const DUA: readonly Side[] = ['clinician', 'nurse'], KLINISI: readonly Side[] = ['clinician']
const PENOLAKAN: readonly Step[] = [
  { to: 'patient_refused', label: 'Patient refuses', by: KLINISI }, { to: 'capacity_review', label: 'Doubt about decision capacity', by: DUA },
]
const TAK_TERSEDIA: Step = { to: 'facility_unavailable', label: 'Hospital not available', by: DUA }, BATAL: Step = { to: 'cancelled', label: 'Cancel referral', by: KLINISI }
const LAGI: Step = { to: 'requested', label: 'Send again', by: KLINISI }, TANPA: Step = { to: 'closed_without_transfer', label: 'Record another plan', by: KLINISI }
/** Cermin tepi dan peran server, hanya untuk memilih tombol; server tetap menolak langkah yang tidak sah. */
export const STEPS: Record<ReferralStatus, readonly Step[]> = {
  requested: [{ to: 'accepted', label: 'Hospital accepted', by: KLINISI }, { to: 'declined', label: 'Hospital declined', by: KLINISI }, TAK_TERSEDIA, ...PENOLAKAN, BATAL],
  accepted: [{ to: 'scheduled', label: 'Arranged', by: DUA }, TAK_TERSEDIA, ...PENOLAKAN, BATAL],
  scheduled: [{ to: 'completed', label: 'Hand over', by: KLINISI }, TAK_TERSEDIA, ...PENOLAKAN, BATAL],
  completed: [{ to: 'result_returned', label: 'Answer received', by: DUA }],
  result_returned: [{ to: 'closed', label: 'Close referral', by: KLINISI }],
  declined: [LAGI, TANPA], facility_unavailable: [LAGI, TANPA], patient_refused: [LAGI, TANPA],
  capacity_review: [LAGI, PENOLAKAN[0]],
  closed: [], cancelled: [], closed_without_transfer: [],
}
export const stepsFor = (r: Referral, side: Side): Step[] => STEPS[r.status].filter((s) => s.by.includes(side))
  .map((s) => (s.to === 'completed' && !isHighRisk(r) ? { ...s, label: 'Visit done' } : s))

// ── Isian ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Draft = Record<string, string>
export interface Field { key: string; label: string; optional?: true; max?: number; options?: readonly { id: string; label: string }[] }
const YA_TIDAK = [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }] as const
const SBAR: Field[] = [
  { key: 'handover.situation', label: 'Situation' }, { key: 'handover.background', label: 'Background' }, { key: 'handover.assessment', label: 'Assessment' },
  { key: 'handover.recommendation', label: 'Recommendation' }, { key: 'handover.receivedBy', label: 'Who received the patient (name and role)' },
]
const TOLAK: Field[] = [
  { key: 'refusal.declinedItem', label: 'What the patient refuses' }, { key: 'refusal.informationGiven', label: 'What you explained, including the risk of refusing' },
  { key: 'refusal.patientReasons', label: 'The patient’s own reasons' }, { key: 'refusal.questionsAsked', label: 'What the patient asked' },
  { key: 'refusal.comprehensionEvidence', label: 'How the patient showed they understood' }, { key: 'refusal.alternativesOffered', label: 'Other options offered' },
  { key: 'refusal.recommendation', label: 'What you recommend' }, { key: 'refusal.safetyNet', label: 'Warning signs and when to come back' }, { key: 'refusal.followUp', label: 'Follow-up' },
  ...ABILITIES.map((a): Field => ({ key: `capacity.${a.id}`, label: a.label, options: YA_TIDAK })),
  { key: 'capacity.basis', label: 'How you assessed this' }, { key: 'refusal.witness', label: 'Witness', optional: true },
]
const PERSETUJUAN = (pilihan: Field['options']): Field[] => [{ key: 'consent.status', label: 'Consent for the transfer', options: pilihan }, { key: 'consent.note', label: 'What was discussed, and with whom' }]
const alasan = (label: string): Field => ({ key: 'closeReason', label, max: 500 })
const RENCANA: Field[] = [{ key: 'alternativePlan', label: 'What happens instead', max: 500 }, { key: 'followUp', label: 'Who follows up, and when', max: 500 }]

export interface LinkedResult { id: string; label: string }
export function fieldsFor(r: Referral, to: ReferralStatus, results: readonly LinkedResult[] = []): Field[] {
  switch (to) {
    case 'accepted': return isHighRisk(r) ? [{ key: 'acceptance.acceptedBy', label: 'Who accepted (name and role)' }, { key: 'acceptance.channel', label: 'How they confirmed' }] : []
    case 'completed': return isHighRisk(r) ? [...(r.transfer && (!r.consent || r.consent.status === 'pending') ? PERSETUJUAN(CONSENTS.filter((c) => c.id !== 'pending')) : []), ...SBAR] : []
    case 'result_returned': return r.kind === 'Laboratory' ? [{ key: 'resultId', label: 'Which result', options: results }] : [{ key: 'returnNote', label: 'What the answer says', max: 500 }]
    case 'declined': return [alasan('Why the hospital declined')]
    case 'facility_unavailable': return [alasan('Why it is not available')]
    case 'capacity_review': return [alasan('What raises the doubt')]
    case 'cancelled': return [alasan('Why it is cancelled'), ...(isHighRisk(r) ? RENCANA : [])]
    case 'requested': return [alasan('Why it is sent again'), { key: 'toFacility', label: 'New hospital (empty means the same one)', optional: true, max: 120 }]
    case 'patient_refused': return TOLAK
    case 'closed_without_transfer': return RENCANA
    default: return []
  }
}
export const lacksCapacity = (d: Draft): boolean => ABILITIES.some((a) => d[`capacity.${a.id}`] === 'no')

/** `body` null selama ada isian wajib yang kosong; `missing` menyebut namanya. */
export function buildStep(r: Referral, to: ReferralStatus, d: Draft, results: readonly LinkedResult[] = []): { body: Record<string, unknown> | null; missing: string[] } {
  const fields = fieldsFor(r, to, results), isi = (k: string) => (d[k] ?? '').trim()
  const missing = fields.filter((f) => !f.optional && (f.options ? !cari(f.options, isi(f.key)) : !isi(f.key))).map((f) => f.label)
  if (missing.length || (to === 'patient_refused' && lacksCapacity(d))) return { body: null, missing }
  const body: Record<string, unknown> = { to, expectedStatus: r.status }
  for (const f of fields) {
    const [grup, nama] = f.key.split('.'), v = isi(f.key)
    if (!v || grup === 'capacity') continue
    if (nama) body[grup] = { ...(body[grup] as object | undefined), [nama]: v }; else body[grup] = v
  }
  if (to === 'patient_refused') body.refusal = { ...(body.refusal as object), capacity: { abilities: Object.fromEntries(ABILITIES.map((a) => [a.id, isi(`capacity.${a.id}`) === 'yes'])), basis: isi('capacity.basis') } }
  return { body, missing }
}

/** Mendesak dan perpindahan pasien wajib dijawab: server menganggap rujukan tanpa keduanya sebagai rujukan biasa. */
export const NEW_FIELDS: readonly Field[] = [
  { key: 'kind', label: 'Refer to', options: KINDS }, { key: 'toFacility', label: 'Hospital or clinic', max: 120 }, { key: 'reason', label: 'Reason', max: 500 },
  { key: 'urgency', label: 'How urgent', options: URGENCIES }, { key: 'transfer', label: 'Is the patient moved there from here?', options: YA_TIDAK },
  { key: 'consent.status', label: 'Patient’s consent', options: CONSENTS }, { key: 'consent.note', label: 'What was discussed, and with whom' },
]
export function buildReferral(d: Draft, patientId: string): { body: Record<string, unknown> | null; missing: string[] } {
  const isi = (k: string) => (d[k] ?? '').trim()
  const missing = NEW_FIELDS.filter((f) => (f.options ? !cari(f.options, isi(f.key)) : !isi(f.key))).map((f) => f.label)
  if (missing.length) return { body: null, missing }
  return { missing, body: { patientId, kind: isi('kind'), toFacility: isi('toFacility'), reason: isi('reason'), urgency: isi('urgency'), transfer: isi('transfer') === 'yes', consent: { status: isi('consent.status'), note: isi('consent.note') } } }
}

const ERROR_TEXT: Record<string, string> = {
  'stale-status': 'Someone changed this referral. The list was refreshed.', 'not-allowed-step': 'This step is not possible any more. The list was refreshed.',
  'evidence-required': 'Something required is missing. Nothing was saved.', 'invalid-input': 'The server found something it cannot accept. Nothing was saved.',
  'linked-result-invalid': 'The linked lab result must be this patient’s, and closed, before the referral can close.',
  'clinician-not-authorized': 'Only a verified clinician on the care team can do this.', 'role-not-permitted': 'Your role cannot do this step.',
  forbidden: 'You are not assigned to this patient, or your registration is not verified yet.', 'not-found': 'You are not assigned to this patient, or the referral was removed.',
  'trail-corrupt': 'This referral failed its integrity check and is locked.',
}
export const referralErrorText = (code: string): string => (Object.prototype.hasOwnProperty.call(ERROR_TEXT, code) ? ERROR_TEXT[code] : 'The server did not accept this. Nothing was saved.')

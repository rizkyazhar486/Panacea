// Bacaan kontrak wewenang operasi untuk layar. Tidak ada keputusan di sini: server yang memutuskan,
// layar hanya menamai alasannya. Tidak ada butir yang tercentang sendiri.
export interface TickItem { readonly id: string; readonly label: string }

export type WhoStage = 'sign_in' | 'time_out' | 'sign_out'
/** Id butir harus sama dengan REQUIRED_ITEMS di workflowSurgeryPublishingEngine (dijaga gerbang uji). */
export const WHO_STAGES: Record<WhoStage, { readonly title: string; readonly items: readonly TickItem[] }> = {
  sign_in: { title: 'WHO Sign-In, before anaesthesia', items: [
    { id: 'patient_identity_site_consent', label: 'Patient confirmed identity, site, procedure and consent' },
    { id: 'anesthesia_safety_check', label: 'Anaesthesia safety check completed' },
    { id: 'pulse_oximeter_functional', label: 'Pulse oximeter on the patient and working' },
    { id: 'allergy_airway_bloodloss_assessed', label: 'Allergy, difficult airway and blood loss risk assessed' },
  ] },
  time_out: { title: 'WHO Time-Out, before incision', items: [
    { id: 'team_introductions', label: 'All team members introduced by name and role' },
    { id: 'patient_site_procedure_reconfirmed', label: 'Patient, site and procedure confirmed again aloud' },
    { id: 'antibiotic_prophylaxis_verified', label: 'Antibiotic prophylaxis checked' },
    { id: 'critical_events_reviewed', label: 'Anticipated critical events reviewed' },
  ] },
  sign_out: { title: 'WHO Sign-Out, before the patient leaves', items: [
    { id: 'procedure_recorded', label: 'Procedure name recorded' },
    { id: 'sponge_instrument_needle_count', label: 'Instrument, sponge and needle counts correct' },
    { id: 'specimen_labeled', label: 'Specimen labelled, or none taken' },
    { id: 'recovery_plan_handed_over', label: 'Recovery concerns handed over' },
  ] },
}
export const READINESS_ITEMS: readonly TickItem[] = [
  { id: 'preopWorkupComplete', label: 'Pre-operative work-up reviewed' },
  { id: 'anesthesiaCleared', label: 'Anaesthesia assessment completed' },
  { id: 'informedConsentSigned', label: 'Signed informed consent seen' },
]
export const RESOURCE_ITEMS: readonly TickItem[] = [
  { id: 'equipmentAvailable', label: 'Equipment is available' },
  { id: 'sterileInstrumentsReady', label: 'Sterile instruments are ready' },
  { id: 'postOpBedAvailable', label: 'A post-operative bed is available' },
]
export const EMPTY_RESOURCES: readonly string[] = []
/** Yang tidak dicentang dikirim sebagai false, tidak pernah dianggap tersedia. */
export const resourcePayload = (ticked: readonly string[]): Record<string, boolean> => Object.fromEntries(RESOURCE_ITEMS.map((i) => [i.id, ticked.includes(i.id)]))

export interface SurgeryAuthorization { decision: string; reasons: string[]; enforced: boolean; reviewEventId?: string }
export function parseAuthorization(x: unknown): SurgeryAuthorization | null {
  if (!x || typeof x !== 'object') return null
  const b = x as Record<string, unknown>
  if (typeof b.decision !== 'string' || !Array.isArray(b.reasons) || !b.reasons.every((r) => typeof r === 'string') || typeof b.enforced !== 'boolean') return null
  return { decision: b.decision, reasons: b.reasons as string[], enforced: b.enforced, ...(typeof b.reviewEventId === 'string' ? { reviewEventId: b.reviewEventId } : {}) }
}

const punya = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)
const SUBJEK: Record<string, string> = { surgeon: 'Surgeon', anesthesiologist: 'Anaesthetist', facility: 'Hospital' }
const STATUS: Record<string, string> = {
  'not-recorded': 'has no recorded authority', 'outside-scope': 'is not authorised for this procedure',
  expired: 'authority does not cover this date', revoked: 'authority was revoked',
}
const LAIN: Record<string, string> = {
  'equipment-not-confirmed': 'Equipment is not confirmed', 'sterileInstruments-not-confirmed': 'Sterile instruments are not confirmed', 'postOpBed-not-confirmed': 'Post-operative bed is not confirmed',
  'emergency-reason-missing': 'The reason for going ahead is missing', 'ai-cannot-authorize': 'A person has to schedule this, not an AI',
}
/** Kode yang tidak dikenal ditampilkan apa adanya, bukan disembunyikan. */
export function reasonText(code: string): string {
  if (punya(LAIN, code)) return LAIN[code]
  const i = code.indexOf('-'), s = code.slice(0, i), st = code.slice(i + 1)
  return i > 0 && punya(SUBJEK, s) && punya(STATUS, st) ? `${SUBJEK[s]} ${STATUS[st]}` : code
}

const GALAT: Record<string, string> = {
  required_clinical_privileges_missing: 'Not scheduled: the required authority is not verified.',
  mandatory_surgical_resources_unavailable: 'Not scheduled: a required resource is not confirmed.',
  operating_room_conflict: 'Not scheduled: that operating room is already booked at this time.',
  surgical_personnel_conflict: 'Not scheduled: a team member is already booked at this time.',
  schedule_changed_since_proposal: 'Another case was booked in this room since the proposal. Create a new proposal so every displaced case is visible.',
  proposal_already_confirmed: 'This proposal was already confirmed.',
  override_not_recorded: 'Not scheduled: only a doctor on this patient’s care team can record the emergency reason.',
  mandatory_preop_safety_checks_incomplete: 'Not ready: a check is missing, or WHO Sign-In has not been recorded.',
  surgical_case_not_awaiting_readiness: 'This case is no longer waiting for a readiness check.',
  self_grant_not_allowed: 'You cannot record authority for your own account.',
  registration_not_verified: 'This doctor’s registration (STR) is not verified yet.',
  evidence_required: 'Some required details are missing.',
}
export const surgeryErrorText = (code: string): string => (punya(GALAT, code) ? GALAT[code] : `Not saved (${code}).`)

export interface AuthorityRow { id: string; organizationId: string; kind: string; subjectId: string; procedures: 'all' | string[]; documentRef: string; decidedBy: string; expiresAt: string; revoked: { reason: string } | null }
/** null = jawaban server tidak bisa dibaca; pemanggil tidak boleh menampilkannya sebagai daftar kosong. */
export function parseAuthorities(x: unknown): AuthorityRow[] | null {
  const a = (x as { authorities?: unknown } | null)?.authorities
  if (!Array.isArray(a)) return null
  const teks = (r: Record<string, unknown>, ks: string[]) => ks.every((k) => typeof r[k] === 'string')
  return a.every((r) => r && typeof r === 'object' && teks(r, ['id', 'organizationId', 'kind', 'subjectId', 'documentRef', 'decidedBy', 'expiresAt']) && (r.procedures === 'all' || Array.isArray(r.procedures))) ? a as AuthorityRow[] : null
}
export const authorityState = (r: Pick<AuthorityRow, 'revoked' | 'expiresAt'>, now: number): 'Revoked' | 'Expired' | 'On record' => (r.revoked ? 'Revoked' : Date.parse(r.expiresAt) > now ? 'On record' : 'Expired')

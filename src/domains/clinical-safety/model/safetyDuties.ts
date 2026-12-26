// Kewajiban keselamatan yang masih terbuka. Murni: tanpa React/fetch. Server (server/src/modules/clinicalSafety)
// adalah otoritas; modul ini hanya membaca kontraknya dan menyusun isian, tidak menilai pasien.
export const DISPOSITION_QUESTIONS = [
  { id: 'emergency', label: 'Is this an emergency right now?' },
  { id: 'referralIndicated', label: 'Does the patient need a referral?' },
  { id: 'withinCompetency', label: 'Is this within your own competency?' },
  { id: 'withinFacilityCapability', label: 'Can this facility manage it?' },
  { id: 'dangerousUncertainty', label: 'Is a dangerous cause still possible?' },
  { id: 'monitoringAvailable', label: 'Is the monitoring the patient needs available?' },
] as const
export type DispositionQuestionId = (typeof DISPOSITION_QUESTIONS)[number]['id']
export type Answer = 'yes' | 'no' | 'unknown'

export const LEVEL_LABEL = ['Routine', 'Closer monitoring', 'Consultation needed', 'Referral needed', 'Emergency'] as const
export const OUTCOMES = [
  { id: 'treated-here', label: 'Treated here' },
  { id: 'referred-and-handed-over', label: 'Referred and handed over' },
  { id: 'transferred-emergency', label: 'Emergency transfer completed' },
  { id: 'patient-refused-with-plan', label: 'Patient refused, other plan agreed' },
  { id: 'no-longer-present', label: 'Problem no longer present' },
  { id: 'patient-died', label: 'Patient died' },
] as const

// Target frontend ES2021: Object.hasOwn belum ada di lib-nya.
const punya = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)

const REASON_LABEL: Record<string, string> = {
  'safety-event-open': 'Nobody has taken this on yet',
  'safety-event-unresolved': 'Taken on, outcome not recorded',
  'dismissal-needs-second-clinician': 'Set aside, needs a second clinician',
  'referral-not-handed-over': 'Referral not handed over yet',
  'referral-open': 'Referral still open',
  'referral-declined': 'The receiving hospital declined',
  'receiving-facility-unavailable': 'The receiving hospital is not available',
  'patient-refused-no-plan': 'Patient refused, no other plan recorded',
  'capacity-assessment-pending': 'Decision capacity still to be assessed',
  'awaiting-specialist-answer': 'Waiting for the specialist answer',
  'critical-result-not-acted-on': 'Critical result without a recorded action',
  'result-not-reviewed': 'Result not reviewed',
  'result-not-closed': 'Result not closed',
  'record-integrity': 'This record failed its integrity check',
}
export const reasonLabel = (r: string): string => (punya(REASON_LABEL, r) ? REASON_LABEL[r] : 'Unresolved item')

export interface Duty { kind: string; id: string; reason: string; blocking: boolean; label: string; status: string; ownerId: string | null; dueAt: string | null; overdue: boolean }
export interface SafetyEventRow { id: string; patientId: string; status: string; level: number; findings: string; requiredResponse: string; ownerId: string | null; dueAt: string | null; overdue: boolean; missing: string[]; dismissedBy: string | null; raisedBy: string; source: string }
export interface Clinician { id: string; name: string }

const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0
const optStr = (x: unknown): string | null => (str(x) ? x : null)

/** Fail closed: bentuk yang tidak dikenal menjadi null, bukan "tidak ada kewajiban". */
export function parseDuties(raw: unknown): { duties: Duty[]; clinicians: Clinician[] } | null {
  if (!obj(raw) || !Array.isArray(raw.obligations) || !Array.isArray(raw.clinicians)) return null
  const duties: Duty[] = []
  for (const o of raw.obligations) {
    if (!obj(o) || !str(o.id) || !str(o.kind) || !str(o.reason) || typeof o.blocking !== 'boolean' || !str(o.label) || !str(o.status)) return null
    duties.push({ kind: o.kind, id: o.id, reason: o.reason, blocking: o.blocking, label: o.label, status: o.status, ownerId: optStr(o.ownerId), dueAt: optStr(o.dueAt), overdue: o.overdue === true })
  }
  const clinicians = raw.clinicians.filter((c): c is Record<string, unknown> => obj(c) && str(c.id)).map((c) => ({ id: String(c.id), name: str(c.name) ? c.name : 'Clinician' }))
  return { duties, clinicians }
}

export function parseSafetyEvents(raw: unknown): SafetyEventRow[] | null {
  if (!obj(raw) || !Array.isArray(raw.events)) return null
  const out: SafetyEventRow[] = []
  for (const e of raw.events) {
    if (!obj(e) || !str(e.id) || !str(e.patientId) || !str(e.status) || typeof e.level !== 'number' || !LEVEL_LABEL[e.level] || !str(e.findings) || !str(e.requiredResponse) || !str(e.raisedBy) || !str(e.source)) return null
    out.push({
      id: e.id, patientId: e.patientId, status: e.status, level: e.level, findings: e.findings, requiredResponse: e.requiredResponse, raisedBy: e.raisedBy, source: e.source,
      ownerId: obj(e.owner) ? optStr(e.owner.id) : null, dueAt: obj(e.due) ? optStr(e.due.at) : null, overdue: e.overdue === true,
      missing: Array.isArray(e.missing) ? e.missing.filter(str) : [], dismissedBy: obj(e.dismissal) ? optStr(e.dismissal.by) : null,
    })
  }
  return out
}

export interface ConcernDraft { patientId: string; findings: string; rationale: string; requiredResponse: string; answers: Record<DispositionQuestionId, Answer> }
const NOT_SURE = Object.fromEntries(DISPOSITION_QUESTIONS.map((q) => [q.id, 'unknown'])) as Record<DispositionQuestionId, Answer>
export const EMPTY_CONCERN: ConcernDraft = { patientId: '', findings: '', rationale: '', requiredResponse: '', answers: NOT_SURE }

/** Laporan staf; null = masih ada yang kosong. Tingkatnya dihitung server dari jawaban, bukan dipilih di sini. */
export function buildConcern(d: ConcernDraft): Record<string, unknown> | null {
  const [findings, rationale, requiredResponse] = [d.findings, d.rationale, d.requiredResponse].map((x) => x.trim())
  return d.patientId && findings && rationale && requiredResponse ? { patientId: d.patientId, findings, rationale, requiredResponse, disposition: d.answers } : null
}

/** "Dikirim" bukan "dibaca". Bila tidak ada yang bisa dipanggil, atau jawabannya tidak terbaca, pelapor harus menghubungi sendiri. */
export function concernSavedText(raw: unknown): { alert: boolean; text: string } {
  const n = obj(raw) ? raw.alerted : undefined
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return { alert: true, text: 'Saved, but it is not known whether anyone was called. Call a clinician yourself.' }
  if (n === 0) return { alert: true, text: 'Saved, but no clinician is on this patient’s care team, so nobody was called. Call a clinician yourself.' }
  return { alert: false, text: `Saved. An in-app alert went to ${n} clinician${n === 1 ? '' : 's'}. They may not have seen it yet, so call if it cannot wait.` }
}

/** Keadaan laporan bagi pelapor. "Dilihat" tidak pernah ditulis sebagai "ditangani". */
export function concernStatusText(e: Pick<SafetyEventRow, 'status' | 'ownerId'>): string {
  switch (e.status) {
    case 'open': return e.ownerId ? 'Given to a clinician, not confirmed yet.' : 'Nobody has taken this on yet.'
    case 'acknowledged': return e.ownerId ? 'A clinician has seen it. No action is recorded yet.' : 'Seen, but no clinician has taken it on.'
    case 'acting': return 'A clinician is acting on it.'
    case 'dismissed': return 'A clinician set it aside. If you are still worried, report it again.'
    default: return 'Status not known. Ask a clinician.'
  }
}

export interface CloseForm { followUp: string; responsibleId: string; rationale: string; evidence: string; alternativePlan: string }
export const EMPTY_CLOSE_FORM: CloseForm = { followUp: '', responsibleId: '', rationale: '', evidence: '', alternativePlan: '' }
export interface CloseBody { carryForward?: { ids: string[]; responsibleId: string; followUp: string }; override?: { ids: string[]; rationale: string; evidence: string; alternativePlan: string } }

/** Isian penutupan kunjungan. `missing` = yang masih harus diisi klinisi; tidak ada yang diisikan otomatis. */
export function buildCloseBody(duties: readonly Duty[], f: CloseForm): { body: CloseBody; missing: (keyof CloseForm)[] } {
  const blocking = duties.filter((d) => d.blocking).map((d) => d.id), carried = duties.filter((d) => !d.blocking).map((d) => d.id)
  const need: (keyof CloseForm)[] = [...(blocking.length ? ['rationale', 'evidence', 'alternativePlan'] as const : []), ...(carried.length ? ['followUp', 'responsibleId'] as const : [])]
  const t = (k: keyof CloseForm) => f[k].trim()
  return {
    missing: need.filter((k) => !t(k)),
    body: {
      ...(carried.length ? { carryForward: { ids: carried, responsibleId: t('responsibleId'), followUp: t('followUp') } } : {}),
      ...(blocking.length ? { override: { ids: blocking, rationale: t('rationale'), evidence: t('evidence'), alternativePlan: t('alternativePlan') } } : {}),
    },
  }
}

const ERROR_TEXT: Record<string, string> = {
  unresolved_safety_obligations: 'This patient has unresolved safety items. Resolve them, or record why the encounter closes anyway.',
  carry_forward_required: 'Say who follows up the open items before closing.',
  override_not_recorded: 'The reason could not be recorded, so the encounter stays open.',
  'level-below-policy': 'Your answers call for a higher level.',
  'second-clinician-required': 'A different clinician has to do this step.',
  'owner-not-in-care-team': 'Choose a clinician on this patient’s care team.',
  'stale-status': 'Someone changed this item. The list was refreshed.',
  'not-allowed-step': 'Someone changed this item. The list was refreshed.',
  'evidence-required': 'Some required details are missing. Handover needs a completed referral record.',
  'role-not-permitted': 'Your role cannot do this step.',
  'trail-corrupt': 'This record failed its integrity check and is locked.',
  'not-signed': 'Sign and save this record on the server before closing it.',
}
export const safetyErrorText = (code: string): string => (punya(ERROR_TEXT, code) ? ERROR_TEXT[code] : 'The server did not accept this. Nothing was changed.')

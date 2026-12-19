// Visual Consultation — the first institutional product (constitution art. 85).
//
// Flow: a verified clinician picks a cardiovascular condition, writes or edits
// the patient explanation (Indonesian), lists the medicines and procedures to
// explain, and APPROVES it. Only an approved session gets a share link that a
// patient opens without an account (QR on the clinician's screen). The patient
// answers teach-back questions in their own words; the clinician reviews them.
//
// Safety rules enforced here, not in the UI:
//   - MD gate: nothing is shareable until its own clinician approves it; an
//     approved session is frozen (edits need a new session).
//   - Non-PHI link: the session never stores a patient identity, and the
//     shared text is refused if it looks like it carries one (email, phone or
//     ID-length digit runs). The link shows only education text.
//   - No clinical claims come from this file: the catalog holds labels and
//     generic teach-back questions only; every explanation is the clinician's.
//   - Links expire and can be revoked; patient answers are size- and count-capped.
//
// Pure functions (no I/O, `now` and randomness injected) so they test offline.

export type ConditionId =
  | 'hypertension'
  | 'coronary_artery_disease'
  | 'acute_coronary_syndrome'
  | 'heart_failure'
  | 'atrial_fibrillation'
  | 'valvular_heart_disease'

export interface CatalogCondition {
  id: ConditionId
  organKey: 'heart'
  labelId: string
  labelEn: string
  /** Common procedures a clinician may choose to explain (names only, no claims). */
  procedures: string[]
}

/** Cardiology first, per the owner's commercial override (2026-12-18). Labels only. */
export const CARDIO_CATALOG: readonly CatalogCondition[] = Object.freeze([
  { id: 'hypertension', organKey: 'heart', labelId: 'Hipertensi', labelEn: 'Hypertension', procedures: ['Pengukuran tekanan darah di rumah', 'EKG', 'Ekokardiografi'] },
  { id: 'coronary_artery_disease', organKey: 'heart', labelId: 'Penyakit jantung koroner', labelEn: 'Coronary artery disease', procedures: ['Treadmill test', 'Angiografi koroner', 'PCI (pemasangan stent)', 'CABG (bedah pintas koroner)'] },
  { id: 'acute_coronary_syndrome', organKey: 'heart', labelId: 'Sindrom koroner akut', labelEn: 'Acute coronary syndrome', procedures: ['EKG', 'Pemeriksaan troponin', 'Angiografi koroner', 'PCI (pemasangan stent)'] },
  { id: 'heart_failure', organKey: 'heart', labelId: 'Gagal jantung', labelEn: 'Heart failure', procedures: ['Ekokardiografi', 'Pemeriksaan NT-proBNP', 'Pemantauan berat badan harian'] },
  { id: 'atrial_fibrillation', organKey: 'heart', labelId: 'Fibrilasi atrium', labelEn: 'Atrial fibrillation', procedures: ['EKG', 'Holter monitor', 'Kardioversi', 'Ablasi kateter'] },
  { id: 'valvular_heart_disease', organKey: 'heart', labelId: 'Penyakit katup jantung', labelEn: 'Valvular heart disease', procedures: ['Ekokardiografi', 'Penggantian katup (bedah atau TAVI)'] },
])

/** Generic teach-back questions (Indonesian); the same three for every condition. */
export const TEACH_BACK_PROMPTS: readonly { id: string; prompt: string }[] = Object.freeze([
  { id: 'problem', prompt: 'Dengan kata-kata Anda sendiri, apa yang terjadi pada jantung Anda?' },
  { id: 'medicine', prompt: 'Obat apa yang Anda minum, dan apa gunanya?' },
  { id: 'safety', prompt: 'Keadaan apa yang membuat Anda harus segera ke IGD atau menghubungi dokter?' },
])

export const LIMITS = Object.freeze({
  summaryChars: 4000,
  itemChars: 300,
  items: 12,
  answerChars: 1000,
  responses: 20,
  linkDays: 30,
})

export type SessionStatus = 'draft' | 'approved' | 'revoked'

export interface MedicationNote { name: string; mechanism: string }

export interface TeachBackResponse {
  id: string
  at: string
  answers: { promptId: string; text: string }[]
  review?: { at: string; understood: boolean; note?: string }
}

export interface VisualConsultSession {
  id: string
  clinicianId: string
  clinicianName: string
  conditionId: ConditionId
  organKey: 'heart'
  language: 'id'
  summary: string
  medications: MedicationNote[]
  procedures: string[]
  status: SessionStatus
  createdAt: string
  approvedAt?: string
  revokedAt?: string
  shareToken?: string
  expiresAt?: string
  responses: TeachBackResponse[]
}

// Email, phone numbers (8+ digits, optional +62/0 and separators) and NIK-length runs.
const PHI_PATTERNS: readonly RegExp[] = [
  /[^\s@]+@[^\s@]+\.[^\s@]+/,
  /(?:\+?62|0)[\s-]?\d(?:[\s-]?\d){7,}/,
  /\d{10,}/,
]

/** True when a text looks like it carries a personal identifier. */
export function looksLikePhi(text: string): boolean {
  return PHI_PATTERNS.some((re) => re.test(text))
}

function cleanText(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined
  const t = v.replace(/\s+\n/g, '\n').trim()
  return t && t.length <= max ? t : undefined
}

export type DraftResult =
  | { ok: true; draft: Pick<VisualConsultSession, 'conditionId' | 'organKey' | 'language' | 'summary' | 'medications' | 'procedures'> }
  | { ok: false; error: 'unknown_condition' | 'invalid_summary' | 'invalid_medications' | 'invalid_procedures' | 'identifier_in_text' }

/** Validate a clinician's draft. Refuses, never trims silently, so nothing shared differs from what they wrote. */
export function validateDraft(body: unknown): DraftResult {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const condition = CARDIO_CATALOG.find((c) => c.id === b.conditionId)
  if (!condition) return { ok: false, error: 'unknown_condition' }
  const summary = cleanText(b.summary, LIMITS.summaryChars)
  if (!summary) return { ok: false, error: 'invalid_summary' }

  const rawMeds = b.medications ?? []
  if (!Array.isArray(rawMeds) || rawMeds.length > LIMITS.items) return { ok: false, error: 'invalid_medications' }
  const medications: MedicationNote[] = []
  for (const m of rawMeds) {
    const r = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>
    const name = cleanText(r.name, LIMITS.itemChars)
    const mechanism = cleanText(r.mechanism, LIMITS.itemChars)
    if (!name || !mechanism) return { ok: false, error: 'invalid_medications' }
    medications.push({ name, mechanism })
  }

  const rawProc = b.procedures ?? []
  if (!Array.isArray(rawProc) || rawProc.length > LIMITS.items) return { ok: false, error: 'invalid_procedures' }
  const procedures: string[] = []
  for (const p of rawProc) {
    const t = cleanText(p, LIMITS.itemChars)
    if (!t) return { ok: false, error: 'invalid_procedures' }
    procedures.push(t)
  }

  const allText = [summary, ...medications.flatMap((m) => [m.name, m.mechanism]), ...procedures].join('\n')
  if (looksLikePhi(allText)) return { ok: false, error: 'identifier_in_text' }
  return { ok: true, draft: { conditionId: condition.id, organKey: 'heart', language: 'id', summary, medications, procedures } }
}

/** Approve: only the session's own clinician, only from draft. Returns the frozen session with its link token. */
export function approveSession(
  s: VisualConsultSession,
  clinicianId: string,
  now: Date,
  token: string,
): { ok: true; session: VisualConsultSession } | { ok: false; status: 403 | 409; error: 'not_your_session' | 'not_a_draft' } {
  if (s.clinicianId !== clinicianId) return { ok: false, status: 403, error: 'not_your_session' }
  if (s.status !== 'draft') return { ok: false, status: 409, error: 'not_a_draft' }
  return {
    ok: true,
    session: {
      ...s,
      status: 'approved',
      approvedAt: now.toISOString(),
      shareToken: token,
      expiresAt: new Date(now.getTime() + LIMITS.linkDays * 86_400_000).toISOString(),
    },
  }
}

/** The link resolves only for an approved, unexpired, unrevoked session. */
export function isShareable(s: VisualConsultSession | undefined, now: Date): s is VisualConsultSession {
  return !!s && s.status === 'approved' && !!s.expiresAt && Date.parse(s.expiresAt) > now.getTime()
}

/** What a patient sees through the link: education only, no ids, no responses, no clinician contact. */
export function publicView(s: VisualConsultSession) {
  const c = CARDIO_CATALOG.find((x) => x.id === s.conditionId)!
  return {
    condition: { id: c.id, label: c.labelId, organKey: c.organKey },
    summary: s.summary,
    medications: s.medications,
    procedures: s.procedures,
    teachBack: TEACH_BACK_PROMPTS,
    approvedBy: s.clinicianName,
    approvedAt: s.approvedAt,
    expiresAt: s.expiresAt,
    notice: 'Materi edukasi yang disetujui dokter Anda. Bukan pengganti konsultasi; hubungi layanan darurat bila keadaan memburuk.',
  }
}

export type AnswerResult =
  | { ok: true; response: Omit<TeachBackResponse, 'id'> }
  | { ok: false; status: 400 | 429; error: 'invalid_answers' | 'response_limit_reached' }

/** Validate a patient's teach-back answers. Every prompt answered once, capped length, capped count per session. */
export function validateAnswers(body: unknown, existing: number, now: Date): AnswerResult {
  if (existing >= LIMITS.responses) return { ok: false, status: 429, error: 'response_limit_reached' }
  const raw = (body && typeof body === 'object' ? (body as Record<string, unknown>).answers : undefined)
  if (!Array.isArray(raw) || raw.length !== TEACH_BACK_PROMPTS.length) return { ok: false, status: 400, error: 'invalid_answers' }
  const answers: { promptId: string; text: string }[] = []
  for (const p of TEACH_BACK_PROMPTS) {
    const a = raw.find((x) => x && typeof x === 'object' && (x as Record<string, unknown>).promptId === p.id) as Record<string, unknown> | undefined
    const text = cleanText(a?.text, LIMITS.answerChars)
    if (!text) return { ok: false, status: 400, error: 'invalid_answers' }
    answers.push({ promptId: p.id, text })
  }
  return { ok: true, response: { at: now.toISOString(), answers } }
}

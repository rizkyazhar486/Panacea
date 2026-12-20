// Visual Consultation — the first institutional product (constitution art. 85).
//
// Flow: a verified clinician picks an organ on the shared twin (any system;
// cardiology is one case), names the condition, writes or edits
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

/**
 * Whole body, not one system (owner, 2026-12-19): every organ that the shared
 * twin and the Organ Clinical Panel already know (src/lib/organClinical.ts PETA).
 * Labels and the SKDI system only; the condition itself is the clinician's words.
 */
export interface CatalogOrgan {
  organKey: string
  labelId: string
  system: string
}

export const ORGAN_CATALOG: readonly CatalogOrgan[] = Object.freeze([
  { organKey: 'heart', labelId: 'Jantung', system: 'Kardiovaskular' },
  { organKey: 'lungs', labelId: 'Paru', system: 'Respirasi' },
  { organKey: 'larynx', labelId: 'Laring dan faring', system: 'Respirasi' },
  { organKey: 'external-nose', labelId: 'Hidung dan sinus', system: 'Indera' },
  { organKey: 'liver', labelId: 'Hati', system: 'Gastrointestinal & Hepatobilier' },
  { organKey: 'gallbladder', labelId: 'Kandung empedu', system: 'Gastrointestinal & Hepatobilier' },
  { organKey: 'stomach', labelId: 'Lambung dan esofagus', system: 'Gastrointestinal & Hepatobilier' },
  { organKey: 'small-intestine', labelId: 'Usus halus', system: 'Gastrointestinal & Hepatobilier' },
  { organKey: 'large-intestine', labelId: 'Usus besar', system: 'Gastrointestinal & Hepatobilier' },
  { organKey: 'pancreas', labelId: 'Pankreas', system: 'Endokrin & Metabolik' },
  { organKey: 'thyroid', labelId: 'Tiroid', system: 'Endokrin & Metabolik' },
  { organKey: 'adrenal', labelId: 'Kelenjar adrenal', system: 'Endokrin & Metabolik' },
  { organKey: 'pituitary', labelId: 'Hipofisis', system: 'Endokrin & Metabolik' },
  { organKey: 'kidneys', labelId: 'Ginjal', system: 'Ginjal & Saluran Kemih' },
  { organKey: 'bladder', labelId: 'Kandung kemih', system: 'Ginjal & Saluran Kemih' },
  { organKey: 'prostate', labelId: 'Prostat', system: 'Ginjal & Saluran Kemih' },
  { organKey: 'breast', labelId: 'Payudara', system: 'Reproduksi & Obstetri' },
  { organKey: 'testis', labelId: 'Testis', system: 'Reproduksi & Obstetri' },
  { organKey: 'spleen', labelId: 'Limpa', system: 'Hematologi & Imunologi' },
  { organKey: 'lymph-nodes', labelId: 'Kelenjar getah bening', system: 'Hematologi & Imunologi' },
  { organKey: 'brain', labelId: 'Otak', system: 'Saraf (Neurologi)' },
  { organKey: 'spinal-cord', labelId: 'Sumsum tulang belakang dan saraf tepi', system: 'Saraf (Neurologi)' },
  { organKey: 'eye', labelId: 'Mata', system: 'Indera' },
  { organKey: 'ear', labelId: 'Telinga', system: 'Indera' },
  { organKey: 'skin', labelId: 'Kulit', system: 'Integumen' },
  { organKey: 'skeleton', labelId: 'Tulang', system: 'Muskuloskeletal' },
  { organKey: 'joints', labelId: 'Sendi', system: 'Muskuloskeletal' },
  { organKey: 'muscles', labelId: 'Otot dan tendon', system: 'Muskuloskeletal' },
  { organKey: 'blood-vessels', labelId: 'Pembuluh darah (arteri dan vena)', system: 'Kardiovaskular' },
  { organKey: 'uterus', labelId: 'Rahim dan leher rahim', system: 'Reproduksi & Obstetri' },
  { organKey: 'ovary', labelId: 'Ovarium dan saluran telur', system: 'Reproduksi & Obstetri' },
])

/** Generic teach-back questions (Indonesian); the same three for every organ and condition. */
export const TEACH_BACK_PROMPTS: readonly { id: string; prompt: string }[] = Object.freeze([
  { id: 'problem', prompt: 'Dengan kata-kata Anda sendiri, apa yang terjadi pada tubuh Anda?' },
  { id: 'medicine', prompt: 'Obat apa yang Anda minum, dan apa gunanya?' },
  { id: 'safety', prompt: 'Keadaan apa yang membuat Anda harus segera ke IGD atau menghubungi dokter?' },
])

export const LIMITS = Object.freeze({
  conditionChars: 120,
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
  organKey: string
  /** The clinician's own name for the condition, e.g. "Gagal jantung". */
  condition: string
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
  | { ok: true; draft: Pick<VisualConsultSession, 'organKey' | 'condition' | 'language' | 'summary' | 'medications' | 'procedures'> }
  | { ok: false; error: 'unknown_organ' | 'invalid_condition' | 'invalid_summary' | 'invalid_medications' | 'invalid_procedures' | 'identifier_in_text' }

/** Validate a clinician's draft. Refuses, never trims silently, so nothing shared differs from what they wrote. */
export function validateDraft(body: unknown): DraftResult {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const organ = ORGAN_CATALOG.find((o) => o.organKey === b.organKey)
  if (!organ) return { ok: false, error: 'unknown_organ' }
  const condition = cleanText(b.condition, LIMITS.conditionChars)
  if (!condition || condition.includes('\n')) return { ok: false, error: 'invalid_condition' }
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

  const allText = [condition, summary, ...medications.flatMap((m) => [m.name, m.mechanism]), ...procedures].join('\n')
  if (looksLikePhi(allText)) return { ok: false, error: 'identifier_in_text' }
  return { ok: true, draft: { organKey: organ.organKey, condition, language: 'id', summary, medications, procedures } }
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
  // Read persisted status together with the approval record. A stale status
  // must never override a recorded revocation or extend the original window.
  if (!s || s.status !== 'approved' || s.revokedAt !== undefined ||
      !s.shareToken || !s.approvedAt || !s.expiresAt) return false
  const approved = Date.parse(s.approvedAt)
  const expires = Date.parse(s.expiresAt)
  return Date.parse(s.createdAt) <= approved && approved <= now.getTime() &&
    now.getTime() < expires && expires <= approved + LIMITS.linkDays * 86_400_000
}

/** What a patient sees through the link: education only, no ids, no responses, no clinician contact. */
export function publicView(s: VisualConsultSession) {
  const organ = ORGAN_CATALOG.find((o) => o.organKey === s.organKey)
  return {
    condition: s.condition,
    organ: { key: s.organKey, label: organ?.labelId ?? s.organKey, system: organ?.system ?? null },
    summary: s.summary,
    medications: s.medications.map(({ name, mechanism }) => ({ name, mechanism })),
    procedures: s.procedures,
    teachBack: TEACH_BACK_PROMPTS,
    // A profile's display name can be its login email or phone. Attribution
    // by account remains in the clinician's private record and audit.
    approvedBy: 'Dokter yang menyetujui materi',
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
    if (!text || looksLikePhi(text)) return { ok: false, status: 400, error: 'invalid_answers' }
    answers.push({ promptId: p.id, text })
  }
  return { ok: true, response: { at: now.toISOString(), answers } }
}

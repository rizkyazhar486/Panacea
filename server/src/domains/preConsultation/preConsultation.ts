// Pre-consultation intake — stage 1 of the four-stage hospital companion.
//
// Flow: a verified clinician opens an intake for an upcoming visit. The link
// (QR on the clinic's screen, or sent by the clinic's own channel) is opened by
// the patient with no account, before the consultation. The patient answers in
// their own words why they came, what they think it is, what worries them and
// what they hope for. The clinician reads it when the consultation starts, with
// the patient's wording preserved exactly.
//
// This closes the loop that stages 3 and 4 already have: the explanation the
// clinician approves (domains/visualConsult) and the teach-back the patient
// answers. Stage 1 is the other end — what the patient brought in.
//
// Safety rules enforced here, not in the UI:
//   - Non-PHI link: no patient identity is stored, and an answer is REFUSED
//     (never silently trimmed) if it looks like it carries an email, a phone
//     number or an ID-length digit run. The clinic already knows who its
//     patient is; this link must not become a second copy of that.
//   - The patient's words are never rewritten. Red flags are detected by
//     matching, and what is matched is reported alongside the verbatim text,
//     never in place of it.
//   - No triage decision is made here. A matched red flag raises a notice for
//     the clinician and tells the patient to seek care now; it does not
//     diagnose, rank or route, and it never says the patient is safe.
//   - One submission per intake, so what the clinician reads is what the
//     patient sent. A second attempt is refused rather than overwriting.
//   - Links expire and can be revoked; every field is size-capped.
//
// Pure functions (no I/O, `now` and randomness injected) so they test offline.

export const LIMITS = Object.freeze({
  reasonChars: 1000,
  fieldChars: 600,
  listItems: 6,
  listItemChars: 160,
  noteChars: 300,
  linkDays: 14,
})

export type IntakeStatus = 'open' | 'submitted' | 'revoked'

/**
 * The questions the patient answers, in Indonesian. Generic by design: they ask
 * the patient to describe their own visit, and carry no condition, no diagnosis
 * and no clinical suggestion of any kind.
 */
export const INTAKE_PROMPTS: readonly { id: IntakeField; prompt: string }[] = Object.freeze([
  { id: 'reason', prompt: 'Apa yang membuat Anda datang hari ini? Ceritakan dengan kata-kata Anda sendiri.' },
  { id: 'ideas', prompt: 'Menurut Anda sendiri, kira-kira apa penyebabnya?' },
  { id: 'concerns', prompt: 'Apa yang paling Anda khawatirkan tentang keluhan ini?' },
  { id: 'expectations', prompt: 'Apa yang Anda harapkan dari kunjungan hari ini?' },
  { id: 'functionalImpact', prompt: 'Kegiatan sehari-hari apa yang jadi terganggu?' },
])

export type IntakeField = 'reason' | 'ideas' | 'concerns' | 'expectations' | 'functionalImpact'

/**
 * Phrases that mean "be seen now", in the words a patient would actually use.
 * This is the one list in the product: the clinician's view renders the
 * clinical brief from these same matches, so there is never a second list that
 * can drift from this one.
 *
 * It is deliberately a small list of unambiguous phrases. It is a prompt to
 * look, not a triage score, and a quiet intake means nothing was matched —
 * never that the patient is well.
 */
export const RED_FLAG_PHRASES: readonly { phrase: string; label: string }[] = Object.freeze([
  { phrase: 'nyeri dada', label: 'Nyeri dada' },
  { phrase: 'dada terasa ditekan', label: 'Nyeri dada' },
  { phrase: 'sesak napas', label: 'Sesak napas' },
  { phrase: 'sesak nafas', label: 'Sesak napas' },
  { phrase: 'tidak bisa bernapas', label: 'Sesak napas' },
  { phrase: 'pingsan', label: 'Pingsan' },
  { phrase: 'tidak sadar', label: 'Penurunan kesadaran' },
  { phrase: 'kejang', label: 'Kejang' },
  { phrase: 'lumpuh', label: 'Kelemahan mendadak' },
  { phrase: 'bicara pelo', label: 'Bicara pelo' },
  { phrase: 'muntah darah', label: 'Muntah darah' },
  { phrase: 'batuk darah', label: 'Batuk darah' },
  { phrase: 'berak darah', label: 'Perdarahan saluran cerna' },
  { phrase: 'bab hitam', label: 'Perdarahan saluran cerna' },
  { phrase: 'perdarahan hebat', label: 'Perdarahan hebat' },
  { phrase: 'nyeri kepala hebat', label: 'Nyeri kepala hebat mendadak' },
  { phrase: 'tidak bisa kencing', label: 'Retensi urin' },
  { phrase: 'ingin mengakhiri hidup', label: 'Pikiran mengakhiri hidup' },
  { phrase: 'ingin bunuh diri', label: 'Pikiran mengakhiri hidup' },
])

/** What the patient is told the moment a red-flag phrase is matched. */
export const URGENT_NOTICE =
  'Dari yang Anda tulis, ada keluhan yang tidak boleh menunggu jadwal. Jangan tunggu kunjungan ini: hubungi fasilitas kesehatan terdekat atau IGD sekarang. Jawaban Anda tetap tersimpan untuk dokter.'

export interface IntakeAnswers {
  readonly reason: string
  readonly ideas?: string
  readonly concerns?: string
  readonly expectations?: string
  readonly functionalImpact?: string
  readonly barriers?: readonly string[]
  readonly dailyLifeGoals?: readonly string[]
}

export interface IntakeSubmission {
  at: string
  answers: IntakeAnswers
  /** Labels matched in the patient's own words, de-duplicated, order preserved. */
  redFlags: string[]
  /** How many of the five prompts the patient answered, for the clinician only. */
  answeredPrompts: number
}

export interface PreConsultationIntake {
  id: string
  clinicianId: string
  clinicianName: string
  /** The clinic's own short label for the visit, e.g. "Poli jantung, Senin pagi". No patient identity. */
  visitLabel: string
  language: 'id'
  /** Optional note the clinician wants the patient to read above the questions. */
  clinicianNote?: string
  status: IntakeStatus
  createdAt: string
  shareToken: string
  expiresAt: string
  revokedAt?: string
  submission?: IntakeSubmission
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

function cleanList(v: unknown): string[] | undefined {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > LIMITS.listItems) return undefined
  const out: string[] = []
  for (const item of v) {
    const t = cleanText(item, LIMITS.listItemChars)
    if (!t) return undefined
    out.push(t)
  }
  return out
}

export type DraftResult =
  | { ok: true; draft: Pick<PreConsultationIntake, 'visitLabel' | 'language' | 'clinicianNote'> }
  | { ok: false; error: 'invalid_visit_label' | 'invalid_note' | 'identifier_in_text' }

/**
 * Validate a clinician opening an intake. The visit label is the clinic's own
 * scheduling words and must not name the patient, so it goes through the same
 * identifier guard as anything else on this link.
 */
export function validateDraft(body: unknown): DraftResult {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const visitLabel = cleanText(b.visitLabel, LIMITS.noteChars)
  if (!visitLabel) return { ok: false, error: 'invalid_visit_label' }
  const noteGiven = b.clinicianNote !== undefined && b.clinicianNote !== ''
  const clinicianNote = noteGiven ? cleanText(b.clinicianNote, LIMITS.noteChars) : undefined
  if (noteGiven && !clinicianNote) return { ok: false, error: 'invalid_note' }
  if (looksLikePhi(visitLabel) || (clinicianNote && looksLikePhi(clinicianNote))) {
    return { ok: false, error: 'identifier_in_text' }
  }
  return { ok: true, draft: { visitLabel, language: 'id', ...(clinicianNote ? { clinicianNote } : {}) } }
}

/** An intake a patient may still open: issued, not revoked, not expired, not answered. */
export function isOpenForPatient(i: PreConsultationIntake | undefined, now: Date): i is PreConsultationIntake {
  if (!i) return false
  if (i.status !== 'open') return false
  return new Date(i.expiresAt).getTime() > now.getTime()
}

/** What the patient's browser is allowed to see: the questions and the clinic's own note. Never another patient's words. */
export function publicView(i: PreConsultationIntake) {
  return {
    visitLabel: i.visitLabel,
    clinicianName: i.clinicianName,
    language: i.language,
    ...(i.clinicianNote ? { clinicianNote: i.clinicianNote } : {}),
    prompts: INTAKE_PROMPTS,
    limits: { fieldChars: LIMITS.fieldChars, reasonChars: LIMITS.reasonChars, listItems: LIMITS.listItems, listItemChars: LIMITS.listItemChars },
    expiresAt: i.expiresAt,
  }
}

/**
 * True when every word of `phrase` appears in `haystack` in that order, with at
 * most two other words between consecutive ones.
 *
 * Patients do not write a phrase the way a list spells it: "dada saya terasa
 * ditekan" carries the same meaning as "dada terasa ditekan". Plain substring
 * matching misses that, and loosening the phrases themselves ("terasa
 * ditekan") would match a stomach complaint as chest pain. A small window
 * keeps the phrase specific while letting ordinary wording through. Words are
 * matched whole, so "kejang" does not match inside a longer word.
 */
function phraseAppears(words: readonly string[], phrase: string): boolean {
  const want = phrase.split(' ')
  for (let start = 0; start <= words.length - want.length; start++) {
    if (words[start] !== want[0]) continue
    let at = start
    let matched = 1
    for (let w = 1; w < want.length; w++) {
      let found = -1
      for (let k = at + 1; k <= Math.min(at + 3, words.length - 1); k++) {
        if (words[k] === want[w]) { found = k; break }
      }
      if (found < 0) break
      at = found
      matched++
    }
    if (matched === want.length) return true
  }
  return false
}

/** Red-flag labels matched in the patient's own words, de-duplicated, first match first. */
export function scanRedFlags(answers: IntakeAnswers): string[] {
  const haystack = [
    answers.reason,
    answers.ideas ?? '',
    answers.concerns ?? '',
    answers.expectations ?? '',
    answers.functionalImpact ?? '',
    ...(answers.barriers ?? []),
    ...(answers.dailyLifeGoals ?? []),
  ].join(' \n ').toLowerCase()
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean)
  const found: string[] = []
  for (const { phrase, label } of RED_FLAG_PHRASES) {
    if (phraseAppears(words, phrase) && !found.includes(label)) found.push(label)
  }
  return found
}

export type AnswerResult =
  | { ok: true; submission: IntakeSubmission }
  | { ok: false; status: number; error: 'not_found_or_expired' | 'already_submitted' | 'reason_required' | 'field_too_long' | 'invalid_list' | 'identifier_in_text' }

/**
 * Validate the patient's one submission. Refuses rather than trimming, so what
 * the clinician reads is exactly what the patient wrote or nothing at all.
 */
export function validateAnswers(intake: PreConsultationIntake | undefined, body: unknown, now: Date): AnswerResult {
  // An intake already answered says so, so a patient who taps Send twice is
  // told their words arrived rather than that the link is gone. Every other
  // reason — revoked, expired, unknown token — is one answer, so the link
  // cannot be used to learn which intakes exist.
  if (intake?.status === 'submitted') return { ok: false, status: 409, error: 'already_submitted' }
  if (!isOpenForPatient(intake, now)) return { ok: false, status: 404, error: 'not_found_or_expired' }
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const reason = cleanText(b.reason, LIMITS.reasonChars)
  if (!reason) return { ok: false, status: 400, error: 'reason_required' }

  const optional: Record<string, string | undefined> = {}
  for (const key of ['ideas', 'concerns', 'expectations', 'functionalImpact'] as const) {
    if (b[key] === undefined || b[key] === '') continue
    const t = cleanText(b[key], LIMITS.fieldChars)
    if (!t) return { ok: false, status: 400, error: 'field_too_long' }
    optional[key] = t
  }
  const barriers = cleanList(b.barriers)
  const dailyLifeGoals = cleanList(b.dailyLifeGoals)
  if (!barriers || !dailyLifeGoals) return { ok: false, status: 400, error: 'invalid_list' }

  const everything = [reason, ...Object.values(optional), ...barriers, ...dailyLifeGoals].filter(Boolean) as string[]
  if (everything.some((t) => looksLikePhi(t))) return { ok: false, status: 400, error: 'identifier_in_text' }

  const answers: IntakeAnswers = {
    reason,
    ...optional,
    ...(barriers.length ? { barriers } : {}),
    ...(dailyLifeGoals.length ? { dailyLifeGoals } : {}),
  }
  const answeredPrompts = 1 + (['ideas', 'concerns', 'expectations', 'functionalImpact'] as const).filter((k) => optional[k]).length
  return {
    ok: true,
    submission: { at: now.toISOString(), answers, redFlags: scanRedFlags(answers), answeredPrompts },
  }
}

/** The intake as it stands once the patient has answered. */
export function withSubmission(intake: PreConsultationIntake, submission: IntakeSubmission): PreConsultationIntake {
  return { ...intake, status: 'submitted', submission }
}

/** Expiry for a link issued now. */
export function expiryFrom(now: Date): string {
  return new Date(now.getTime() + LIMITS.linkDays * 86_400_000).toISOString()
}

/**
 * Allergy check for medication orders.
 *
 * The recorded allergies come from the patient's own record on the server, never only from the
 * request, so a screen that forgets to send them cannot make the check pass. A missing allergy
 * record is treated as unknown, not as "no allergy": the doctor has to say what they asked.
 *
 * This compares names only. It does not know drug classes or cross-reactions, so whenever an
 * allergy is on record the doctor sees it and decides; the server does not call the order safe.
 * A medicine that is itself on the list stops the order until the treating doctor writes why this patient
 * should still have it. That reason stays on the order for whoever dispenses.
 */

/** What the ordering doctor states. There is no default. */
export type AllergyStatement = 'reviewed' | 'asked-none-known' | 'emergency-not-assessed' | 'doctor-override'

const STATEMENTS: readonly AllergyStatement[] = ['reviewed', 'asked-none-known', 'emergency-not-assessed', 'doctor-override']

export function parseAllergyStatement(raw: unknown): AllergyStatement | undefined {
  return STATEMENTS.find((s) => s === raw)
}

/** Kept on the order, so whoever dispenses can see what was known when it was written. */
export interface AllergyCheck {
  readonly known: readonly string[]
  readonly statement: AllergyStatement
  readonly note?: string
}

export type AllergyCheckResult =
  | { readonly ok: true; readonly check: AllergyCheck }
  | { readonly ok: false; readonly error: string; readonly known: readonly string[] }

const words = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** Trims, drops blanks and duplicates. A plain text is read as a comma list. */
export function cleanAllergies(raw: unknown): string[] {
  const seen = new Map<string, string>()
  for (const entry of Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []) {
    const text = typeof entry === 'string' ? entry.trim().slice(0, 200) : ''
    if (text && !seen.has(words(text))) seen.set(words(text), text)
  }
  return [...seen.values()]
}

/** True when one name contains the other as whole words ("amoxicillin" and "Amoxicillin 500 mg"). */
export function sameMedicineName(medication: string, allergy: string): boolean {
  const med = words(medication)
  const known = words(allergy)
  return med.trim() !== '' && known.trim() !== '' && (med.includes(known) || known.includes(med))
}

export function checkMedicationAllergy(input: {
  readonly medication: string
  readonly known: readonly string[]
  readonly statement?: AllergyStatement
  readonly note?: string
}): AllergyCheckResult {
  const known = cleanAllergies(input.known)
  const note = input.note?.trim().slice(0, 500)
  if (known.some((allergy) => sameMedicineName(input.medication, allergy))) {
    if (input.statement !== 'doctor-override') return { ok: false, error: 'medication_allergy_contraindication', known }
    return note
      ? { ok: true, check: { known, statement: 'doctor-override', note } }
      : { ok: false, error: 'override_reason_required', known }
  }
  if (known.length > 0) {
    return input.statement === 'reviewed'
      ? { ok: true, check: { known, statement: 'reviewed', note: note || undefined } }
      : { ok: false, error: 'allergy_review_required', known }
  }
  // Nothing recorded. "Reviewed" says nothing here, because there was nothing to review.
  if (input.statement === 'asked-none-known') {
    return { ok: true, check: { known, statement: 'asked-none-known', note: note || undefined } }
  }
  if (input.statement === 'emergency-not-assessed') {
    return note
      ? { ok: true, check: { known, statement: 'emergency-not-assessed', note } }
      : { ok: false, error: 'emergency_reason_required', known }
  }
  return { ok: false, error: 'allergy_status_unknown', known }
}

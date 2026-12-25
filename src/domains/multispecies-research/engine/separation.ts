// Keeps human clinical records and nonhuman research records apart, and keeps the lane read-only.

const HUMAN = /\bhomo\s+sapiens\b|\bhuman\b/i
/** Field names that only make sense for a patient or another identifiable person. */
const PERSON_FIELD = /^(patient|pasien|encounter|mrn|nik|medicalrecord|norekammedis|birthdate|tanggallahir|dateofbirth|fhir|practitioner|consent)/

export function assertNonhumanRecord(record: unknown, path = 'record'): void {
  if (typeof record === 'string') {
    if (HUMAN.test(record)) throw new Error(`${path}: human data does not belong in the multispecies lane`)
    return
  }
  if (record === null || typeof record !== 'object') return
  for (const [key, value] of Object.entries(record)) {
    if (PERSON_FIELD.test(key.toLowerCase().replace(/[^a-z]/g, ''))) throw new Error(`${path}.${key}: person field in a nonhuman record`)
    assertNonhumanRecord(value, `${path}.${key}`)
  }
}

export type ResearchAction = 'read-summary' | 'export-evidence' | 'read-site-position' | 'write' | 'link-clinical-record'

/** Deny by default. Only reading and exporting the public summary is open; the rest has no code path in this lane. */
export function researchAccess(action: ResearchAction): { readonly allowed: boolean; readonly reason: string } {
  if (action === 'read-summary' || action === 'export-evidence') return { allowed: true, reason: 'Public survey data without site positions.' }
  if (action === 'read-site-position') return { allowed: false, reason: 'Positions are left out because protected coral species were recorded there.' }
  if (action === 'link-clinical-record') return { allowed: false, reason: 'Human clinical records never join a nonhuman research record.' }
  return { allowed: false, reason: 'This lane is read-only.' }
}

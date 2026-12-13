// Fail-closed release gate for the antibiotic renal dosing CDS (#3302).
// See docs/governance/clinical-review/PR-3302-antibiotic-renal-dosing.md.
// The "synthetic" approval below is a TEST FIXTURE that proves the gate can open; it is not a real review.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import {
  ANTIMICROBIAL_RENAL_EVIDENCE_FILES,
  ANTIMICROBIAL_RENAL_EVIDENCE_SHA256,
  ANTIMICROBIAL_RENAL_EVIDENCE_VERSION,
  ANTIMICROBIAL_RENAL_LIFECYCLE,
  decideAntimicrobialRenalRelease,
  requestAntimicrobialRenalDosing,
} from '../../src/domains/clinical-operations/model/antimicrobialRenalReleaseGate.ts'
import { evaluatePantheonClinicalConsensus } from '../../src/domains/clinical-operations/model/pantheonClinicalConsensusEngine.ts'

const BOUNDARY = '\n--panacea-evidence-boundary--\n'
const evidenceSha256 = (files) => createHash('sha256').update(files.map((f) => readFileSync(f, 'utf8')).join(BOUNDARY)).digest('hex')

const patient = { patientId: 'synthetic-A', ageYears: 68, sex: 'MALE', weightKg: 72, serumCreatinineMgDl: 1.2, isHemodialysisDependent: false, isPeritonealDialysisDependent: false }
const order = (antibioticName, extra = {}) => ({ orderId: 'o1', antibioticName, requestedDoseMg: 1000, requestedDoseIntervalHours: 8, infectionSyndrome: 'INTRA_ABDOMINAL_SEPSIS', suspectedOrCulturedPathogen: 'EMPIRIC_COVERAGE_NO_ISOLATE_YET', ...extra })
const at = '2026-12-12T10:00:00.000Z'
const DOSE_KEYS = ['recommendedDoseMg', 'recommendedIntervalHours', 'evaluation']

// Synthetic, complete context. Every negative test breaks exactly one field of it.
const ok = () => ({
  lifecycle: 'AUTHORIZED_FOR_CLINICAL_USE',
  release: { status: 'unlocked', attestationId: 'att-synthetic', version: ANTIMICROBIAL_RENAL_EVIDENCE_VERSION, signerUserId: 'reviewer-1', expiresOn: '2027-12-31' },
  professional: { userId: 'clinician-1', decision: { allow: true } },
  patientAuthorization: { patientId: 'synthetic-A', clinicianUserId: 'clinician-1', signed: true },
  regulatory: { status: 'not-required', reference: 'synthetic-determination', determinedBy: 'human' },
  contributorUserIds: ['developer-1', 'admin-1'],
  today: '2026-12-12',
})
const withheld = (ctx) => requestAntimicrobialRenalDosing(patient, order('MEROPENEM'), at, ctx)

test('evidence pin matches the engine and review package on disk (modified evidence cannot ship silently)', () => {
  assert.equal(evidenceSha256(ANTIMICROBIAL_RENAL_EVIDENCE_FILES), ANTIMICROBIAL_RENAL_EVIDENCE_SHA256,
    'Engine or review package changed: update ANTIMICROBIAL_RENAL_EVIDENCE_SHA256. Any earlier signature is now stale.')
  assert.equal(ANTIMICROBIAL_RENAL_EVIDENCE_VERSION, ANTIMICROBIAL_RENAL_EVIDENCE_SHA256.slice(0, 40))
  assert.match(ANTIMICROBIAL_RENAL_EVIDENCE_VERSION, /^[0-9a-f]{40}$/) // accepted by the attestation API (7-40 hex)
})

test('a one-character change to the evidence changes the version a reviewer signed', () => {
  const [engine, pkg] = ANTIMICROBIAL_RENAL_EVIDENCE_FILES.map((f) => readFileSync(f, 'utf8'))
  const tampered = createHash('sha256').update([engine.replace('labelClearance < 26.0', 'labelClearance < 25.0'), pkg].join(BOUNDARY)).digest('hex')
  assert.notEqual(tampered.slice(0, 40), ANTIMICROBIAL_RENAL_EVIDENCE_VERSION)
  const ctx = { ...ok(), release: { ...ok().release, version: ANTIMICROBIAL_RENAL_EVIDENCE_VERSION } }
  assert.deepEqual(decideAntimicrobialRenalRelease('synthetic-A', ctx, tampered.slice(0, 40)), { allow: false, reason: 'version-mismatch' })
})

test('shipped state: no signature exists, every drug is withheld and no dose is computed', () => {
  assert.equal(ANTIMICROBIAL_RENAL_LIFECYCLE, 'EVIDENCE_PREPARED', 'lifecycle may only move after a real human review')
  const shipped = { ...ok(), lifecycle: ANTIMICROBIAL_RENAL_LIFECYCLE, release: null, regulatory: null }
  for (const drug of ['MEROPENEM', 'CEFEPIME', 'PIPERACILLIN_TAZOBACTAM', 'VANCOMYCIN', 'CIPROFLOXACIN']) {
    const r = requestAntimicrobialRenalDosing(patient, order(drug), at, shipped)
    assert.equal(r.actionable, false, drug)
    assert.equal(r.withheld, 'lifecycle-not-authorized', drug)
    for (const k of DOSE_KEYS) assert.equal(k in r, false, `${drug} leaks ${k}`)
  }
})

test('authorization is decided before the engine runs (an invalid order is never evaluated when locked)', () => {
  // The engine would throw on this order; a locked gate must return withheld instead of reaching it.
  const r = requestAntimicrobialRenalDosing(patient, order('MEROPENEM', { infectionSyndrome: 'COMPLICATED_URINARY_TRACT_INFECTION' }), at, { ...ok(), release: null })
  assert.deepEqual([r.actionable, r.withheld], [false, 'no-release-attestation'])
})

test('positive control: all layers present releases the label-derived dose', () => {
  const r = withheld(ok())
  assert.equal(r.actionable, true)
  assert.deepEqual([r.evaluation.recommendedDoseMg, r.evaluation.recommendedIntervalHours], [1000, 8])
  assert.equal(r.evaluation.clinically_reviewed, false)
  assert.deepEqual(r.audit, { capability: 'CDS-ABX-RENAL-DOSING', evidenceVersion: ANTIMICROBIAL_RENAL_EVIDENCE_VERSION, userId: 'clinician-1', decision: 'release', reason: null, attestationId: 'att-synthetic' })
})

const cases = [
  ['lifecycle UNDER_REVIEW', (c) => ({ ...c, lifecycle: 'UNDER_REVIEW' }), 'lifecycle-not-authorized'],
  ['lifecycle APPROVED but not authorized for use', (c) => ({ ...c, lifecycle: 'APPROVED' }), 'lifecycle-not-authorized'],
  ['lifecycle REVALIDATION_REQUIRED', (c) => ({ ...c, lifecycle: 'REVALIDATION_REQUIRED' }), 'lifecycle-not-authorized'],
  ['lifecycle SUSPENDED', (c) => ({ ...c, lifecycle: 'SUSPENDED' }), 'lifecycle-not-authorized'],
  ['lifecycle REVOKED', (c) => ({ ...c, lifecycle: 'REVOKED' }), 'lifecycle-not-authorized'],
  ['missing reviewer approval', (c) => ({ ...c, release: null }), 'no-release-attestation'],
  ['revoked / withdrawn or rejected signature (gate locked)', (c) => ({ ...c, release: { status: 'locked', reason: 'rejected' } }), 'release-locked'],
  ['signature for an older evidence version', (c) => ({ ...c, release: { ...c.release, version: 'a'.repeat(40) } }), 'version-mismatch'],
  ['expired signature', (c) => ({ ...c, release: { ...c.release, expiresOn: '2026-12-11' } }), 'release-expired'],
  ['malformed expiry', (c) => ({ ...c, release: { ...c.release, expiresOn: '2026-02-30' } }), 'release-expired'],
  ['contributors not declared (separation cannot be checked)', (c) => ({ ...c, contributorUserIds: [] }), 'contributors-unknown'],
  ['developer signs own feature (reviewer impersonation / self-approval)', (c) => ({ ...c, release: { ...c.release, signerUserId: 'developer-1' } }), 'reviewer-is-contributor'],
  ['administrator signs', (c) => ({ ...c, release: { ...c.release, signerUserId: 'admin-1' } }), 'reviewer-is-contributor'],
  ['anonymous signer', (c) => ({ ...c, release: { ...c.release, signerUserId: '' } }), 'reviewer-is-contributor'],
  ['no regulatory determination', (c) => ({ ...c, regulatory: null }), 'regulatory-undetermined'],
  ['regulatory determination not made by a human', (c) => ({ ...c, regulatory: { ...c.regulatory, determinedBy: 'ai' } }), 'regulatory-undetermined'],
  ['unauthenticated caller (direct call without principal)', (c) => ({ ...c, professional: null }), 'professional-access-missing'],
  ['invalid credential: STR not verified', (c) => ({ ...c, professional: { userId: 'clinician-1', decision: { allow: false, reason: 'str-not-verified' } } }), 'professional-access-denied'],
  ['expired SIP', (c) => ({ ...c, professional: { userId: 'clinician-1', decision: { allow: false, reason: 'sip-expired' } } }), 'professional-access-denied'],
  ['no patient-level clinician authorization', (c) => ({ ...c, patientAuthorization: null }), 'patient-authorization-missing'],
  ['cross-patient authorization', (c) => ({ ...c, patientAuthorization: { ...c.patientAuthorization, patientId: 'synthetic-B' } }), 'patient-mismatch'],
  ['authorization signed by another clinician', (c) => ({ ...c, patientAuthorization: { ...c.patientAuthorization, clinicianUserId: 'clinician-2' } }), 'clinician-mismatch'],
  ['invalid clock', (c) => ({ ...c, today: '12/12/2026' }), 'invalid-clock'],
]
for (const [name, mutate, reason] of cases) {
  test(`withholds: ${name}`, () => {
    const r = withheld(mutate(ok()))
    assert.equal(r.actionable, false)
    assert.equal(r.withheld, reason)
    for (const k of DOSE_KEYS) assert.equal(k in r, false)
    assert.equal(r.audit.decision, 'withhold')
    assert.equal(r.audit.reason, reason)
  })
}

test('audit record never carries patient identifiers, measurements or doses', () => {
  for (const r of [withheld(ok()), withheld({ ...ok(), release: null })]) {
    const s = JSON.stringify(r.audit)
    for (const leak of ['synthetic-A', '1.2', '72', '1000']) assert.equal(s.includes(leak), false, leak)
  }
})

test('domain barrel exposes only the gate, not the raw evaluator', async () => {
  const src = readFileSync('src/domains/clinical-operations/index.ts', 'utf8')
  assert.doesNotMatch(src, /^\s*evaluateAntimicrobialStewardship,/m)
  assert.match(src, /requestAntimicrobialRenalDosing/)
})

test('Pantheon (live Visit OS console) prints no antibiotic dose for the vancomycin + pip-tazo conflict', () => {
  const r = evaluatePantheonClinicalConsensus({
    patientId: 'synthetic', weightKg: 80, meanArterialPressureMmHg: 72, systolicBpMmHg: 110, heartRateBpm: 88, respiratoryRateBpm: 18,
    lactateMmolL: 2.1, repeatLactateMmolL: null, serumCreatinineMgDl: 2.6, eGfrOrCrClMlMin: 28, lvefPercentage: 55,
    activeInfectionSource: 'synthetic', prescribedAntimicrobial: 'Vancomycin + Piperacillin-Tazobactam',
    concomitantNephrotoxins: ['Piperacillin-Tazobactam'], triageTimeZeroIso: '2026-12-12T09:40:00.000Z', evaluationTimeIso: '2026-12-12T10:00:00.000Z',
  })
  const text = JSON.stringify([r.detectedGuidelineConflicts, r.unifiedActions])
  assert.doesNotMatch(text, /(cefepime|meropenem|linezolid|vancomycin|piperacillin|ciprofloxacin)[^"]{0,40}?\d+(\.\d+)?\s?(mg|g)\b/i)
  assert.doesNotMatch(text, /\d+(\.\d+)?\s?(mg|g)\s?q\d+h/i)
})

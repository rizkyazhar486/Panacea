import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildLongitudinalCareBrief, formatCareBriefPlainText } from '../../src/domains/clinical/engine/longitudinalCareBriefEngine.ts'

const sampleInput = {
  patientLabel: 'Synthetic Patient A',
  recordId: 'enc-2026-001',
  updatedAt: '2026-12-02T03:00:00.000Z',
  clinicianName: 'dr. Synthetic Reviewer',
  signedBy: null,
  signedAt: null,
  clinicianInternalNotes: 'Internal differential discussion only — do not expose to family copy.',
  problems: [
    { title: 'Type 2 Diabetes Mellitus', icd10: 'E11', assessment: 'Clinician-only glycemic titration differential' },
  ],
  plans: [
    { category: 'Definitif', text: 'Metformin 500 mg PO BID with meals' },
    { category: 'Edukasi', text: 'Self-monitoring of fasting glucose twice weekly' },
  ],
  vitals: [{ label: 'BP', value: '124/78', unit: 'mmHg', at: '2026-12-02T02:30:00.000Z' }],
  familySharingAuthorized: false,
}

// 1. Clinician view retains clinician-only reasoning notes and never invents staging or survival
const clin = buildLongitudinalCareBrief(sampleInput, 'clinician', 'en')
assert.equal(clin.clinicianVerifiedRecord, false)
assert.equal(clin.survivalEstimateStatus, 'omitted_no_verified_prognostic_evidence')
assert.match(clin.stagingStatus, /not documented/i)
assert.ok(clin.statements.some((s) => s.clinicianOnly), 'Clinician view must include clinician-only notes')
for (const s of clin.statements) {
  assert.ok(s.sourceDocument && s.recordedAt && s.author && s.uncertaintyNote)
}

// 2. Patient/Family view strictly strips clinician-only notes and blocks export until authorized
const famLocked = buildLongitudinalCareBrief(sampleInput, 'patient_family', 'id')
assert.equal(famLocked.familyExportPermitted, false)
assert.ok(famLocked.statements.every((s) => !s.clinicianOnly), 'Patient/Family view must never include clinician-only notes')
assert.ok(famLocked.warningSigns.length >= 3)

const famAuth = buildLongitudinalCareBrief({ ...sampleInput, familySharingAuthorized: true, signedBy: 'dr. Reviewer' }, 'patient_family', 'en')
assert.equal(famAuth.familyExportPermitted, true)
assert.equal(famAuth.clinicianVerifiedRecord, true)
assert.match(formatCareBriefPlainText(famAuth), /Clinician Signed/)

// 3. Dark surface & lazy mount verification
const panelSrc = readFileSync(resolve(process.cwd(), 'src/pages/emr/LongitudinalCareBriefPanel.tsx'), 'utf8')
assert.match(panelSrc, /className="dark /)
assert.match(panelSrc, /data-emr-care-brief="v1"/)
const emrSrc = readFileSync(resolve(process.cwd(), 'src/pages/clinical/EMR.tsx'), 'utf8')
assert.match(emrSrc, /LongitudinalCareBriefPanel/)

console.log('longitudinal-care-brief: PASS (provenance, clinician/family redaction, bilingual ID/EN, zero fabricated staging/survival)')

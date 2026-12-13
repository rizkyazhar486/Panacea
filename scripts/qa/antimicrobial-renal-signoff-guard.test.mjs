// Guard: the antimicrobial renal CDS has NOT been signed off by a clinician or pharmacist.
// Until it is, it must stay unreachable from any UI or server code and must keep its
// "unreviewed / not attested" markers. See docs/governance/clinical-review/PR-3302-antibiotic-renal-dosing.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'

import { evaluateAntimicrobialStewardship } from '../../src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts'

const SYMBOLS = /evaluateAntimicrobialStewardship|antimicrobialStewardshipRenalCds/
const OWN_DOMAIN = `src${sep}domains${sep}clinical-operations${sep}`

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|mts|js|jsx|mjs)$/.test(name)) out.push(p)
  }
  return out
}

/** Files under `roots` (outside the engine's own domain) that mention the engine. */
export function findOutsideConsumers(roots, ownDomain = OWN_DOMAIN) {
  const hits = []
  for (const root of roots) {
    for (const file of walk(root)) {
      if (file.includes(ownDomain)) continue
      if (SYMBOLS.test(readFileSync(file, 'utf8'))) hits.push(file)
    }
  }
  return hits
}

test('no UI or server code consumes the unsigned antimicrobial renal CDS', () => {
  const hits = findOutsideConsumers(['src', 'server/src'])
  assert.deepEqual(hits, [], `Wire this engine to a surface only after clinician/pharmacist sign-off. Found: ${hits.join(', ')}`)
})

test('the scanner flags a consumer and ignores a clean file (pairs with the check above)', () => {
  const root = mkdtempSync(join(tmpdir(), 'abx-guard-'))
  mkdirSync(join(root, 'pages'))
  writeFileSync(join(root, 'pages', 'Dirty.tsx'), "import { evaluateAntimicrobialStewardship } from 'x'\n")
  writeFileSync(join(root, 'pages', 'Clean.tsx'), "export const a = 1\n")
  const hits = findOutsideConsumers([root])
  assert.equal(hits.length, 1)
  assert.match(hits[0], /Dirty\.tsx$/)
})

const patient = { patientId: 'synthetic', ageYears: 68, sex: 'MALE', weightKg: 72, serumCreatinineMgDl: 1.2, isHemodialysisDependent: false, isPeritonealDialysisDependent: false }
const order = (antibioticName, extra = {}) => ({ orderId: 'o1', antibioticName, requestedDoseMg: 1000, requestedDoseIntervalHours: 8, infectionSyndrome: 'INTRA_ABDOMINAL_SEPSIS', suspectedOrCulturedPathogen: 'EMPIRIC_COVERAGE_NO_ISOLATE_YET', ...extra })
const at = '2026-12-12T10:00:00.000Z'

test('every supported drug keeps its unreviewed and not-attested markers', () => {
  for (const drug of ['MEROPENEM', 'CEFEPIME', 'PIPERACILLIN_TAZOBACTAM', 'VANCOMYCIN', 'CIPROFLOXACIN']) {
    const r = evaluateAntimicrobialStewardship(patient, order(drug, drug === 'CEFEPIME' ? { requestedDoseMg: 2000, requestedDoseIntervalHours: 12 } : drug === 'PIPERACILLIN_TAZOBACTAM' ? { requestedDoseMg: 3375, requestedDoseIntervalHours: 6 } : {}), at)
    assert.equal(r.clinically_reviewed, false, drug)
    assert.equal(r.requiresClinicianAcknowledgment, true, drug)
    assert.equal(r.auditIntegrity, 'NOT_ATTESTED', drug)
    assert.equal(r.auditDigestSha256, null, drug)
    assert.equal(r.truthClass, 'clinical_decision_support_guideline_proxy', drug)
    assert.match(r.guidelineCitation, /dailymed\.nlm\.nih\.gov/, drug)
  }
})

test('vancomycin and ciprofloxacin never print a label-derived adjusted dose', () => {
  // No label CrCl table (vancomycin) / self-contradicting label ranges (ciprofloxacin): the order is echoed, not "corrected".
  const v = evaluateAntimicrobialStewardship(patient, order('VANCOMYCIN', { requestedDoseMg: 1250, requestedDoseIntervalHours: 12 }), at)
  assert.deepEqual([v.recommendedDoseMg, v.recommendedIntervalHours, v.dosingSafetyAlert], [1250, 12, 'ORDER_REVIEW_REQUIRED'])
  assert.equal(v.therapeuticDrugMonitoringRequired, true)
  const c = evaluateAntimicrobialStewardship({ ...patient, serumCreatinineMgDl: 4 }, order('CIPROFLOXACIN', { requestedDoseMg: 400, requestedDoseIntervalHours: 12 }), at)
  assert.deepEqual([c.recommendedDoseMg, c.recommendedIntervalHours, c.dosingSafetyAlert], [400, 12, 'ORDER_REVIEW_REQUIRED'])
})

test('unknown dialysis status and unsupported inputs are refused, not defaulted', () => {
  assert.throws(() => evaluateAntimicrobialStewardship({ ...patient, isHemodialysisDependent: undefined }, order('MEROPENEM'), at), /isHemodialysisDependent/)
  assert.throws(() => evaluateAntimicrobialStewardship({ ...patient, isPeritonealDialysisDependent: undefined }, order('MEROPENEM'), at), /isPeritonealDialysisDependent/)
  assert.throws(() => evaluateAntimicrobialStewardship({ ...patient, ageYears: 17 }, order('MEROPENEM'), at), /ageYears/)
  assert.throws(() => evaluateAntimicrobialStewardship(patient, order('MEROPENEM', { infectionSyndrome: 'COMPLICATED_URINARY_TRACT_INFECTION' }), at), /meropenemIndication/)
})

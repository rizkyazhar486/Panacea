// The ICU console may describe a conflict, but prints no treatment instruction until a qualified human releases
// this exact evidence version. All attestations below are synthetic test values, not approvals.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  PANTHEON_EVIDENCE_FILES, PANTHEON_EVIDENCE_SHA256, PANTHEON_EVIDENCE_VERSION, PANTHEON_LIFECYCLE,
  decidePantheonRelease, requestPantheonConsensusView,
} from '../../src/domains/clinical-operations/model/pantheonConsensusReleaseGate.ts'
import { evaluatePantheonClinicalConsensus } from '../../src/domains/clinical-operations/model/pantheonClinicalConsensusEngine.ts'

const TODAY = '2026-12-22'
const input = {
  patientId: 'synthetic', weightKg: 70, meanArterialPressureMmHg: 56, systolicBpMmHg: 82, heartRateBpm: 118, respiratoryRateBpm: 26,
  lactateMmolL: 4.4, serumCreatinineMgDl: 1.9, eGfrOrCrClMlMin: 38, lvefPercentage: 25, activeInfectionSource: 'synthetic',
  prescribedAntimicrobial: 'Vancomycin + Piperacillin-Tazobactam', triageTimeZeroIso: '2026-12-22T09:00:00.000Z', evaluationTimeIso: '2026-12-22T09:45:00.000Z',
}
const release = { status: 'unlocked', attestationId: 'att-synthetic', version: PANTHEON_EVIDENCE_VERSION, signerUserId: 'reviewer-synthetic', expiresOn: '2027-12-31' }
const LIVE = 'AUTHORIZED_FOR_CLINICAL_USE'

test('evidence pin matches the reviewed sources on disk', () => {
  const hash = createHash('sha256').update(PANTHEON_EVIDENCE_FILES.map((f) => readFileSync(f, 'utf8')).join('\n--panacea-evidence-boundary--\n')).digest('hex')
  assert.equal(PANTHEON_EVIDENCE_SHA256, hash, 'a source changed: update the pin; earlier signatures become stale')
})

test('shipped state withholds every instruction, even with a valid-looking attestation', () => {
  assert.notEqual(PANTHEON_LIFECYCLE, LIVE)
  for (const r of [null, release]) {
    const v = requestPantheonConsensusView(input, r, TODAY)
    assert.equal(v.released, null); assert.equal(v.withheld, 'lifecycle-not-authorized')
    assert.ok(v.summary.conflicts.length >= 2, 'the conflicts themselves stay visible')
    const text = JSON.stringify(v)
    const full = evaluatePantheonClinicalConsensus(input)
    const instructions = [
      ...full.detectedGuidelineConflicts.flatMap((c) => [c.arbiterResolutionStrategy, c.clinicalAction, ...c.contraindicatedActions]),
      ...full.agentVotes.map((a) => a.recommendedAction), ...full.unifiedActionChecklist.map((a) => a.instruction),
      ...full.sepsisBundleStatus.clinicalRecommendations,
    ]
    assert.ok(instructions.length > 10)
    for (const i of instructions) assert.equal(text.includes(i), false, i)
    assert.doesNotMatch(text, /\d\s?mL(?!\/min)|\d\s?mmHg|30ML|norepinephrine|\bhold\b/i)
    assert.doesNotMatch(text, /rapid crystalloid|within 3 hours|avoid negative|afterload|prevention in|MAP target/i, 'guideline names only')
    for (const c of v.summary.conflicts) for (const g of c.competingGuidelines) assert.ok(g.length > 5 && !g.includes(':'), g)
    assert.match(text, /38 mL\/min/, 'measured kidney function stays')
  }
})

test('each release condition fails closed', () => {
  const why = (r, today = TODAY, life = LIVE) => { const d = decidePantheonRelease(r, today, life); return d.allow ? 'allow' : d.reason }
  assert.equal(why(release), 'allow')
  assert.equal(why(release, TODAY, 'APPROVED'), 'lifecycle-not-authorized')
  assert.equal(why(null), 'no-release-attestation')
  assert.equal(why({ status: 'locked', reason: 'revoked' }), 'release-locked')
  assert.equal(why({ ...release, version: 'a'.repeat(40) }), 'version-mismatch')
  assert.equal(why({ ...release, expiresOn: '2026-12-21' }), 'release-expired')
  assert.equal(why({ ...release, expiresOn: 'soon' }), 'release-expired')
  for (const t of ['', '2026-02-30', null]) assert.equal(why(release, t), 'invalid-clock')
})

test('no assumed potassium, medication or SOFA value reaches the engine', () => {
  const base = { ...input, meanArterialPressureMmHg: 84, systolicBpMmHg: 118, lactateMmolL: null, activeInfectionSource: undefined }
  const pillars = { arniOrAceiOrArb: 'NONE', evidenceBetaBlocker: 'NONE', mineralocorticoidAntagonist: 'NONE', sglt2Inhibitor: 'NONE' }
  assert.equal(evaluatePantheonClinicalConsensus(base).gdmtHeartFailureStatus, null)
  assert.equal(evaluatePantheonClinicalConsensus({ ...base, serumPotassiumMeqL: 4.1 }).gdmtHeartFailureStatus, null)
  assert.equal(evaluatePantheonClinicalConsensus({ ...base, activeHfPillars: pillars }).gdmtHeartFailureStatus, null)
  assert.ok(evaluatePantheonClinicalConsensus({ ...base, serumPotassiumMeqL: 4.1, activeHfPillars: pillars }).gdmtHeartFailureStatus)
  assert.throws(() => evaluatePantheonClinicalConsensus({ ...base, serumPotassiumMeqL: 40, activeHfPillars: pillars }), TypeError)
})

test('no page or component calls a raw evaluator', () => {
  const raw = /\b(evaluatePantheonClinicalConsensus|evaluateSepsisOneHourBundle|evaluateHeartFailureGdmtOptimization)\b/
  const files = readdirSync('src', { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && /\.tsx?$/.test(d.name)).map((d) => join(d.parentPath, d.name).replaceAll('\\', '/'))
  assert.ok(files.length > 500)
  const users = files.filter((f) => !f.startsWith('src/domains/clinical-operations/model/') && f !== 'src/domains/clinical/sepsisOneHourBundleCds.ts' && raw.test(readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')))
  assert.deepEqual(users, [])
})

test('the second Pantheon screen prints no directive or sepsis step from its own engine', () => {
  const shown = /harmonizedProtocol|survivingSepsisOneHourBundle|evaluatePantheonMultiSpecialistConsensus/
  const pages = readdirSync('src', { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith('.tsx')).map((d) => join(d.parentPath, d.name))
  assert.deepEqual(pages.filter((f) => shown.test(readFileSync(f, 'utf8'))), [])
  assert.match(readFileSync('src/domains/omnicausalis/ui/OmnicausalisCommandDeck.tsx', 'utf8'), /data-treatment-withheld[^>]*>\{PANTHEON_WITHHELD_MESSAGE\}/)
})

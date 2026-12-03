import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildIcePreConsultationSummary,
  CANONICAL_CONDITION_EXPLANATIONS,
  evaluateSharedDecisionMaking,
  evaluateTeachBackCheck,
  EXPLANATION_LEVEL_META,
  getExplainabilityCoverage,
  renderDiseaseExplanationAtLevel,
} from '../../src/domains/clinical/humanUnderstandingEngine.ts'

// Scenario J.1: Exact patient verbatim is preserved byte-for-byte + red-flag triage urgency
{
  const verbatim = 'Dada saya terasa ditekan berat seperti tertimpa batu sejak 20 menit lalu, keringat dingin.'
  const out = buildIcePreConsultationSummary({
    patientVerbatim: verbatim,
    ideas: 'Possibly heart attack or acid reflux',
    concerns: 'Afraid of collapsing before reaching hospital',
    expectations: 'Immediate ECG and clear answer',
    functionalImpact: 'Cannot walk 10 meters without stopping',
    dailyLifeGoals: ['Return safely to caring for children'],
    barriers: ['30-minute travel distance'],
    redFlagSymptoms: ['crushing chest pressure', 'diaphoresis'],
  })
  assert.equal(out.patientVerbatim, verbatim, 'patientVerbatim MUST be preserved byte-for-byte')
  assert.equal(out.verbatimPreservedExact, true)
  assert.equal(out.requiresUrgentTriage, true)
  assert.match(out.urgentTriageNotice ?? '', /regardless of payment or subscription/i)
  assert.ok(out.clinicianBrief.includes(verbatim), 'clinician brief must quote exact verbatim')
  assert.equal(out.completenessScore0100, 100)
}

// Scenario J.2: 6-level explainability renders from ONE canonical versioned object with honest measured coverage
{
  const cov = getExplainabilityCoverage()
  assert.equal(cov.canonicalConditionsCount, CANONICAL_CONDITION_EXPLANATIONS.length)
  assert.equal(cov.levelsPerCondition, 6)
  assert.ok(cov.canonicalConditionsCount >= 9, 'Expected >= 9 canonical condition models (including HIV, TB, Stroke, Depression, CKD, Oncology)')
  assert.equal(cov.totalVerifiedViews, CANONICAL_CONDITION_EXPLANATIONS.length * 6)
  assert.match(cov.coverageDisclosure, /Measured coverage:/)

  for (const cond of CANONICAL_CONDITION_EXPLANATIONS) {
    const renderedHeadlines = new Set<string>()
    for (const meta of EXPLANATION_LEVEL_META) {
      const view = renderDiseaseExplanationAtLevel(cond.id, meta.id)
      assert.ok(view, `missing level ${meta.id} for ${cond.id}`)
      assert.equal(view.version, cond.version)
      assert.equal(view.icd10, cond.icd10)
      assert.equal(view.icd11, cond.icd11)
      assert.ok(view.guidelineCitations.length >= 1)
      assert.ok(view.redFlags.length >= 1)
      renderedHeadlines.add(view.headline)
    }
    assert.equal(renderedHeadlines.size, 6, `all 6 levels for ${cond.id} must be distinct depth adaptations`)
  }
  assert.equal(renderDiseaseExplanationAtLevel('unknown_nonexistent_disease', 'level1_child_plain'), null)
}

// Scenario J.3: Shared Decision-Making uses absolute risk per 100, ARR, NNT & supportive Teach-Back
{
  const sdm = evaluateSharedDecisionMaking([
    {
      optionId: 'opt-a',
      label: 'Evidence-based therapy',
      baselineRiskPer100: 20,
      interventionRiskPer100: 12,
      harmRiskPer100: 2,
      horizonYears: 5,
      dailyBurdenSummary: 'Once daily oral tablet',
      costBurdenSummary: 'Generic formulary',
    },
    {
      optionId: 'opt-b',
      label: 'Watchful waiting',
      baselineRiskPer100: 20,
      interventionRiskPer100: 20,
      harmRiskPer100: 0,
      horizonYears: 5,
      dailyBurdenSummary: 'Quarterly check-ins',
      costBurdenSummary: 'Monitoring visits only',
    },
  ])
  assert.equal(sdm[0].absoluteRiskReductionPer100, 8)
  assert.equal(sdm[0].numberNeededToTreat, 13)
  assert.equal(sdm[0].numberNeededToHarm, 50)
  assert.equal(sdm[0].relativeRiskOnlyDisallowed, true)
  assert.match(sdm[0].naturalFrequencyStatement, /out of 100 people/i)
  assert.equal(sdm[1].absoluteRiskReductionPer100, 0)
  assert.equal(sdm[1].numberNeededToTreat, null)

  const partial = evaluateTeachBackCheck([
    { domain: 'diagnosis_clarity', patientRestatement: 'My blood sugar stays high so daily care protects organs.', confirmedClear: true },
    { domain: 'red_flag_action', patientRestatement: '', confirmedClear: false },
  ])
  assert.equal(partial.readyForDischargeOrClosure, false)
  assert.equal(partial.confirmedCount, 1)
  assert.equal(partial.supportiveClarifications.length, 1)

  const complete = evaluateTeachBackCheck([
    { domain: 'diagnosis_clarity', patientRestatement: 'Blood pressure strains vessels silently over time.', confirmedClear: true },
    { domain: 'red_flag_action', patientRestatement: 'Go to ER immediately for chest pain or stroke signs.', confirmedClear: true },
  ])
  assert.equal(complete.readyForDischargeOrClosure, true)
  assert.equal(complete.supportiveClarifications.length, 0)
}

// Route & Canonical 25-Route Orchestration API Contract + WCAG Contrast + Separation of Duties
{
  const mainTsx = readFileSync('src/main.tsx', 'utf8')
  const petaTs = readFileSync('src/app/petaPrefetchRute.gen.ts', 'utf8')
  const hubTsx = readFileSync('src/pages/clinical/ServiceOrchestrationHub.tsx', 'utf8')
  const serverRoutes = readFileSync('server/src/modules/orchestration/httpRoutes.ts', 'utf8')

  assert.ok(mainTsx.includes('path="/service-os"'), 'main.tsx must expose /service-os')
  assert.ok(
    petaTs.includes('"/service-os": () => import("../pages/clinical/ServiceOrchestrationHub")'),
    'petaPrefetchRute.gen.ts must stay synced with /service-os',
  )

  const canonicalEndpoints = [
    '/api/orchestration/providers',
    '/api/orchestration/slots',
    '/api/orchestration/slots/reserve',
    '/api/orchestration/appointments/',
    '/api/orchestration/queues/',
    '/api/orchestration/orders',
    '/api/orchestration/handovers',
    '/api/orchestration/surgeries',
    '/api/orchestration/manuscripts',
    '/api/orchestration/my-services',
  ]
  for (const ep of canonicalEndpoints) {
    assert.ok(hubTsx.includes(ep), `ServiceOrchestrationHub must connect to canonical endpoint ${ep}`)
    const serverPrefix = ep.endsWith('/') ? ep : ep
    assert.ok(serverRoutes.includes(serverPrefix), `server httpRoutes.ts must expose ${serverPrefix}`)
  }

  assert.ok(!hubTsx.includes('/api/orchestration/locks'), 'Legacy non-existent /api/orchestration/locks must not be referenced')
  assert.ok(hubTsx.includes("id: 'emergency_igd'"), 'Queue departments must use canonical emergency_igd slug')
  assert.ok(!hubTsx.includes("account?.role === 'admin'"), 'Admin must not be treated as clinical staff in UI')
  assert.doesNotMatch(hubTsx, /bg-\[#00a857\]/, 'WCAG AA contrast violation bg-[#00a857] must not be used')
}

console.log(
  'human-understanding-and-service-os: PASS (ICE verbatim, 6-level canonical explainability, SDM absolute risk, Teach-Back & canonical 25-route /service-os wiring).',
)

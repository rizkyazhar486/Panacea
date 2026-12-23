// Positive, negative, boundary, determinism, and physiological-directionality tests for:
//   - longitudinalCareBriefEngine.ts
//   - omnicausalis-multiscale-bridge.ts
//   - multiscaleCoupledOrganPhysiologyAndMathSolverEngine.ts (incl. all 25 coupled scenarios)
//   - omnicausalisEngine.ts (sepsis unmeasured organs + sensorium nullable bounds)
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildLongitudinalCareBrief,
  formatCareBriefPlainText,
} from '../../src/domains/clinical/engine/longitudinalCareBriefEngine.ts'
import {
  computeHemodynamics,
  computeAlveolarPO2,
  computeAlveolarGasAndAaGradient,
  computeHillOccupancy,
} from '../../src/domains/body-exposure/omnicausalis-multiscale-bridge.ts'
import {
  TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS,
  computeCompletePhysiologicalMathematicsSuite,
  evaluateCoupledPhysiologicalScenario,
} from '../../src/domains/body-exposure/engine/physiology/multiscaleCoupledOrganPhysiologyAndMathSolverEngine.ts'
import {
  evaluateSepsisSafeguard,
  evaluateSensoriumBiometricsAndGait,
} from '../../src/domains/omnicausalis/engine/omnicausalisEngine.ts'

const NOW_ISO = '2026-12-21T14:00:00.000Z'

const baseBriefInput = (over = {}) => ({
  patientLabel: 'Synthetic Patient',
  recordId: 'enc-synth-01',
  updatedAt: '2026-12-20T09:00:00.000Z',
  clinicianName: 'dr. Synthetic',
  signedBy: null,
  signedAt: null,
  clinicianInternalNotes: 'Private differential only',
  problems: [{ title: 'Essential Hypertension', icd10: 'I10', assessment: 'Internal titration note' }],
  plans: [{ category: 'Definitif', text: 'Amlodipine 5 mg daily' }],
  vitals: [
    { label: 'HR', value: 74, unit: 'bpm', at: '2026-12-20T08:00:00.000Z' },
    { label: 'NaN Test', value: Number.NaN, unit: 'mmHg' },
    { label: 'Inf Test', value: Number.POSITIVE_INFINITY, unit: 'mmHg' },
  ],
  familySharingAuthorized: false,
  nowIso: NOW_ISO,
  ...over,
})

test('care_brief_deterministik_hapus_vital_non_finite_dan_blokir_ekspor_keluarga', () => {
  const clin1 = buildLongitudinalCareBrief(baseBriefInput(), 'clinician', 'en')
  const clin2 = buildLongitudinalCareBrief(baseBriefInput(), 'clinician', 'en')
  assert.deepEqual(clin1, clin2)
  assert.equal(clin1.generatedAt, NOW_ISO)
  const vitalTexts = clin1.statements.filter((s) => s.category === 'vital_trend').map((s) => s.text)
  assert.deepEqual(vitalTexts, ['HR: 74 bpm'])
  assert.equal(clin1.statements.some((s) => s.clinicianOnly), true)

  const famLocked = buildLongitudinalCareBrief(baseBriefInput(), 'patient_family', 'id')
  assert.equal(famLocked.familyExportPermitted, false)
  assert.equal(famLocked.statements.some((s) => s.clinicianOnly), false)
  assert.throws(() => formatCareBriefPlainText(famLocked), /not authorized/)

  const famAuth = buildLongitudinalCareBrief(
    baseBriefInput({ familySharingAuthorized: true, signedBy: 'dr. Reviewer', signedAt: '2026-12-21T10:00:00.000Z' }),
    'patient_family',
    'en',
  )
  assert.equal(famAuth.familyExportPermitted, true)
  assert.match(formatCareBriefPlainText(famAuth), /Clinician Signed/)
})

test('multiscale_bridge_menghitung_benar_dan_menolak_input_tidak_valid', () => {
  const h = computeHemodynamics(75, 120, 50, 120, 80, 5)
  assert.deepEqual([h.strokeVolumeMl, h.cardiacOutputLMin], [70, 5.25])
  assert.equal(computeAlveolarPO2(0.21, 760, 47, 40, 0.8), 99.73)
  assert.equal(computeAlveolarGasAndAaGradient({ fiO2Fraction: 0.21, paCO2MmHg: 40, measuredPaO2MmHg: 90, patientAgeYears: 40 }).value.expectedUpperNormalAaGradientMmHg, 14)
  assert.equal(computeHillOccupancy(0, 26.8, 2.7), 0)
  assert.equal(computeHillOccupancy(26.8, 26.8, 2.7), 0.5)

  assert.throws(() => computeHemodynamics(75, 50, 50, 120, 80, 5), RangeError)
  assert.throws(() => computeHemodynamics(0, 120, 50, 120, 80, 5), RangeError)
  assert.throws(() => computeHemodynamics(75, 120, 50, 80, 80, 5), RangeError)
  assert.throws(() => computeHemodynamics(Number.NaN, 120, 50, 120, 80, 5), RangeError)
  assert.throws(() => computeAlveolarPO2(1.2, 760, 47, 40, 0.8), RangeError)
  assert.throws(() => computeAlveolarPO2(0.21, 40, 47, 40, 0.8), RangeError)
  assert.throws(() => computeAlveolarPO2(0.21, 760, 47, 40, 0), RangeError)
  assert.throws(() => computeAlveolarGasAndAaGradient({ fiO2Fraction: 0.21, paCO2MmHg: 40, measuredPaO2MmHg: 90, patientAgeYears: 140 }), RangeError)
  assert.throws(() => computeHillOccupancy(-1, 26.8, 2.7), RangeError)
  assert.throws(() => computeHillOccupancy(50, 0, 2.7), RangeError)
  assert.throws(() => computeHillOccupancy(50, 26.8, 0), RangeError)
})

test('math_suite_empty_is_null_dan_25_skenario_deterministik_serta_berarah_fisiologis', () => {
  const baseParams = {
    extracellularPotassiumMmolL: 4.0,
    intracellularPotassiumMmolL: 140.0,
    arterialBicarbonateMmolL: 24.0,
    arterialPaco2MmHg: 40.0,
    substrateConcentrationUmolL: 50,
    vmaxUmolMin: 100,
    kmUmolL: 50,
    drugDoseMg: 500,
    volumeOfDistributionL: 25,
    clearanceLPerHour: 5,
    elapsedHours: 2,
    predictedProbabilities: [],
    observedOutcomes0or1: [],
  }
  assert.equal(computeCompletePhysiologicalMathematicsSuite(baseParams).brierScore, null)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, predictedProbabilities: [0.2], observedOutcomes0or1: [] }), RangeError)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, predictedProbabilities: [1.5], observedOutcomes0or1: [1] }), RangeError)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, predictedProbabilities: [0.5], observedOutcomes0or1: [2] }), RangeError)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, volumeOfDistributionL: 0 }), RangeError)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, elapsedHours: -1 }), RangeError)
  assert.throws(() => computeCompletePhysiologicalMathematicsSuite({ ...baseParams, kmUmolL: 0 }), RangeError)

  assert.equal(TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS.length, 25)
  const results = new Map()
  for (const id of TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS) {
    const r1 = evaluateCoupledPhysiologicalScenario(id)
    const r2 = evaluateCoupledPhysiologicalScenario(id)
    assert.deepEqual(r1, r2)
    assert.equal(r1.truthClass, 'SIMULATED_EDUCATIONAL')
    assert.equal(r1.clinicallyReviewed, false)
    assert.ok(Number.isFinite(r1.hemodynamics.cardiacOutputLMin))
    assert.ok(Number.isFinite(r1.pulmonary.spo2Pct))
    assert.ok(Number.isFinite(r1.acidBaseAndElectrolytes.arterialPh))
    assert.ok(Number.isFinite(r1.renal.estimatedGfrMlMin))
    assert.ok(r1.mechanisticChain.structure && r1.mechanisticChain.measurement)
    results.set(id, r1)
  }

  const rest = results.get('1_RESTING_HOMEOSTASIS')
  const bleed = results.get('6_ACUTE_HEMORRHAGE_CLASS_II')
  const hagma = results.get('17_HIGH_ANION_GAP_METABOLIC_ACIDOSIS')
  const hypervent = results.get('19_HYPERVENTILATION_RESPIRATORY_ALKALOSIS')
  const hypox = results.get('7_ALVEOLAR_HYPOXEMIA')
  assert.ok(bleed.hemodynamics.heartRateBpm > rest.hemodynamics.heartRateBpm)
  assert.ok(bleed.hemodynamics.meanArterialPressureMmHg < rest.hemodynamics.meanArterialPressureMmHg)
  assert.ok(bleed.renal.estimatedGfrMlMin < rest.renal.estimatedGfrMlMin)
  assert.ok(hagma.acidBaseAndElectrolytes.arterialPh < 7.35)
  assert.equal(hagma.acidBaseAndElectrolytes.acidBaseStatus, 'ACIDEMIA')
  assert.ok(hypervent.acidBaseAndElectrolytes.arterialPh > 7.45)
  assert.equal(hypervent.acidBaseAndElectrolytes.acidBaseStatus, 'ALKALEMIA')
  assert.ok(hypox.pulmonary.arterialPaO2MmHg < rest.pulmonary.arterialPaO2MmHg)
  assert.ok(hypox.pulmonary.spo2Pct < rest.pulmonary.spo2Pct)
  assert.throws(() => evaluateCoupledPhysiologicalScenario('toString'), RangeError)
  assert.throws(() => evaluateCoupledPhysiologicalScenario('99_UNKNOWN'), RangeError)
})

test('omnicausalis_sepsis_melaporkan_organ_tak_terukur_dan_menolak_lab_atau_hrv_invalid', () => {
  const partial = evaluateSepsisSafeguard({ respiratoryRateBpm: 20, systolicBpMmHg: 118, glasgowComaScale: 15 })
  assert.equal(partial.payload.sofaAssessmentComplete, false)
  assert.deepEqual(partial.payload.unmeasuredSofaOrgans, ['respiration', 'coagulation', 'liver', 'cardiovascular', 'renal'])

  const complete = evaluateSepsisSafeguard({
    respiratoryRateBpm: 16, systolicBpMmHg: 120, glasgowComaScale: 15,
    paO2FiO2Ratio: 420, platelets10e3PerUl: 240, bilirubinMgDl: 0.7,
    meanArterialPressureMmHg: 86, creatinineMgDl: 0.9, lactateMmolL: 1.1,
  })
  assert.equal(complete.payload.sofaAssessmentComplete, true)
  assert.deepEqual(complete.payload.unmeasuredSofaOrgans, [])

  assert.throws(() => evaluateSepsisSafeguard({ respiratoryRateBpm: 18, systolicBpMmHg: 120, glasgowComaScale: 15, platelets10e3PerUl: -5 }), /platelets10e3PerUl/)
  assert.throws(() => evaluateSepsisSafeguard({ respiratoryRateBpm: 18, systolicBpMmHg: 120, glasgowComaScale: 15, lactateMmolL: Number.NaN }), /lactateMmolL/)

  const okSensorium = evaluateSensoriumBiometricsAndGait({
    cgmReadingsMgDl: [100, 110], hrvRmssdMs: null, hrvSdnnMs: null, spo2Pct: null,
    mtpDorsiflexionDeg: 20, calcaneusFloorClearanceMm: 16,
  })
  assert.equal(okSensorium.payload.hrvRmssdMs, null)
  assert.throws(() => evaluateSensoriumBiometricsAndGait({
    cgmReadingsMgDl: [100], hrvRmssdMs: 500, hrvSdnnMs: null, spo2Pct: null,
    mtpDorsiflexionDeg: 20, calcaneusFloorClearanceMm: 16,
  }), /hrvRmssdMs/)
  assert.throws(() => evaluateSensoriumBiometricsAndGait({
    cgmReadingsMgDl: [100], hrvRmssdMs: null, hrvSdnnMs: null, spo2Pct: 105,
    mtpDorsiflexionDeg: 20, calcaneusFloorClearanceMm: 16,
  }), /spo2Pct/)
})

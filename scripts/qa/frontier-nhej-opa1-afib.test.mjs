// scripts/qa/frontier-nhej-opa1-afib.test.mjs
// Verification suite for T-CLIN-111 through T-CLIN-115

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  evaluateNhejSynapsisDynamics,
} from '../../src/lib/discovery/nhejKuDnaPkcsSynapsisEngine.ts'

import {
  evaluateMitochondrialCristaeDynamics,
} from '../../src/lib/discovery/mitochondrialCristaeOpa1Engine.ts'

import {
  evaluateOneCarbonMethylationDynamics,
} from '../../src/lib/discovery/oneCarbonSamMethylationEngine.ts'

import {
  evaluateAxonalTransportDynamics,
} from '../../src/lib/discovery/retrogradeAxonalTransportDyneinEngine.ts'

import {
  CHA2DS2_VASC_ADJUSTED_STROKE_RATE_PERCENT_PER_YEAR,
  evaluateAnticoagulationAfibSafety,
} from '../../src/domains/clinical-operations/model/anticoagulationAfibRiskCds.ts'

const afibAt = '2026-12-12T03:00:00.000Z'

// ==========================================
// T-CLIN-111: Non-Homologous End Joining (NHEJ) Ku70/80 - DNA-PKcs Synapsis Engine
// ==========================================
test('T-CLIN-111: Ku ring capping, DNA-PKcs Ser2056 phosphorylation & Peposertib radiosensitization', () => {
  // 1. Efficient blunt-end repair in G0/G1 phase
  const g1Proficient = evaluateNhejSynapsisDynamics({
    initialDoubleStrandBreaksPerNucleus: 40,
    ku70Ku80HeterodimerAbundanceRatio: 1.0,
    dnaPkcsKinaseActivityRatio: 1.0,
    artemisEndonucleasePresent: true,
    xlfXrcc4LigaseIvAbundanceRatio: 1.0,
    cellCyclePhase: 'G0_G1_PHASE',
  })

  assert.equal(g1Proficient.initialDsbCount, 40)
  assert.ok(g1Proficient.kuRingEndCappingEfficiencyPct >= 90.0)
  assert.ok(g1Proficient.dnaPkcsSer2056AutophosphorylationIndex > 0.8)
  assert.ok(g1Proficient.synapticComplexStabilityScore > 0.8)
  assert.ok(g1Proficient.residualUnrepairedDsbsAt24Hr < 8.0)
  assert.equal(g1Proficient.nhejFidelityClassification, 'HIGH_FIDELITY_BLUNT_LIGATION')
  assert.equal(g1Proficient.metadata.truthClass, 'mechanistic_simulation_proxy')

  // 2. DNA-PK inhibitor Peposertib (M3814) radiosensitization
  const peposertibTreated = evaluateNhejSynapsisDynamics({
    initialDoubleStrandBreaksPerNucleus: 40,
    ku70Ku80HeterodimerAbundanceRatio: 1.0,
    dnaPkInhibitorConcentrationNm: 250.0, // 10x IC50
    cellCyclePhase: 'G0_G1_PHASE',
  })

  assert.ok(peposertibTreated.dnaPkcsSer2056AutophosphorylationIndex < 0.2)
  assert.ok(peposertibTreated.residualUnrepairedDsbsAt24Hr > g1Proficient.residualUnrepairedDsbsAt24Hr)
  assert.ok(peposertibTreated.radiosensitizationEnhancementRatio > 2.0)
  assert.equal(peposertibTreated.nhejFidelityClassification, 'ABERRANT_TRANSLOCATION_HAZARD')
})

// ==========================================
// T-CLIN-112: Mitochondrial Cristae Morphodynamics & OPA1 Oligomerization Engine
// ==========================================
test('T-CLIN-112: Cristae junction diameter, L-OPA1/S-OPA1 balance & Cytochrome c sequestration', () => {
  // 1. Tightly sequestered homeostatic cristae
  const homeostaticCristae = evaluateMitochondrialCristaeDynamics({
    longOpa1AbundanceRatio: 0.50,
    shortOpa1AbundanceRatio: 0.50,
    innerMembranePotentialMv: -160,
  })

  assert.ok(homeostaticCristae.longToShortOpa1Ratio >= 0.8)
  assert.ok(homeostaticCristae.cristaeJunctionDiameterNm <= 13.0)
  assert.equal(homeostaticCristae.cristaeJunctionTightnessClassification, 'TIGHTLY_SEQUESTERED_HOMEOSTASIS')
  assert.ok(homeostaticCristae.cytochromeCSequestrationPercentage >= 80.0)
  assert.ok(homeostaticCristae.caspaseApoptosomeActivationProbability < 0.25)
  assert.equal(homeostaticCristae.metadata.truthClass, 'mechanistic_simulation_proxy')

  // 2. Pro-apoptotic BH3 activation (tBid) widening junctions and releasing Cytochrome c
  const apoptoticCristae = evaluateMitochondrialCristaeDynamics({
    longOpa1AbundanceRatio: 0.50,
    shortOpa1AbundanceRatio: 0.50,
    innerMembranePotentialMv: -80, // depolarized
    proApoptoticBidBimActiveConcentrationNm: 60.0,
    cardiolipinPeroxidationPercentage: 45.0,
  })

  assert.ok(apoptoticCristae.longToShortOpa1Ratio < 0.3)
  assert.ok(apoptoticCristae.cristaeJunctionDiameterNm > 22.0)
  assert.equal(apoptoticCristae.cristaeJunctionTightnessClassification, 'COLLAPSED_WIDE_JUNCTION_HERNIATION')
  assert.ok(apoptoticCristae.cytochromeCSequestrationPercentage < 45.0)
  assert.ok(apoptoticCristae.caspaseApoptosomeActivationProbability > 0.6)
})

// ==========================================
// T-CLIN-113: S-Adenosylmethionine (SAM) Methyl Donor Flux & Epigenetic Drift Engine
// ==========================================
test('T-CLIN-113: One-carbon SAM/SAH methylation ratio, MTHFR TT genotype & hyperhomocysteinemia', () => {
  // 1. Optimal methylation capacity in wild-type folate-replete individual
  const optimalMethylation = evaluateOneCarbonMethylationDynamics({
    serumFolateNmolL: 28.0,
    serumVitaminB12PmolL: 550.0,
    mthfrGenotype: 'CC_WILD_TYPE',
  })

  assert.ok(optimalMethylation.samToSahMethylationRatio >= 4.0)
  assert.equal(optimalMethylation.transmethylationPotentialStatus, 'ROBUST_TRANSCRIPTIONAL_SILENCING')
  assert.ok(optimalMethylation.totalHomocysteineEstimateUmolL < 14.0)
  assert.equal(optimalMethylation.hyperhomocysteinemiaRiskTier, 'NORMAL_CARDIOVASCULAR')
  assert.equal(optimalMethylation.metadata.truthClass, 'mechanistic_simulation_proxy')

  // 2. Severe hypomethylation and vascular risk with homozygous MTHFR TT + folate deficiency
  const deficientMethylation = evaluateOneCarbonMethylationDynamics({
    serumFolateNmolL: 4.5,
    serumVitaminB12PmolL: 140.0,
    mthfrGenotype: 'TT_HOMOZYGOUS_REDUCED_ACTIVITY',
  })

  assert.ok(deficientMethylation.samToSahMethylationRatio < 2.5)
  assert.equal(deficientMethylation.transmethylationPotentialStatus, 'SEVERE_GLOBAL_HYPOMETHYLATION')
  assert.ok(deficientMethylation.totalHomocysteineEstimateUmolL >= 15.0)
  assert.ok(deficientMethylation.epigeneticDriftAccelerationRatePct > 15.0)
  assert.ok(deficientMethylation.recommendedTargetedNutritionalCofactors.length >= 2)
})

// ==========================================
// T-CLIN-114: Retrograde Axonal Transport & Dynein-Dynactin Cargo Motors Engine
// ==========================================
test('T-CLIN-114: Retrograde dynein velocity, transit times in long motor axons & NfL leakage proxy', () => {
  // 1. Healthy cranial nerve motor neuron (short axon, unimpaired motors)
  const shortAxon = evaluateAxonalTransportDynamics({
    axonLengthMeters: 0.08,
    cytoplasmicDyneinProcessivityRatio: 1.0,
    dynactinP150GluedAbundanceRatio: 1.0,
    mitochondrialAtpSupplyInAxonRatio: 1.0,
  })

  assert.ok(shortAxon.retrogradeVelocityMicronsPerSec >= 1.2)
  assert.ok(shortAxon.estimatedEndosomeTransitTimeHours < 25.0)
  assert.ok(shortAxon.axonalSpheroidStallRiskScore < 0.25)
  assert.equal(shortAxon.distalAxonopathyVulnerabilityTier, 'LOW_RESILIENT_AXON')
  assert.equal(shortAxon.circulatingNeurofilamentLightChainProxyTier, 'NORMAL_PHYSIOLOGICAL_TURNOVER')
  assert.equal(shortAxon.metadata.truthClass, 'mechanistic_simulation_proxy')

  // 2. 1-meter lumbar motor axon with impaired dynein and tau hyperphosphorylation
  const impairedLongAxon = evaluateAxonalTransportDynamics({
    axonLengthMeters: 1.0,
    cytoplasmicDyneinProcessivityRatio: 0.25,
    dynactinP150GluedAbundanceRatio: 0.40,
    microtubuleTauHyperphosphorylationIndex: 0.75,
    mitochondrialAtpSupplyInAxonRatio: 0.50,
  })

  assert.ok(impairedLongAxon.retrogradeVelocityMicronsPerSec < 0.6)
  assert.ok(impairedLongAxon.estimatedEndosomeTransitTimeHours > 500.0)
  assert.ok(impairedLongAxon.axonalSpheroidStallRiskScore > 0.6)
  assert.equal(impairedLongAxon.distalAxonopathyVulnerabilityTier, 'CRITICAL_MOTOR_NEURONOPATHY')
  assert.equal(impairedLongAxon.circulatingNeurofilamentLightChainProxyTier, 'SEVERE_ACTIVE_DEGENERATION')
})

// ==========================================
// T-CLIN-115: Clinical Anticoagulation HAS-BLED vs CHA2DS2-VASc CDS Engine
// ==========================================
test('T-CLIN-115: CHA2DS2-VASc stroke risk, HAS-BLED score, Apixaban ABC dose reduction & mechanical valve contraindication', () => {
  // 1. Non-valvular AF patient with standard DOAC indication
  const standardAfib = evaluateAnticoagulationAfibSafety({
    patientId: 'PT-AF-001',
    ageYears: 72,
    biologicalSex: 'MALE',
    bodyWeightKg: 78,
    serumCreatinineMgDl: 1.1,
    hasCongestiveHeartFailure: true,
    hasHypertension: true,
    hasDiabetesMellitus: false,
    hasPriorStrokeTiaThromboembolism: false,
    hasVascularDisease: true,
    hasAbnormalRenalFunction: false,
    hasAbnormalLiverFunction: false,
    hasPriorMajorBleed: false,
    concomitantAntiplateletOrNsaidUse: false,
    alcoholAbuseHistory: false,
    hasMechanicalProstheticHeartValve: false,
    hasModerateToSevereMitralStenosis: false,
  }, afibAt)

  assert.equal(standardAfib.cha2ds2VascScore, 4) // CHF (1) + HTN (1) + Age 65-74 (1) + Vasc (1) = 4
  assert.equal(standardAfib.anticoagulationRecommendation.indicationStatus, 'STRONGLY_RECOMMENDED_CLASS_I')
  assert.equal(standardAfib.anticoagulationRecommendation.preferredAnticoagulantAgent, 'DIRECT_ORAL_ANTICOAGULANT_DOAC')
  assert.equal(standardAfib.anticoagulationRecommendation.recommendedDoacDosingGuidance.standardDose, '5 mg twice daily')
  assert.equal(standardAfib.truthClass, 'clinical_decision_support_guideline_proxy')
  assert.equal(standardAfib.auditDigestSha256.length, 64)

  // 2. Geriatric AF patient meeting Apixaban ABC dose-reduction criteria (Age >= 80, Weight <= 60 kg)
  const doseReducedPatient = evaluateAnticoagulationAfibSafety({
    patientId: 'PT-AF-002',
    ageYears: 83,
    biologicalSex: 'FEMALE',
    bodyWeightKg: 52,
    serumCreatinineMgDl: 1.2,
    hasCongestiveHeartFailure: false,
    hasHypertension: true,
    hasDiabetesMellitus: true,
    hasPriorStrokeTiaThromboembolism: false,
    hasVascularDisease: false,
    hasAbnormalRenalFunction: false,
    hasAbnormalLiverFunction: false,
    hasPriorMajorBleed: false,
    concomitantAntiplateletOrNsaidUse: false,
    alcoholAbuseHistory: false,
    hasMechanicalProstheticHeartValve: false,
    hasModerateToSevereMitralStenosis: false,
  }, afibAt)

  assert.equal(doseReducedPatient.anticoagulationRecommendation.indicationStatus, 'STRONGLY_RECOMMENDED_CLASS_I')
  assert.equal(doseReducedPatient.anticoagulationRecommendation.recommendedDoacDosingGuidance.standardDose, '2.5 mg twice daily')
  assert.ok(doseReducedPatient.anticoagulationRecommendation.recommendedDoacDosingGuidance.adjustedDoseReasoning?.includes('2 of 3 criteria'))

  // 3. Mechanical valve patient: DOAC strictly contraindicated, Warfarin mandatory
  const mechanicalValvePatient = evaluateAnticoagulationAfibSafety({
    patientId: 'PT-AF-003',
    ageYears: 62,
    biologicalSex: 'MALE',
    bodyWeightKg: 75,
    serumCreatinineMgDl: 0.9,
    hasCongestiveHeartFailure: false,
    hasHypertension: false,
    hasDiabetesMellitus: false,
    hasPriorStrokeTiaThromboembolism: false,
    hasVascularDisease: false,
    hasAbnormalRenalFunction: false,
    hasAbnormalLiverFunction: false,
    hasPriorMajorBleed: false,
    concomitantAntiplateletOrNsaidUse: false,
    alcoholAbuseHistory: false,
    hasMechanicalProstheticHeartValve: true,
    hasModerateToSevereMitralStenosis: false,
  }, afibAt)

  assert.equal(mechanicalValvePatient.anticoagulationRecommendation.indicationStatus, 'STRONGLY_RECOMMENDED_CLASS_I')
  assert.equal(mechanicalValvePatient.anticoagulationRecommendation.preferredAnticoagulantAgent, 'VITAMIN_K_ANTAGONIST_WARFARIN_ONLY')
  assert.ok(mechanicalValvePatient.clinicalSafetyBoundaryAlerts.some((a) => a.includes('DOACs are STRICTLY CONTRAINDICATED')))
  assert.equal(mechanicalValvePatient.requiresUrgentCardiologyReview, true)
})

// ==========================================
// T-CLIN-115 follow-up: sourced stroke-rate table, explicit clock, fail-closed input
// ==========================================
const afibBase = Object.freeze({
  patientId: 'synthetic-afib-patient', ageYears: 60, biologicalSex: 'MALE', bodyWeightKg: 80, serumCreatinineMgDl: 1.0,
  hasCongestiveHeartFailure: false, hasHypertension: false, hasDiabetesMellitus: false,
  hasPriorStrokeTiaThromboembolism: false, hasVascularDisease: false, hasAbnormalRenalFunction: false,
  hasAbnormalLiverFunction: false, hasPriorMajorBleed: false, concomitantAntiplateletOrNsaidUse: false,
  alcoholAbuseHistory: false, hasMechanicalProstheticHeartValve: false, hasModerateToSevereMitralStenosis: false,
})

function rejectsAfib(input, field, at = afibAt) {
  const before = structuredClone(input)
  assert.throws(() => evaluateAnticoagulationAfibSafety(input, at), {
    name: 'TypeError', message: `Invalid anticoagulation CDS input: ${field}`,
  })
  assert.deepEqual(input, before, 'rejection must not rewrite the patient input')
}

test('CHA2DS2-VASc stroke rate follows the ESC 2010 table for every score 0..9', () => {
  // Camm et al. 2010 (PMID 20802247) via Kosar et al. 2012 (PMC3418985) table 2, read 2026-12-12.
  assert.deepEqual([...CHA2DS2_VASC_ADJUSTED_STROKE_RATE_PERCENT_PER_YEAR], [0, 1.3, 2.2, 3.2, 4.0, 6.7, 9.8, 9.6, 6.7, 15.2])
  const factors = [
    { biologicalSex: 'FEMALE' }, { hasHypertension: true }, { hasDiabetesMellitus: true }, { hasVascularDisease: true },
    { hasCongestiveHeartFailure: true }, { ageYears: 80 }, { hasPriorStrokeTiaThromboembolism: true },
  ]
  // Cumulative scores: 1 (sex), 2, 3, 4, 5, 7 (age >= 75 replaces age 60 = 0), 9 (stroke +2).
  const expectedScores = [1, 2, 3, 4, 5, 7, 9]
  let input = { ...afibBase }
  assert.equal(evaluateAnticoagulationAfibSafety(input, afibAt).strokeRiskPercentagePerYear, 0)
  factors.forEach((factor, i) => {
    input = { ...input, ...factor }
    const r = evaluateAnticoagulationAfibSafety(input, afibAt)
    assert.equal(r.cha2ds2VascScore, expectedScores[i])
    assert.equal(r.strokeRiskPercentagePerYear, CHA2DS2_VASC_ADJUSTED_STROKE_RATE_PERCENT_PER_YEAR[expectedScores[i]])
  })
  // Regression: score 1 used to print 0.6 and score 8 used to print 9.6 (table shifted by one).
  const scoreOne = evaluateAnticoagulationAfibSafety({ ...afibBase, hasHypertension: true }, afibAt)
  assert.deepEqual([scoreOne.cha2ds2VascScore, scoreOne.strokeRiskPercentagePerYear], [1, 1.3])
  const scoreEight = evaluateAnticoagulationAfibSafety({ ...afibBase, ageYears: 80, hasHypertension: true,
    hasDiabetesMellitus: true, hasVascularDisease: true, hasCongestiveHeartFailure: true, hasPriorStrokeTiaThromboembolism: true }, afibAt)
  assert.deepEqual([scoreEight.cha2ds2VascScore, scoreEight.strokeRiskPercentagePerYear], [8, 6.7])
})

test('apixaban 2.5 mg needs two of three label criteria, each at its exact edge', () => {
  const dose = (patch) => evaluateAnticoagulationAfibSafety({ ...afibBase, hasHypertension: true, hasCongestiveHeartFailure: true, ...patch }, afibAt)
    .anticoagulationRecommendation.recommendedDoacDosingGuidance.standardDose
  assert.equal(dose({ ageYears: 80, bodyWeightKg: 60 }), '2.5 mg twice daily')
  assert.equal(dose({ ageYears: 80, serumCreatinineMgDl: 1.5 }), '2.5 mg twice daily')
  assert.equal(dose({ bodyWeightKg: 60, serumCreatinineMgDl: 1.5 }), '2.5 mg twice daily')
  // Paired: one step outside each edge leaves only one criterion.
  assert.equal(dose({ ageYears: 79.9, bodyWeightKg: 60 }), '5 mg twice daily')
  assert.equal(dose({ ageYears: 80, bodyWeightKg: 60.1 }), '5 mg twice daily')
  assert.equal(dose({ bodyWeightKg: 60, serumCreatinineMgDl: 1.49 }), '5 mg twice daily')
  assert.equal(dose({ ageYears: 80 }), '5 mg twice daily')
})

test('a prior major bleed escalates to review instead of an unsourced creatinine cut-off withholding anticoagulation', () => {
  const highRisk = { ...afibBase, ageYears: 76, hasHypertension: true, hasPriorMajorBleed: true }
  const r = evaluateAnticoagulationAfibSafety({ ...highRisk, serumCreatinineMgDl: 3.5 }, afibAt)
  assert.equal(r.anticoagulationRecommendation.indicationStatus, 'STRONGLY_RECOMMENDED_CLASS_I')
  assert.notEqual(r.anticoagulationRecommendation.indicationStatus, 'CONTRAINDICATED')
  assert.equal(r.requiresUrgentCardiologyReview, true)
  assert.ok(r.clinicalSafetyBoundaryAlerts.some((a) => a.startsWith('Prior major bleeding: this proxy does not decide')))
  // Paired: the same patient without a prior bleed gets no bleed alert.
  const noBleed = evaluateAnticoagulationAfibSafety({ ...highRisk, hasPriorMajorBleed: false, serumCreatinineMgDl: 3.5 }, afibAt)
  assert.ok(!noBleed.clinicalSafetyBoundaryAlerts.some((a) => a.startsWith('Prior major bleeding')))
  assert.equal(noBleed.requiresUrgentCardiologyReview, false)
})

test('the clock is explicit and deterministic', () => {
  const a = evaluateAnticoagulationAfibSafety(afibBase, afibAt)
  const b = evaluateAnticoagulationAfibSafety(afibBase, afibAt)
  assert.deepEqual(a, b)
  assert.equal(a.evaluatedAtIso, afibAt)
  // A missing clock no longer falls back to the wall clock (a default parameter would hide undefined, so call directly).
  assert.throws(() => evaluateAnticoagulationAfibSafety(afibBase), { name: 'TypeError', message: 'Invalid anticoagulation CDS input: evaluationIsoTimestamp' })
  for (const at of ['', '2026-12-12', '2026-13-01T00:00:00Z', 'not-a-date', null]) rejectsAfib(afibBase, 'evaluationIsoTimestamp', at)
})

test('missing or malformed risk factors fail closed instead of scoring as absent', () => {
  for (const input of [null, [], 'patient']) {
    assert.throws(() => evaluateAnticoagulationAfibSafety(input, afibAt), { name: 'TypeError', message: 'Invalid anticoagulation CDS input: input' })
  }
  for (const patientId of ['', '   ', 7, undefined]) rejectsAfib({ ...afibBase, patientId }, 'patientId')
  for (const biologicalSex of ['male', 'OTHER', undefined]) rejectsAfib({ ...afibBase, biologicalSex }, 'biologicalSex')
  for (const [field, bad, edges] of [
    ['ageYears', [17.9, 120.1, NaN, Infinity, '70', null], [18, 120]],
    ['bodyWeightKg', [19.9, 400.1, NaN, -1, '70'], [20, 400]],
    ['serumCreatinineMgDl', [0, 30.1, NaN, -0.5, '1.0'], [0.1, 30]],
    ['creatinineClearanceMlMin', [-0.1, 300.1, NaN, '60', null], [0, 300]],
  ]) {
    for (const value of bad) rejectsAfib({ ...afibBase, [field]: value }, field)
    for (const value of edges) assert.doesNotThrow(() => evaluateAnticoagulationAfibSafety({ ...afibBase, [field]: value }, afibAt))
  }
  for (const field of ['hasCongestiveHeartFailure', 'hasHypertension', 'hasDiabetesMellitus', 'hasPriorStrokeTiaThromboembolism',
    'hasVascularDisease', 'hasAbnormalRenalFunction', 'hasAbnormalLiverFunction', 'hasPriorMajorBleed',
    'concomitantAntiplateletOrNsaidUse', 'alcoholAbuseHistory', 'hasMechanicalProstheticHeartValve', 'hasModerateToSevereMitralStenosis']) {
    for (const value of [undefined, null, 'false', 0]) rejectsAfib({ ...afibBase, [field]: value }, field)
  }
  rejectsAfib({ ...afibBase, hasLabileInrIfOnVka: 'yes' }, 'hasLabileInrIfOnVka')
  assert.doesNotThrow(() => evaluateAnticoagulationAfibSafety({ ...afibBase, hasLabileInrIfOnVka: true }, afibAt))
  // Error text never carries the identifier.
  assert.throws(() => evaluateAnticoagulationAfibSafety({ ...afibBase, patientId: 'MRN-SECRET-123', ageYears: NaN }, afibAt),
    (e) => !String(e.message).includes('MRN-SECRET-123'))
})

// src/domains/clinical-operations/model/anticoagulationAfibRiskCds.ts
// T-CLIN-115: Clinical Anticoagulation HAS-BLED Bleeding vs CHA2DS2-VASc Thrombosis Balance CDS Engine
// Unreviewed guideline proxy. The sex-specific CHA2DS2-VASc indication cut-points below
// are not re-verified against a guideline in this module; only the sources named inline are.

import { sha256Hex } from './downstreamHilirisasiFhirPacsBridge.ts'
import { isValidIsoTimestamp } from '../../../shared/kernel/isoTimestamp.ts'

export type BiologicalSex = 'MALE' | 'FEMALE'

export interface PatientAfibRegimenInput {
  patientId: string
  ageYears: number
  biologicalSex: BiologicalSex
  bodyWeightKg: number
  serumCreatinineMgDl: number
  creatinineClearanceMlMin?: number
  hasCongestiveHeartFailure: boolean
  hasHypertension: boolean
  hasDiabetesMellitus: boolean
  hasPriorStrokeTiaThromboembolism: boolean
  hasVascularDisease: boolean // prior MI, peripheral artery disease, aortic plaque
  hasAbnormalRenalFunction: boolean
  hasAbnormalLiverFunction: boolean
  hasPriorMajorBleed: boolean
  hasLabileInrIfOnVka?: boolean
  concomitantAntiplateletOrNsaidUse: boolean
  alcoholAbuseHistory: boolean
  hasMechanicalProstheticHeartValve: boolean
  hasModerateToSevereMitralStenosis: boolean
}

export interface AnticoagulationDecisionEvaluation {
  patientId: string
  cha2ds2VascScore: number
  strokeRiskPercentagePerYear: number
  hasBledScore: number
  highBleedingRiskFlag: boolean // HAS-BLED >= 3
  anticoagulationRecommendation: {
    indicationStatus: 'STRONGLY_RECOMMENDED_CLASS_I' | 'CONSIDER_CLASS_IIA' | 'NOT_RECOMMENDED_LOW_RISK' | 'CONTRAINDICATED'
    preferredAnticoagulantAgent: 'DIRECT_ORAL_ANTICOAGULANT_DOAC' | 'VITAMIN_K_ANTAGONIST_WARFARIN_ONLY' | 'NO_ANTICOAGULATION'
    recommendedDoacDosingGuidance: {
      agent: 'APIXABAN' | 'RIVAROXABAN' | 'DABIGATRAN' | 'NONE'
      standardDose: string
      adjustedDoseReasoning?: string
    }
    modifiableBleedingRiskFactorsToCorrect: string[]
  }
  clinicalSafetyBoundaryAlerts: string[]
  requiresUrgentCardiologyReview: boolean
  truthClass: 'clinical_decision_support_guideline_proxy'
  clinically_reviewed: false
  neverManufacturesBiomarkers: true
  evaluatedAtIso: string
  auditDigestSha256: string
}

function computeDeterministicAuditDigest(payload: string): string {
  return sha256Hex(payload)
}

/**
 * Adjusted stroke rate (%/year) by CHA2DS2-VASc score 0..9, ESC 2010 AF guideline
 * (Camm et al., Eur Heart J 2010;31:2369-2429, PMID 20802247, DOI 10.1093/eurheartj/ehq278),
 * as reproduced in Kosar et al., Can Fam Physician 2012;58:850-858 (PMC3418985, table 2,
 * read 2026-12-12). The non-monotonic 7 -> 8 step is in the source (small strata), not a typo.
 */
export const CHA2DS2_VASC_ADJUSTED_STROKE_RATE_PERCENT_PER_YEAR = Object.freeze(
  [0, 1.3, 2.2, 3.2, 4.0, 6.7, 9.8, 9.6, 6.7, 15.2] as const,
)

const AFIB_BOOLEAN_FIELDS = [
  'hasCongestiveHeartFailure', 'hasHypertension', 'hasDiabetesMellitus', 'hasPriorStrokeTiaThromboembolism',
  'hasVascularDisease', 'hasAbnormalRenalFunction', 'hasAbnormalLiverFunction', 'hasPriorMajorBleed',
  'concomitantAntiplateletOrNsaidUse', 'alcoholAbuseHistory', 'hasMechanicalProstheticHeartValve',
  'hasModerateToSevereMitralStenosis',
] as const satisfies readonly (keyof PatientAfibRegimenInput)[]

function invalidAfibInput(field: string): never {
  // Never echo identifiers or measurements into errors/logs.
  throw new TypeError(`Invalid anticoagulation CDS input: ${field}`)
}

function requireFiniteInRange(value: unknown, field: string, minimum: number, maximum: number): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    invalidAfibInput(field)
  }
}

/** Fail closed: a missing or malformed risk factor must not silently score as absent (0 points). */
function validateAfibInput(input: PatientAfibRegimenInput, evaluationIsoTimestamp: string): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalidAfibInput('input')
  if (!isValidIsoTimestamp(evaluationIsoTimestamp)) invalidAfibInput('evaluationIsoTimestamp')
  if (typeof input.patientId !== 'string' || !input.patientId.trim()) invalidAfibInput('patientId')
  if (input.biologicalSex !== 'MALE' && input.biologicalSex !== 'FEMALE') invalidAfibInput('biologicalSex')
  // Numerical envelopes are implementation limits, not validated clinical ranges.
  requireFiniteInRange(input.ageYears, 'ageYears', 18, 120)
  requireFiniteInRange(input.bodyWeightKg, 'bodyWeightKg', 20, 400)
  requireFiniteInRange(input.serumCreatinineMgDl, 'serumCreatinineMgDl', 0.1, 30)
  if (input.creatinineClearanceMlMin !== undefined) {
    requireFiniteInRange(input.creatinineClearanceMlMin, 'creatinineClearanceMlMin', 0, 300)
  }
  for (const field of AFIB_BOOLEAN_FIELDS) {
    if (typeof input[field] !== 'boolean') invalidAfibInput(field)
  }
  if (input.hasLabileInrIfOnVka !== undefined && typeof input.hasLabileInrIfOnVka !== 'boolean') {
    invalidAfibInput('hasLabileInrIfOnVka')
  }
}

/**
 * Evaluates thromboembolic stroke risk (CHA2DS2-VASc) vs bleeding hazard (HAS-BLED) to guide oral anticoagulation in non-valvular and valvular AF.
 * The clock is explicit: there is no hidden `new Date()`. Invalid input throws before any recommendation exists.
 */
export function evaluateAnticoagulationAfibSafety(
  input: PatientAfibRegimenInput,
  evaluationIsoTimestamp: string
): AnticoagulationDecisionEvaluation {
  validateAfibInput(input, evaluationIsoTimestamp)
  const evaluatedAtIso = evaluationIsoTimestamp
  const alerts: string[] = []

  // 1. Calculate CHA2DS2-VASc Score
  let chaScore = 0
  if (input.hasCongestiveHeartFailure) chaScore += 1
  if (input.hasHypertension) chaScore += 1
  if (input.ageYears >= 75) {
    chaScore += 2
  } else if (input.ageYears >= 65) {
    chaScore += 1
  }
  if (input.hasDiabetesMellitus) chaScore += 1
  if (input.hasPriorStrokeTiaThromboembolism) chaScore += 2
  if (input.hasVascularDisease) chaScore += 1
  if (input.biologicalSex === 'FEMALE') chaScore += 1

  // Maximum possible score is 9, so the index is always within the sourced table.
  const annualStrokeRisk = CHA2DS2_VASC_ADJUSTED_STROKE_RATE_PERCENT_PER_YEAR[chaScore]

  // 2. Calculate HAS-BLED Score
  let hasBled = 0
  if (input.hasHypertension) hasBled += 1
  if (input.hasAbnormalRenalFunction) hasBled += 1
  if (input.hasAbnormalLiverFunction) hasBled += 1
  if (input.hasPriorStrokeTiaThromboembolism) hasBled += 1
  if (input.hasPriorMajorBleed) hasBled += 1
  if (input.hasLabileInrIfOnVka) hasBled += 1
  if (input.ageYears > 65) hasBled += 1
  if (input.concomitantAntiplateletOrNsaidUse) hasBled += 1
  if (input.alcoholAbuseHistory) hasBled += 1

  const isHighBleedRisk = hasBled >= 3
  if (isHighBleedRisk) {
    alerts.push(`High bleeding risk (HAS-BLED = ${hasBled} >= 3): frequent monitoring and aggressive correction of modifiable risk factors mandated.`)
  }

  // Modifiable bleeding factors
  const modifiableFactors: string[] = []
  if (input.hasHypertension) modifiableFactors.push('Tight blood pressure control (target SBP < 130 mmHg)')
  if (input.concomitantAntiplateletOrNsaidUse) modifiableFactors.push('Re-evaluate and discontinue unnecessary NSAIDs or antiplatelet agents')
  if (input.alcoholAbuseHistory) modifiableFactors.push('Counseling and cessation of high alcohol intake')
  if (input.hasLabileInrIfOnVka) modifiableFactors.push('Switch from Warfarin to DOAC if TTR < 70% and non-valvular')

  // 3. Valvular vs Non-Valvular Anticoagulation Determination
  const isValvular = input.hasMechanicalProstheticHeartValve || input.hasModerateToSevereMitralStenosis
  let agent: 'DIRECT_ORAL_ANTICOAGULANT_DOAC' | 'VITAMIN_K_ANTAGONIST_WARFARIN_ONLY' | 'NO_ANTICOAGULATION' = 'DIRECT_ORAL_ANTICOAGULANT_DOAC'

  if (isValvular) {
    agent = 'VITAMIN_K_ANTAGONIST_WARFARIN_ONLY'
    alerts.push('CRITICAL: Valvular AF with mechanical valve or moderate-severe mitral stenosis. DOACs are STRICTLY CONTRAINDICATED; Warfarin with INR target required.')
  }

  // 4. Recommendation thresholds (Class I vs Class IIa vs none)
  const isMale = input.biologicalSex === 'MALE'
  let indication: 'STRONGLY_RECOMMENDED_CLASS_I' | 'CONSIDER_CLASS_IIA' | 'NOT_RECOMMENDED_LOW_RISK' | 'CONTRAINDICATED' = 'NOT_RECOMMENDED_LOW_RISK'

  // A prior major bleed is a HAS-BLED item, not a label contraindication: the apixaban label
  // (FDA 202155 s039/s040, sect. 4, read 2026-12-12) contraindicates only active pathological
  // bleeding and severe hypersensitivity. The former "prior bleed + creatinine > 3.0 mg/dL ->
  // no anticoagulation" rule had no source, so it is escalated to a clinician instead.
  if (input.hasPriorMajorBleed) {
    alerts.push('Prior major bleeding: this proxy does not decide whether to withhold anticoagulation. Clinician review of bleed source and renal function required.')
  }
  if (isValvular) {
    indication = 'STRONGLY_RECOMMENDED_CLASS_I'
  } else if ((isMale && chaScore >= 2) || (!isMale && chaScore >= 3)) {
    indication = 'STRONGLY_RECOMMENDED_CLASS_I'
  } else if ((isMale && chaScore === 1) || (!isMale && chaScore === 2)) {
    indication = 'CONSIDER_CLASS_IIA'
  } else {
    indication = 'NOT_RECOMMENDED_LOW_RISK'
    agent = 'NO_ANTICOAGULATION'
  }

  // 5. Apixaban NVAF dose: 5 mg BID; 2.5 mg BID with >= 2 of age >= 80 y, weight <= 60 kg,
  //    serum creatinine >= 1.5 mg/dL (ELIQUIS label sect. 2.1, FDA 202155 s039/s040, read 2026-12-12).
  let doacChoice: 'APIXABAN' | 'RIVAROXABAN' | 'DABIGATRAN' | 'NONE' = 'APIXABAN'
  let standardDose = '5 mg twice daily'
  let doseReasoning: string | undefined = undefined

  if (agent === 'DIRECT_ORAL_ANTICOAGULANT_DOAC') {
    let apixabanDoseReductionCount = 0
    if (input.ageYears >= 80) apixabanDoseReductionCount++
    if (input.bodyWeightKg <= 60) apixabanDoseReductionCount++
    if (input.serumCreatinineMgDl >= 1.5) apixabanDoseReductionCount++

    if (apixabanDoseReductionCount >= 2) {
      standardDose = '2.5 mg twice daily'
      doseReasoning = `Dose reduced to 2.5 mg BID due to meeting ${apixabanDoseReductionCount} of 3 criteria (Age >= 80, Weight <= 60kg, Cr >= 1.5mg/dL)`
      alerts.push(`Apixaban dose reduction indicated: ${doseReasoning}`)
    }
  } else {
    doacChoice = 'NONE'
    standardDose = 'None (Warfarin or no anticoagulation indicated)'
  }

  const payloadToDigest = JSON.stringify({
    patientId: input.patientId,
    chaScore,
    hasBled,
    indication,
    agent,
    evaluatedAtIso,
  })
  const auditDigest = computeDeterministicAuditDigest(payloadToDigest)

  return {
    patientId: input.patientId,
    cha2ds2VascScore: chaScore,
    strokeRiskPercentagePerYear: annualStrokeRisk,
    hasBledScore: hasBled,
    highBleedingRiskFlag: isHighBleedRisk,
    anticoagulationRecommendation: {
      indicationStatus: indication,
      preferredAnticoagulantAgent: agent,
      recommendedDoacDosingGuidance: {
        agent: doacChoice,
        standardDose,
        adjustedDoseReasoning: doseReasoning,
      },
      modifiableBleedingRiskFactorsToCorrect: modifiableFactors,
    },
    clinicalSafetyBoundaryAlerts: alerts,
    requiresUrgentCardiologyReview: isValvular || input.hasPriorMajorBleed
      || (isHighBleedRisk && indication === 'STRONGLY_RECOMMENDED_CLASS_I'),
    truthClass: 'clinical_decision_support_guideline_proxy',
    clinically_reviewed: false,
    neverManufacturesBiomarkers: true,
    evaluatedAtIso,
    auditDigestSha256: auditDigest,
  }
}

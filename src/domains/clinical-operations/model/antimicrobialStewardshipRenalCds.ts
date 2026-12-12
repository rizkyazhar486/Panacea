// src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts
// T-CLIN-95: Clinical Antimicrobial Stewardship & Renal-Dosed Pathogen Sensitivity CDS Engine
// Aligned with IDSA Guidelines & Sanford Guide Renal Dosing Protocol

import { isValidIsoTimestamp } from '../../../shared/kernel/isoTimestamp.ts'

export type BiologicalSex = 'MALE' | 'FEMALE'

export type InfectionSyndrome =
  | 'HOSPITAL_ACQUIRED_PNEUMONIA'
  | 'COMPLICATED_URINARY_TRACT_INFECTION'
  | 'INTRA_ABDOMINAL_SEPSIS'
  | 'SKIN_SOFT_TISSUE_MRSA'
  | 'BACTEREMIA_SEPTIC_SHOCK'

export type PathogenProfile =
  | 'PSEUDOMONAS_AERUGINOSA'
  | 'METHICILLIN_RESISTANT_S_AUREUS_MRSA'
  | 'ESBL_PRODUCING_ENTEROBACTERALES'
  | 'ENTEROCOCCUS_FAECALIS'
  | 'STREPTOCOCCUS_PNEUMONIAE'
  | 'EMPIRIC_COVERAGE_NO_ISOLATE_YET'

export interface PatientRenalParameters {
  patientId: string
  ageYears: number
  sex: BiologicalSex
  weightKg: number
  serumCreatinineMgDl: number // normal 0.7 - 1.2 mg/dL
  /** Table 1 supplies no peritoneal dialysis regimen for meropenem. */
  isPeritonealDialysisDependent?: boolean
  /** Required explicitly: unknown dialysis status cannot authorize this non-dialysis proxy. */
  isHemodialysisDependent: boolean
}

export interface PrescribedAntimicrobialOrder {
  orderId: string
  antibioticName: 'VANCOMYCIN' | 'PIPERACILLIN_TAZOBACTAM' | 'MEROPENEM' | 'CEFEPIME' | 'CIPROFLOXACIN' | 'COLISTIN'
  requestedDoseMg: number
  requestedDoseIntervalHours: number // e.g. 8, 12, 24, 48 hours
  infectionSyndrome: InfectionSyndrome
  suspectedOrCulturedPathogen: PathogenProfile
  concomitantNephrotoxins?: string[] // e.g. ["PIPERACILLIN_TAZOBACTAM", "GENTAMICIN", "FUROSEMIDE", "CONTRAST_IV"]
}

export interface AntimicrobialStewardshipEvaluation {
  patientId: string
  orderId: string
  antibioticName: string
  calculatedCreatinineClearanceMlMin: number // Cockcroft-Gault
  renalFunctionCategory: 'NORMAL_FUNCTION' | 'MILD_IMPAIRMENT' | 'MODERATE_IMPAIRMENT' | 'SEVERE_IMPAIRMENT' | 'END_STAGE_ESRD'
  coverageConcordance: 'OPTIMAL_TARGETED' | 'ACCEPTABLE_EMPIRIC' | 'MISMATCH_INSUFFICIENT_SPECTRUM' | 'OVERLY_BROAD_DE_ESCALATE'
  dosingSafetyAlert: 'ORDER_REVIEW_REQUIRED' | 'SAFE_STANDARD_DOSING' | 'DOSE_REDUCTION_REQUIRED' | 'INTERVAL_EXTENSION_REQUIRED' | 'NEPHROTOXIC_SYNERGY_AVOID'
  recommendedDoseMg: number
  recommendedIntervalHours: number
  therapeuticDrugMonitoringRequired: boolean // e.g. Vancomycin trough or AUC24/MIC targeting
  nephrotoxicityWarningSummary?: string
  guidelineCitation: string
  requiresClinicianAcknowledgment: true
  truthClass: 'clinical_decision_support_guideline_proxy'
  clinically_reviewed: false
  neverManufacturesBiomarkers: true
  evaluatedAtIso: string
  /** No digest is supplied until a real audit attestation is implemented. */
  auditDigestSha256: null
  auditIntegrity: 'NOT_ATTESTED'
}

function invalidAntimicrobialInput(field: string): never {
  // Never include identifiers, measurements or clinical notes in errors/logs.
  throw new TypeError(`Invalid antimicrobial CDS input: ${field}`)
}

function requireNumber(value: unknown, field: string, minimum: number, maximum = Infinity): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    invalidAntimicrobialInput(field)
  }
}

/**
 * Unreviewed, non-prescriptive proxy using an explicit clock. Invalid inputs and
 * unsupported regimens throw before a dosing-safety result is produced.
 * CrCl = ((140 - ageYears) * weightKg) / (72 * ScrMgDl), x 0.85 for FEMALE.
 * Cockcroft & Gault (1976), Nephron 16:31-41, DOI:10.1159/000180580.
 * This estimates creatinine clearance, not measured GFR. The existing numerical
 * envelope below is an implementation limit, not a validated clinical range.
 * Neither this equation nor input validation validates the drug dosing rules.
 */
export function evaluateAntimicrobialStewardship(
  patient: PatientRenalParameters,
  order: PrescribedAntimicrobialOrder,
  evaluationIsoTimestamp: string
): AntimicrobialStewardshipEvaluation {
  if (!patient || typeof patient !== 'object' || Array.isArray(patient)) invalidAntimicrobialInput('patient')
  if (!order || typeof order !== 'object' || Array.isArray(order)) invalidAntimicrobialInput('order')
  if (!isValidIsoTimestamp(evaluationIsoTimestamp)) invalidAntimicrobialInput('evaluationIsoTimestamp')
  const evaluatedAtIso = evaluationIsoTimestamp

  if (typeof patient.patientId !== 'string' || !patient.patientId.trim()) invalidAntimicrobialInput('patientId')
  if (typeof order.orderId !== 'string' || !order.orderId.trim()) invalidAntimicrobialInput('orderId')
  requireNumber(patient.ageYears, 'ageYears', 18, 105)
  requireNumber(patient.weightKg, 'weightKg', 30, 220)
  requireNumber(patient.serumCreatinineMgDl, 'serumCreatinineMgDl', 0.3)
  if (patient.sex !== 'MALE' && patient.sex !== 'FEMALE') invalidAntimicrobialInput('sex')
  // No validated dialysis-specific regimen is implemented. Do not substitute
  // a creatinine-based non-dialysis schedule, even if calculated clearance is high.
  if (patient.isHemodialysisDependent !== false) {
    invalidAntimicrobialInput('isHemodialysisDependent')
  }
  if (!['VANCOMYCIN', 'PIPERACILLIN_TAZOBACTAM', 'MEROPENEM', 'CEFEPIME', 'CIPROFLOXACIN'].includes(order.antibioticName)) {
    invalidAntimicrobialInput('antibioticName')
  }
  if (!['HOSPITAL_ACQUIRED_PNEUMONIA', 'COMPLICATED_URINARY_TRACT_INFECTION', 'INTRA_ABDOMINAL_SEPSIS',
    'SKIN_SOFT_TISSUE_MRSA', 'BACTEREMIA_SEPTIC_SHOCK'].includes(order.infectionSyndrome)) {
    invalidAntimicrobialInput('infectionSyndrome')
  }
  if (!['PSEUDOMONAS_AERUGINOSA', 'METHICILLIN_RESISTANT_S_AUREUS_MRSA', 'ESBL_PRODUCING_ENTEROBACTERALES',
    'ENTEROCOCCUS_FAECALIS', 'STREPTOCOCCUS_PNEUMONIAE', 'EMPIRIC_COVERAGE_NO_ISOLATE_YET'].includes(order.suspectedOrCulturedPathogen)) {
    invalidAntimicrobialInput('suspectedOrCulturedPathogen')
  }
  requireNumber(order.requestedDoseMg, 'requestedDoseMg', Number.MIN_VALUE)
  requireNumber(order.requestedDoseIntervalHours, 'requestedDoseIntervalHours', Number.MIN_VALUE)
  if (order.concomitantNephrotoxins !== undefined
    && (!Array.isArray(order.concomitantNephrotoxins)
      || !Array.from(order.concomitantNephrotoxins).every((value) => typeof value === 'string' && value.trim()))) {
    invalidAntimicrobialInput('concomitantNephrotoxins')
  }

  // Cockcroft-Gault Equation: ((140 - age) * weight) / (72 * Scr) * (0.85 if female)
  const age = patient.ageYears
  const weight = patient.weightKg
  const scr = patient.serumCreatinineMgDl

  let crCl = ((140 - age) * weight) / (72 * scr)
  if (patient.sex === 'FEMALE') {
    crCl *= 0.85
  }
  const calcCrCl = Number(crCl.toFixed(1))

  // Renal function stage
  let renalCat: 'NORMAL_FUNCTION' | 'MILD_IMPAIRMENT' | 'MODERATE_IMPAIRMENT' | 'SEVERE_IMPAIRMENT' | 'END_STAGE_ESRD' = 'NORMAL_FUNCTION'
  if (patient.isHemodialysisDependent || calcCrCl < 15.0) {
    renalCat = 'END_STAGE_ESRD'
  } else if (calcCrCl < 30.0) {
    renalCat = 'SEVERE_IMPAIRMENT'
  } else if (calcCrCl < 60.0) {
    renalCat = 'MODERATE_IMPAIRMENT'
  } else if (calcCrCl < 90.0) {
    renalCat = 'MILD_IMPAIRMENT'
  } else {
    renalCat = 'NORMAL_FUNCTION'
  }

  // Dosing adjustment by antibiotic & CrCl
  let recDose = order.requestedDoseMg
  let recInterval = order.requestedDoseIntervalHours
  let doseAlert: AntimicrobialStewardshipEvaluation['dosingSafetyAlert'] = 'SAFE_STANDARD_DOSING'
  let tdmRequired = false
  let warningSummary: string | undefined = undefined

  switch (order.antibioticName) {
    case 'VANCOMYCIN':
      tdmRequired = true
      if (calcCrCl < 30.0) {
        recDose = 1000
        recInterval = 48
        doseAlert = 'INTERVAL_EXTENSION_REQUIRED'
      } else if (calcCrCl < 50.0) {
        recDose = 1000
        recInterval = 24
        doseAlert = 'INTERVAL_EXTENSION_REQUIRED'
      } else {
        recDose = 1000
        recInterval = 12
        doseAlert = 'SAFE_STANDARD_DOSING'
      }

      // Check synergy nephrotoxicity with Piperacillin-Tazobactam
      if (order.concomitantNephrotoxins && order.concomitantNephrotoxins.some((t) => t.toUpperCase().includes('PIPERACILLIN') || t.toUpperCase().includes('TAZOBAC'))) {
        doseAlert = 'NEPHROTOXIC_SYNERGY_AVOID'
        warningSummary = 'High risk of acute kidney injury (AKI) from concomitant Vancomycin + Piperacillin-Tazobactam synergy. Consider Cefepime or Meropenem alternative.'
      }
      break

    case 'MEROPENEM': {
      // FDA label, "Dosage Schedule for Adult Patients with Renal Impairment" (sect. 2.2),
      // DailyMed setid 12714f80-d6e5-4453-b66c-62f57c16ddfc, read 2026-12-12:
      // >50 recommended dose q8h; 26-50 recommended dose q12h; 10-25 one-half dose q12h;
      // <10 one-half dose q24h. The q24h band used to start at 15, and CrCl 50 used to fall into q8h.
      if (order.infectionSyndrome !== 'INTRA_ABDOMINAL_SEPSIS') invalidAntimicrobialInput('meropenemIndication')
      if (patient.isPeritonealDialysisDependent !== false) invalidAntimicrobialInput('isPeritonealDialysisDependent')
      // Table 1 specifies integer endpoints without a rounding rule between 25 and 26.
      // Discard binary floating-point noise only (e.g. 50.00000000000001).
      const labelClearance = Number(crCl.toPrecision(15))
      if (labelClearance > 25 && labelClearance < 26) invalidAntimicrobialInput('meropenemRenalBand')
      if (labelClearance < 10.0) {
        recDose = 500
        recInterval = 24
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else if (labelClearance < 26.0) {
        recDose = 500
        recInterval = 12
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else if (labelClearance <= 50.0) {
        recDose = 1000
        recInterval = 12
        doseAlert = 'INTERVAL_EXTENSION_REQUIRED'
      } else {
        recDose = 1000
        recInterval = 8
        doseAlert = order.requestedDoseMg === recDose && order.requestedDoseIntervalHours === recInterval
          ? 'SAFE_STANDARD_DOSING' : 'ORDER_REVIEW_REQUIRED'
      }
      break
    }

    case 'CEFEPIME':
      // Cefepime neurotoxicity risk in renal impairment without dose adjustment
      if (calcCrCl < 30.0) {
        recDose = 1000
        recInterval = 24
        doseAlert = 'INTERVAL_EXTENSION_REQUIRED'
        warningSummary = 'Unadjusted Cefepime in severe renal impairment causes drug accumulation and severe encephalopathy / non-convulsive status epilepticus.'
      } else if (calcCrCl < 60.0) {
        recDose = 1000
        recInterval = 12
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else {
        recDose = 2000
        recInterval = 8
        doseAlert = 'SAFE_STANDARD_DOSING'
      }
      break

    case 'PIPERACILLIN_TAZOBACTAM':
      if (calcCrCl < 20.0) {
        recDose = 2250
        recInterval = 8
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else if (calcCrCl <= 50.0) {
        recDose = 3375
        recInterval = 6
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else {
        recDose = 4500
        recInterval = 6
        doseAlert = 'SAFE_STANDARD_DOSING'
      }
      break

    case 'CIPROFLOXACIN':
      if (calcCrCl < 30.0) {
        recDose = 250
        recInterval = 12
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
      } else {
        recDose = 400
        recInterval = 12
        doseAlert = 'SAFE_STANDARD_DOSING'
      }
      break

    default:
      recDose = order.requestedDoseMg
      recInterval = order.requestedDoseIntervalHours
  }

  // Coverage Concordance
  let concordance: 'OPTIMAL_TARGETED' | 'ACCEPTABLE_EMPIRIC' | 'MISMATCH_INSUFFICIENT_SPECTRUM' | 'OVERLY_BROAD_DE_ESCALATE' = 'ACCEPTABLE_EMPIRIC'
  const path = order.suspectedOrCulturedPathogen
  const abx = order.antibioticName

  if (path === 'EMPIRIC_COVERAGE_NO_ISOLATE_YET') {
    concordance = 'ACCEPTABLE_EMPIRIC'
  } else if (path === 'METHICILLIN_RESISTANT_S_AUREUS_MRSA') {
    if (abx === 'VANCOMYCIN') {
      concordance = 'OPTIMAL_TARGETED'
    } else {
      concordance = 'MISMATCH_INSUFFICIENT_SPECTRUM'
    }
  } else if (path === 'PSEUDOMONAS_AERUGINOSA') {
    if (['PIPERACILLIN_TAZOBACTAM', 'MEROPENEM', 'CEFEPIME', 'CIPROFLOXACIN'].includes(abx)) {
      concordance = 'OPTIMAL_TARGETED'
    } else {
      concordance = 'MISMATCH_INSUFFICIENT_SPECTRUM'
    }
  } else if (path === 'ESBL_PRODUCING_ENTEROBACTERALES') {
    if (abx === 'MEROPENEM') {
      concordance = 'OPTIMAL_TARGETED'
    } else if (['PIPERACILLIN_TAZOBACTAM', 'CEFEPIME'].includes(abx)) {
      concordance = 'MISMATCH_INSUFFICIENT_SPECTRUM'
      warningSummary = (warningSummary ? warningSummary + ' ' : '') + 'ESBL isolate demonstrated: beta-lactamase hydrolysis renders piperacillin/cefepime subtherapeutic. Carbapenem indicated.'
    }
  } else if (path === 'STREPTOCOCCUS_PNEUMONIAE') {
    if (abx === 'MEROPENEM') {
      concordance = 'OVERLY_BROAD_DE_ESCALATE'
      warningSummary = (warningSummary ? warningSummary + ' ' : '') + 'Carbapenem stewardship: S. pneumoniae is fully susceptible to narrow-spectrum beta-lactams; recommend de-escalation.'
    } else {
      concordance = 'OPTIMAL_TARGETED'
    }
  }


  return {
    patientId: patient.patientId,
    orderId: order.orderId,
    antibioticName: order.antibioticName,
    calculatedCreatinineClearanceMlMin: calcCrCl,
    renalFunctionCategory: renalCat,
    coverageConcordance: concordance,
    dosingSafetyAlert: doseAlert,
    recommendedDoseMg: recDose,
    recommendedIntervalHours: recInterval,
    therapeuticDrugMonitoringRequired: tdmRequired,
    nephrotoxicityWarningSummary: warningSummary,
    guidelineCitation: abx === 'MEROPENEM'
      ? 'DailyMed meropenem for injection (IV), sections 2.1–2.2, Table 1: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=12714f80-d6e5-4453-b66c-62f57c16ddfc'
      : 'IDSA Guidance on Antimicrobial Stewardship & Sanford Guide to Antimicrobial Therapy 2026',
    requiresClinicianAcknowledgment: true,
    truthClass: 'clinical_decision_support_guideline_proxy',
    clinically_reviewed: false,
    neverManufacturesBiomarkers: true,
    evaluatedAtIso,
    auditDigestSha256: null,
    auditIntegrity: 'NOT_ATTESTED',
  }
}

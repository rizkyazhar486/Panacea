// src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts
// T-CLIN-95: Clinical Antimicrobial Stewardship & Renal-Dosed Pathogen Sensitivity CDS Engine
// Renal bands follow each drug's FDA label (DailyMed setids below); unreviewed, non-prescriptive proxy.

import { isValidIsoTimestamp } from '../../../shared/kernel/isoTimestamp.ts'
import { cockcroftGault } from '../../clinical-calculators/index.ts'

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

const LABEL_CITATION: Readonly<Record<Exclude<PrescribedAntimicrobialOrder['antibioticName'], 'COLISTIN'>, string>> = {
  MEROPENEM: 'meropenem for injection (IV), sections 2.1–2.2, Table 1: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=12714f80-d6e5-4453-b66c-62f57c16ddfc',
  CEFEPIME: 'cefepime for injection (Hikma), section 2.3, Table 2: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f64c181e-28c5-48ab-aa67-5ca0e3fd079c',
  PIPERACILLIN_TAZOBACTAM: 'Zosyn (Galaxy), section 2.4, Table 1: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8ab9d90d-2f7f-4599-a44f-3d0a8f8ab623',
  VANCOMYCIN: 'vancomycin hydrochloride for injection (Hikma), section 2.4: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8eccafe8-40c9-495a-872d-7f45a98ee759',
  CIPROFLOXACIN: 'ciprofloxacin in dextrose (Hospira), section 2.3, Table 4: https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=cbbbf939-3219-4515-a48e-ca264daa4d07',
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
  // Only the Zosyn label table has an unambiguous hemodialysis row; every other drug fails closed.
  const onHemodialysis = patient.isHemodialysisDependent === true
  if (patient.isHemodialysisDependent !== false
    && !(onHemodialysis && order.antibioticName === 'PIPERACILLIN_TAZOBACTAM')) {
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

  const age = patient.ageYears
  const weight = patient.weightKg
  const scr = patient.serumCreatinineMgDl

  // One Cockcroft-Gault implementation: the shared calculator engine (actual body weight).
  const cg = cockcroftGault({ age, weightKg: weight, heightCm: Number.NaN, scr, sex: patient.sex === 'FEMALE' ? 'F' : 'M', weightBasis: 'actual' })
  if (cg.crcl === null) invalidAntimicrobialInput('serumCreatinineMgDl')
  const crCl = cg.crcl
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

  // Label tables give integer endpoints without a rounding rule; discard binary noise only.
  const labelClearance = Number(crCl.toPrecision(15))
  const matchesOrder = (dose: number, hours: number) =>
    order.requestedDoseMg === dose && order.requestedDoseIntervalHours === hours
  const labelledAdjustment = (normal: readonly [number, number], adjusted: readonly [number, number]) => {
    recDose = adjusted[0]
    recInterval = adjusted[1]
    if (adjusted[0] !== normal[0]) doseAlert = 'DOSE_REDUCTION_REQUIRED'
    else if (adjusted[1] !== normal[1]) doseAlert = 'INTERVAL_EXTENSION_REQUIRED'
    else doseAlert = 'SAFE_STANDARD_DOSING'
  }

  switch (order.antibioticName) {
    case 'VANCOMYCIN':
      // FDA label sect. 2.4 (DailyMed setid 8eccafe8-40c9-495a-872d-7f45a98ee759, rev. 8/2025, read 2026-12-12)
      // gives no creatinine-clearance band table: "Dosage adjustment must be made ... with renal impairment",
      // "initial dose should be no less than 15 mg/kg", "Measure trough vancomycin serum concentrations to guide
      // therapy". The fixed 1 g q12/q24/q48 bands this proxy used to print had no label source and are withheld.
      tdmRequired = true
      recDose = order.requestedDoseMg
      recInterval = order.requestedDoseIntervalHours
      doseAlert = 'ORDER_REVIEW_REQUIRED'
      warningSummary = 'Vancomycin label sets no creatinine-clearance dose table; individualise by serum concentrations (pharmacist/TDM).'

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

    case 'CEFEPIME': {
      // FDA label sect. 2.3 Table 2 (DailyMed setid f64c181e-28c5-48ab-aa67-5ca0e3fd079c, Hikma, rev. 6/2025,
      // read 2026-12-12). Columns are keyed by the CrCl > 60 regimen, i.e. the ordered usual dose:
      // >60 | 30-60 | 11-29 | <11. CAPD and hemodialysis rows are not implemented here.
      if (patient.isPeritonealDialysisDependent !== false) invalidAntimicrobialInput('isPeritonealDialysisDependent')
      const columns: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
        [[500, 12], [500, 24], [500, 24], [250, 24]],
        [[1000, 12], [1000, 24], [500, 24], [250, 24]],
        [[2000, 12], [2000, 24], [1000, 24], [500, 24]],
        [[2000, 8], [2000, 12], [2000, 24], [1000, 24]],
      ]
      const column = columns.find((c) => matchesOrder(c[0][0], c[0][1]))
      if (!column) {
        recDose = order.requestedDoseMg
        recInterval = order.requestedDoseIntervalHours
        doseAlert = 'ORDER_REVIEW_REQUIRED'
        warningSummary = 'Ordered cefepime regimen is not a usual-dose column of the label renal table; no adjusted dose is computed.'
        break
      }
      if (labelClearance > 29 && labelClearance < 30) invalidAntimicrobialInput('cefepimeRenalBand')
      let band = 3
      if (labelClearance > 60) band = 0
      else if (labelClearance >= 30) band = 1
      else if (labelClearance >= 11) band = 2
      labelledAdjustment(column[0], column[band])
      if (band >= 2) {
        warningSummary = 'Unadjusted Cefepime in severe renal impairment causes drug accumulation and severe encephalopathy / non-convulsive status epilepticus.'
      }
      break
    }

    case 'PIPERACILLIN_TAZOBACTAM': {
      // FDA label sect. 2.4 Table 1 (Zosyn Galaxy, DailyMed setid 8ab9d90d-2f7f-4599-a44f-3d0a8f8ab623,
      // rev. 12/2022, read 2026-12-12), grams piperacillin/tazobactam: >40 | 20-40 | <20, with a separate
      // nosocomial-pneumonia column. The hemodialysis row is implemented below; the CAPD row is not (PD fails closed).
      if (patient.isPeritonealDialysisDependent !== false) invalidAntimicrobialInput('isPeritonealDialysisDependent')
      const pneumonia = order.infectionSyndrome === 'HOSPITAL_ACQUIRED_PNEUMONIA'
      if (onHemodialysis) {
        // Table 1 "Hemodialysis" row: 2.25 g q12h (all other indications) / 2.25 g q8h (nosocomial pneumonia),
        // footnote: 0.75 g after each hemodialysis session on hemodialysis days. Creatinine clearance is not used.
        recDose = 2250
        recInterval = pneumonia ? 8 : 12
        doseAlert = 'DOSE_REDUCTION_REQUIRED'
        warningSummary = 'Hemodialysis: label adds 0.75 g piperacillin-tazobactam after each hemodialysis session on dialysis days.'
        break
      }
      const column: ReadonlyArray<readonly [number, number]> = pneumonia
        ? [[4500, 6], [3375, 6], [2250, 6]]
        : [[3375, 6], [2250, 6], [2250, 8]]
      if (labelClearance > 40) {
        recDose = column[0][0]
        recInterval = column[0][1]
        doseAlert = matchesOrder(recDose, recInterval) ? 'SAFE_STANDARD_DOSING' : 'ORDER_REVIEW_REQUIRED'
      } else {
        labelledAdjustment(column[0], column[labelClearance >= 20 ? 1 : 2])
      }
      break
    }

    case 'CIPROFLOXACIN':
      // FDA label sect. 2.3 Table 4 (ciprofloxacin in dextrose, Hospira, DailyMed setid
      // cbbbf939-3219-4515-a48e-ca264daa4d07, rev. 9/2024, read 2026-12-12): >30 "See Usual Dosage";
      // 5-29 "200 to 400 mg every 18 to 24 hours". The same label's Highlights say "250 to 500 mg q 18 h"
      // for 5-29. The label gives ranges and disagrees with itself, so no single adjusted dose is printed.
      if (labelClearance > 29 && labelClearance <= 30) invalidAntimicrobialInput('ciprofloxacinRenalBand')
      if (labelClearance < 5) invalidAntimicrobialInput('ciprofloxacinRenalBand')
      recDose = order.requestedDoseMg
      recInterval = order.requestedDoseIntervalHours
      doseAlert = 'ORDER_REVIEW_REQUIRED'
      if (labelClearance < 30) {
        warningSummary = 'Ciprofloxacin label, CrCl 5-29: 200-400 mg every 18-24 h (Table 4) vs 250-500 mg q18h (Highlights); pharmacist review required.'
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
    guidelineCitation: `DailyMed ${LABEL_CITATION[abx as keyof typeof LABEL_CITATION]}`,
    requiresClinicianAcknowledgment: true,
    truthClass: 'clinical_decision_support_guideline_proxy',
    clinically_reviewed: false,
    neverManufacturesBiomarkers: true,
    evaluatedAtIso,
    auditDigestSha256: null,
    auditIntegrity: 'NOT_ATTESTED',
  }
}

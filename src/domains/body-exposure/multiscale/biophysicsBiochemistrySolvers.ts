/**
 * PanaceaMed OS — Universal Multiscale Biophysics, Electrophysiology & Biochemistry Solvers.
 *
 * Pure deterministic physical, chemical, electrophysiological, hemodynamic, respiratory, and renal
 * equations spanning Levels 02–11 of the Universal Multiscale Reality Architecture (Section VI).
 *
 * Scientific & Safety Guarantees:
 * - SI & clinical units are explicit on every input and output field.
 * - Non-finite, zero-denominator, or out-of-domain physical inputs fail closed (`ok: false`).
 * - Reference mechanistic computations only (`clinicallyReviewed: false`, `C6_DEFERRED`);
 *   never substitutes for patient-specific diagnostic measurements or prescribing decisions.
 */

import {
  DEFAULT_OXYGEN_CONTENT_CONVENTION,
  oxygenContentMlDl,
  type OxygenContentConventionId,
} from '../../../lib/physiology/oxygenContentConventions'

export const GAS_CONSTANT_R = 8.314462618 // J / (mol · K)
export const FARADAY_CONSTANT_F = 96485.33212 // C / mol
export const BODY_TEMP_K = 310.15 // 37.0 °C
export const WATER_VAPOR_PRESSURE_MMHG = 47.0 // saturated H2O vapor at 37 °C
export const VERIFIED_COMPUTATIONAL_SOLVER_COUNT = 10

export type SolverFailure = {
  readonly ok: false
  readonly reason: string
  readonly clinicallyReviewed: false
}

export interface SolverProvenance {
  readonly equation: string
  readonly source?: string
  readonly uncertaintyNote?: string
  readonly failureMode?: string
  readonly epistemicClass: 'mechanistic_reference_computation'
  readonly clinicallyReviewed: false
  readonly clinicalValidationPhase: 'C6_DEFERRED'
}

const pos = (x: number): boolean => typeof x === 'number' && Number.isFinite(x) && x > 0
const nonNeg = (x: number): boolean => typeof x === 'number' && Number.isFinite(x) && x >= 0
const fin = (x: number): boolean => typeof x === 'number' && Number.isFinite(x)
const r2 = (x: number): number => Number(x.toFixed(2))
const r3 = (x: number): number => Number(x.toFixed(3))

// ── 1. Nernst Equilibrium Potential: E = (RT / zF) * ln([C]out / [C]in) ─────
export type NernstResult =
  | {
      readonly ok: true
      readonly equilibriumPotentialMv: number
      readonly temperatureK: number
      readonly valenceZ: number
      readonly ratioOutOverIn: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeNernstPotentialMv(params: {
  readonly extracellularMm: number
  readonly intracellularMm: number
  readonly valenceZ: number
  readonly temperatureK?: number
}): NernstResult {
  const tempK = params.temperatureK === undefined ? BODY_TEMP_K : params.temperatureK
  if (!pos(params.extracellularMm) || !pos(params.intracellularMm) || !pos(tempK) || !fin(params.valenceZ) || params.valenceZ === 0) {
    return { ok: false, reason: 'Nernst potential requires positive concentrations, positive temperature (K), and non-zero ion valence z.', clinicallyReviewed: false }
  }
  const ratio = params.extracellularMm / params.intracellularMm
  const volts = ((GAS_CONSTANT_R * tempK) / (params.valenceZ * FARADAY_CONSTANT_F)) * Math.log(ratio)
  return {
    ok: true,
    equilibriumPotentialMv: r2(volts * 1000),
    temperatureK: r2(tempK),
    valenceZ: params.valenceZ,
    ratioOutOverIn: r3(ratio),
    provenance: {
      equation: 'E = (RT / zF) · ln([C]_out / [C]_in)',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 2. Goldman–Hodgkin–Katz Membrane Potential ──────────────────────────────
export type GhkResult =
  | {
      readonly ok: true
      readonly membranePotentialMv: number
      readonly temperatureK: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeGoldmanHodgkinKatzMv(params: {
  readonly pK: number
  readonly kOutMm: number
  readonly kInMm: number
  readonly pNa: number
  readonly naOutMm: number
  readonly naInMm: number
  readonly pCl: number
  readonly clOutMm: number
  readonly clInMm: number
  readonly temperatureK?: number
}): GhkResult {
  const tempK = params.temperatureK === undefined ? BODY_TEMP_K : params.temperatureK
  const nonNegVals = [params.pK, params.pNa, params.pCl, params.kOutMm, params.kInMm, params.naOutMm, params.naInMm, params.clOutMm, params.clInMm]
  if (!pos(tempK) || !nonNegVals.every(nonNeg)) {
    return { ok: false, reason: 'GHK equation requires non-negative permeabilities and ion concentrations with positive temperature (K).', clinicallyReviewed: false }
  }
  const num = params.pK * params.kOutMm + params.pNa * params.naOutMm + params.pCl * params.clInMm
  const den = params.pK * params.kInMm + params.pNa * params.naInMm + params.pCl * params.clOutMm
  if (!pos(num) || !pos(den)) {
    return { ok: false, reason: 'GHK numerator and denominator must both be strictly positive.', clinicallyReviewed: false }
  }
  const volts = ((GAS_CONSTANT_R * tempK) / FARADAY_CONSTANT_F) * Math.log(num / den)
  return {
    ok: true,
    membranePotentialMv: r2(volts * 1000),
    temperatureK: r2(tempK),
    provenance: {
      equation: 'Vm = (RT / F) · ln((PK[K]o + PNa[Na]o + PCl[Cl]i) / (PK[K]i + PNa[Na]i + PCl[Cl]o))',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 3. Gibbs Free Energy (Thermodynamic & Biochemical Reaction Quotient) ────
export type GibbsResult =
  | {
      readonly ok: true
      readonly deltaGKjPerMol: number
      readonly spontaneous: boolean
      readonly mode: 'enthalpy_entropy' | 'reaction_quotient'
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeGibbsFreeEnergyKjPerMol(
  params:
    | { readonly mode: 'enthalpy_entropy'; readonly deltaHKjPerMol: number; readonly deltaSJPerMolK: number; readonly temperatureK?: number }
    | { readonly mode: 'reaction_quotient'; readonly deltaG0PrimeKjPerMol: number; readonly reactionQuotientQ: number; readonly temperatureK?: number },
): GibbsResult {
  const tempK = params.temperatureK === undefined ? BODY_TEMP_K : params.temperatureK
  if (!pos(tempK)) {
    return { ok: false, reason: 'Temperature must be strictly positive in Kelvin.', clinicallyReviewed: false }
  }
  if (params.mode === 'enthalpy_entropy') {
    if (!fin(params.deltaHKjPerMol) || !fin(params.deltaSJPerMolK)) {
      return { ok: false, reason: 'Enthalpy and entropy inputs must be finite.', clinicallyReviewed: false }
    }
    const dg = params.deltaHKjPerMol - (tempK * params.deltaSJPerMolK) / 1000
    return {
      ok: true,
      deltaGKjPerMol: r2(dg),
      spontaneous: dg < 0,
      mode: 'enthalpy_entropy',
      provenance: {
        equation: 'ΔG = ΔH − TΔS',
        epistemicClass: 'mechanistic_reference_computation',
        clinicallyReviewed: false,
        clinicalValidationPhase: 'C6_DEFERRED',
      },
    }
  }
  if (!fin(params.deltaG0PrimeKjPerMol) || !pos(params.reactionQuotientQ)) {
    return { ok: false, reason: 'Standard ΔG°′ must be finite and reaction quotient Q must be strictly positive.', clinicallyReviewed: false }
  }
  const dg = params.deltaG0PrimeKjPerMol + ((GAS_CONSTANT_R * tempK) / 1000) * Math.log(params.reactionQuotientQ)
  return {
    ok: true,
    deltaGKjPerMol: r2(dg),
    spontaneous: dg < 0,
    mode: 'reaction_quotient',
    provenance: {
      equation: 'ΔG = ΔG°′ + RT · ln(Q)',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 4. Enzyme & Drug Target Inhibition Kinetics (Competitive / Noncompetitive / Irreversible Covalent) ─
export type InhibitionMode = 'none' | 'competitive' | 'noncompetitive' | 'irreversible_covalent'

export type EnzymeInhibitionResult =
  | {
      readonly ok: true
      readonly mode: InhibitionMode
      readonly effectiveVmax: number
      readonly effectiveKm: number
      readonly velocity: number
      readonly fractionalInhibitionPct: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeEnzymeInhibitionKinetics(params: {
  readonly substrateUm: number
  readonly vmaxUmPerMin: number
  readonly kmUm: number
  readonly mode: InhibitionMode
  readonly inhibitorUm?: number
  readonly kiUm?: number
  readonly covalentlyInactivatedFraction01?: number
}): EnzymeInhibitionResult {
  if (!nonNeg(params.substrateUm) || !pos(params.vmaxUmPerMin) || !pos(params.kmUm)) {
    return { ok: false, reason: 'Substrate must be non-negative and Vmax, Km must be strictly positive.', clinicallyReviewed: false }
  }
  const baseV = (params.vmaxUmPerMin * params.substrateUm) / (params.kmUm + params.substrateUm)
  let effVmax = params.vmaxUmPerMin
  let effKm = params.kmUm

  if (params.mode === 'competitive' || params.mode === 'noncompetitive') {
    const inh = params.inhibitorUm
    const ki = params.kiUm
    if (inh === undefined || ki === undefined || !nonNeg(inh) || !pos(ki)) {
      return { ok: false, reason: 'Reversible inhibition requires non-negative [I] and strictly positive Ki.', clinicallyReviewed: false }
    }
    const alpha = 1 + inh / ki
    if (params.mode === 'competitive') effKm = params.kmUm * alpha
    else effVmax = params.vmaxUmPerMin / alpha
  } else if (params.mode === 'irreversible_covalent') {
    const f = params.covalentlyInactivatedFraction01
    if (f === undefined || !fin(f) || f < 0 || f > 1) {
      return { ok: false, reason: 'Irreversible covalent inactivation fraction must be in [0, 1].', clinicallyReviewed: false }
    }
    effVmax = params.vmaxUmPerMin * (1 - f)
  }

  const vel = (effVmax * params.substrateUm) / (effKm + params.substrateUm)
  const inhibPct = baseV > 1e-9 ? ((baseV - vel) / baseV) * 100 : 0

  return {
    ok: true,
    mode: params.mode,
    effectiveVmax: r3(effVmax),
    effectiveKm: r3(effKm),
    velocity: r3(vel),
    fractionalInhibitionPct: r2(inhibPct),
    provenance: {
      equation: 'v = (Vmax_eff · [S]) / (Km_eff + [S])',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 5. Cardiac Hemodynamics & Hagen–Poiseuille Coronary / PCI Stenosis Physics ─
export type CardiacPciResult =
  | {
      readonly ok: true
      readonly strokeVolumeMl: number
      readonly cardiacOutputLPerMin: number
      readonly ejectionFractionPct: number
      readonly meanArterialPressureMmHg: number
      readonly svrDynSecPerCm5: number
      readonly residualRadiusFraction: number
      readonly poiseuilleRelativeFlow01: number
      readonly poiseuilleResistanceMultiplier: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeCardiacHemodynamicsAndPciFlow(params: {
  readonly heartRateBpm: number
  readonly edvMl: number
  readonly esvMl: number
  readonly systolicMmHg: number
  readonly diastolicMmHg: number
  readonly cvpMmHg: number
  readonly coronaryDiameterStenosis01: number
}): CardiacPciResult {
  if (
    !pos(params.heartRateBpm) ||
    !pos(params.edvMl) ||
    !nonNeg(params.esvMl) ||
    params.esvMl >= params.edvMl ||
    !pos(params.systolicMmHg) ||
    !pos(params.diastolicMmHg) ||
    params.diastolicMmHg >= params.systolicMmHg ||
    !fin(params.cvpMmHg) ||
    !fin(params.coronaryDiameterStenosis01) ||
    params.coronaryDiameterStenosis01 < 0 ||
    params.coronaryDiameterStenosis01 >= 0.99
  ) {
    return {
      ok: false,
      reason: 'Cardiac/PCI physics requires EDV > ESV >= 0, SBP > DBP > 0, HR > 0, and stenosis in [0, 0.99).',
      clinicallyReviewed: false,
    }
  }
  const sv = params.edvMl - params.esvMl
  const co = (params.heartRateBpm * sv) / 1000
  const ef = (sv / params.edvMl) * 100
  const map = params.diastolicMmHg + (params.systolicMmHg - params.diastolicMmHg) / 3
  const svr = (80 * (map - params.cvpMmHg)) / co
  const rFrac = 1 - params.coronaryDiameterStenosis01
  const qRel = Math.pow(rFrac, 4)
  const rMult = 1 / qRel

  return {
    ok: true,
    strokeVolumeMl: r2(sv),
    cardiacOutputLPerMin: r2(co),
    ejectionFractionPct: r2(ef),
    meanArterialPressureMmHg: r2(map),
    svrDynSecPerCm5: r2(svr),
    residualRadiusFraction: r3(rFrac),
    poiseuilleRelativeFlow01: Number(qRel.toFixed(4)),
    poiseuilleResistanceMultiplier: r2(rMult),
    provenance: {
      equation: 'CO = HR·(EDV−ESV); EF = SV/EDV; Poiseuille Q/Q0 = (1−s)⁴, R/R0 = (1−s)⁻⁴',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 6. Respiratory Alveolar Gas, Fick Diffusion, Hill O2 Binding & Henderson–Hasselbalch ─
export type RespiratoryGasResult =
  | {
      readonly ok: true
      readonly alveolarPO2MmHg: number
      readonly aaGradientMmHg: number
      readonly fickRelativeFlux: number
      readonly hemoglobinSaO2Pct: number
      readonly arterialPh: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeAlveolarGasAndFickDiffusion(params: {
  readonly fio2Fraction: number
  readonly patmMmHg: number
  readonly paCO2MmHg: number
  readonly paO2MmHg: number
  readonly respiratoryQuotient: number
  readonly barrierThicknessUm: number
  readonly surfaceAreaM2: number
  readonly hco3MeqPerL: number
  readonly p50MmHg?: number
  readonly hillN?: number
}): RespiratoryGasResult {
  const p50 = params.p50MmHg === undefined ? 26.8 : params.p50MmHg
  const hillN = params.hillN === undefined ? 2.7 : params.hillN
  if (
    !pos(params.fio2Fraction) ||
    params.fio2Fraction > 1 ||
    !fin(params.patmMmHg) ||
    params.patmMmHg <= WATER_VAPOR_PRESSURE_MMHG ||
    !pos(params.paCO2MmHg) ||
    !nonNeg(params.paO2MmHg) ||
    !pos(params.respiratoryQuotient) ||
    !pos(params.barrierThicknessUm) ||
    !pos(params.surfaceAreaM2) ||
    !pos(params.hco3MeqPerL) ||
    !pos(p50) ||
    !pos(hillN)
  ) {
    return { ok: false, reason: 'Alveolar/Fick gas model requires FiO2 in (0,1], Patm > 47 mmHg, and strictly positive physiological constants.', clinicallyReviewed: false }
  }
  const pAO2 = params.fio2Fraction * (params.patmMmHg - WATER_VAPOR_PRESSURE_MMHG) - params.paCO2MmHg / params.respiratoryQuotient
  const aaGrad = pAO2 - params.paO2MmHg
  // Relative Fick conductance scaled to standard 70 m² / 0.5 µm alveolar reference membrane
  const deltaP = Math.max(0, pAO2 - 40) // mixed venous PvO2 ~40 mmHg reference driving gradient
  const fickRel = (params.surfaceAreaM2 / 70) * (0.5 / params.barrierThicknessUm) * (deltaP / 60)
  const pPow = Math.pow(params.paO2MmHg, hillN)
  const sao2 = (pPow / (pPow + Math.pow(p50, hillN))) * 100
  const ph = 6.1 + Math.log10(params.hco3MeqPerL / (0.03 * params.paCO2MmHg))

  return {
    ok: true,
    alveolarPO2MmHg: r2(pAO2),
    aaGradientMmHg: r2(aaGrad),
    fickRelativeFlux: r3(fickRel),
    hemoglobinSaO2Pct: r2(sao2),
    arterialPh: r3(ph),
    provenance: {
      equation: 'PAO2 = FiO2(Patm−47) − PaCO2/R; J ∝ A·ΔP/Δx; SaO2 = PO2ⁿ/(PO2ⁿ+P50ⁿ); pH = 6.1 + log([HCO3⁻]/0.03·PaCO2)',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 7. Renal Starling Glomerular Filtration, Clearance & FENa ───────────────
export type RenalPhysiologyResult =
  | {
      readonly ok: true
      readonly netFiltrationPressureMmHg: number
      readonly gfrMlPerMin: number
      readonly clearanceMlPerMin: number
      readonly feNaPct: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeRenalGlomerularAndClearance(params: {
  readonly kfMlPerMinPerMmHg: number
  readonly pGcMmHg: number
  readonly pBsMmHg: number
  readonly piGcMmHg: number
  readonly piBsMmHg: number
  readonly urineConcX: number
  readonly plasmaConcX: number
  readonly urineFlowMlPerMin: number
  readonly urineNaMeqPerL: number
  readonly plasmaNaMeqPerL: number
  readonly urineCrMgPerDl: number
  readonly plasmaCrMgPerDl: number
}): RenalPhysiologyResult {
  if (
    !pos(params.kfMlPerMinPerMmHg) ||
    !nonNeg(params.pGcMmHg) ||
    !nonNeg(params.pBsMmHg) ||
    !nonNeg(params.piGcMmHg) ||
    !nonNeg(params.piBsMmHg) ||
    !nonNeg(params.urineConcX) ||
    !pos(params.plasmaConcX) ||
    !nonNeg(params.urineFlowMlPerMin) ||
    !nonNeg(params.urineNaMeqPerL) ||
    !pos(params.plasmaNaMeqPerL) ||
    !pos(params.urineCrMgPerDl) ||
    !pos(params.plasmaCrMgPerDl)
  ) {
    return { ok: false, reason: 'Renal filtration and clearance require positive Kf, plasma concentrations, and urine creatinine.', clinicallyReviewed: false }
  }
  const nfp = (params.pGcMmHg - params.pBsMmHg) - (params.piGcMmHg - params.piBsMmHg)
  const gfr = Math.max(0, params.kfMlPerMinPerMmHg * nfp)
  const clearance = (params.urineConcX * params.urineFlowMlPerMin) / params.plasmaConcX
  const feNa = ((params.urineNaMeqPerL * params.plasmaCrMgPerDl) / (params.plasmaNaMeqPerL * params.urineCrMgPerDl)) * 100

  return {
    ok: true,
    netFiltrationPressureMmHg: r2(nfp),
    gfrMlPerMin: r2(gfr),
    clearanceMlPerMin: r2(clearance),
    feNaPct: r2(feNa),
    provenance: {
      equation: 'GFR = Kf[(Pgc−Pbs)−(πgc−πbs)]; Cx = Ux·V/Px; FENa = (UNa·PCr)/(PNa·UCr)·100%',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 8. Receptor–Ligand Hill–Langmuir Binding & Immune-Escape Affinity Shift ──
export type ReceptorLigandBindingResult =
  | {
      readonly ok: true
      readonly wildTypeOccupancyPct: number
      readonly variantKdNm: number
      readonly variantOccupancyPct: number
      readonly occupancyDropPctPoints: number
      readonly standardDeltaGKjPerMol: number
      readonly variantDeltaDeltaGKjPerMol: number
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeReceptorLigandBinding(params: {
  readonly ligandConcNm: number
  readonly kdNm: number
  readonly hillCoefficient?: number
  readonly variantKdFoldShift?: number
  readonly temperatureK?: number
}): ReceptorLigandBindingResult {
  const hill = params.hillCoefficient === undefined ? 1.0 : params.hillCoefficient
  const foldShift = params.variantKdFoldShift === undefined ? 1.0 : params.variantKdFoldShift
  const tempK = params.temperatureK === undefined ? BODY_TEMP_K : params.temperatureK
  if (
    !nonNeg(params.ligandConcNm) ||
    !pos(params.kdNm) ||
    !pos(hill) ||
    hill > 4 ||
    !pos(foldShift) ||
    !pos(tempK)
  ) {
    return {
      ok: false,
      reason: 'Receptor–ligand binding requires [L] >= 0 nM, Kd > 0 nM, Hill n in (0, 4], Kd fold-shift > 0, and T > 0 K.',
      clinicallyReviewed: false,
    }
  }
  const lPow = Math.pow(params.ligandConcNm, hill)
  const wtPow = Math.pow(params.kdNm, hill)
  const varKd = params.kdNm * foldShift
  const varPow = Math.pow(varKd, hill)
  const wtOcc = lPow === 0 ? 0 : (lPow / (lPow + wtPow)) * 100
  const varOcc = lPow === 0 ? 0 : (lPow / (lPow + varPow)) * 100
  const rtKj = (GAS_CONSTANT_R * tempK) / 1000
  const dg0 = rtKj * Math.log(params.kdNm * 1e-9)
  const ddg0 = rtKj * Math.log(foldShift)

  return {
    ok: true,
    wildTypeOccupancyPct: r2(wtOcc),
    variantKdNm: r3(varKd),
    variantOccupancyPct: r2(varOcc),
    occupancyDropPctPoints: r2(wtOcc - varOcc),
    standardDeltaGKjPerMol: r2(dg0),
    variantDeltaDeltaGKjPerMol: r2(ddg0),
    provenance: {
      equation: 'θ = [L]ⁿ / ([L]ⁿ + Kdⁿ); ΔG° = RT·ln(Kd_M); ΔΔG° = RT·ln(Kd_var / Kd_wt)',
      source: "Janeway's Immunobiology 10e Ch. 4; Abbas Cellular & Molecular Immunology 10e; Goodman & Gilman 14e Ch. 3",
      uncertaintyNote: 'Equilibrium mass-action assumes non-depleting free ligand and homogeneous single-site affinity without multivalent avidity.',
      failureMode: 'Non-finite values, negative [L], Kd <= 0, Hill n outside (0,4], or T <= 0 fail closed.',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 9. Endocrine–Metabolic Insulin–Glucose Homeostasis & Renal SGLT2 Spillover ─
export type EndocrineMetabolicResult =
  | {
      readonly ok: true
      readonly fastingGlucoseMmolPerL: number
      readonly homaIr: number
      readonly homaBetaPct: number | null
      readonly homaBetaNote: string | null
      readonly filteredGlucoseLoadMgPerMin: number
      readonly effectiveTmGMgPerMin: number
      readonly reabsorbedGlucoseMgPerMin: number
      readonly glycosuriaMgPerMin: number
      readonly impliedRenalThresholdMgPerDl: number | null
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeEndocrineMetabolicHomeostasis(params: {
  readonly fastingGlucoseMgPerDl: number
  readonly fastingInsulinUuPerMl: number
  readonly gfrMlPerMin: number
  readonly sglt2InhibitionFraction01?: number
  readonly baselineTmGMgPerMin?: number
}): EndocrineMetabolicResult {
  const sglt2Block = params.sglt2InhibitionFraction01 === undefined ? 0 : params.sglt2InhibitionFraction01
  const baseTmG = params.baselineTmGMgPerMin === undefined ? 375 : params.baselineTmGMgPerMin
  if (
    !pos(params.fastingGlucoseMgPerDl) ||
    params.fastingGlucoseMgPerDl > 1500 ||
    !nonNeg(params.fastingInsulinUuPerMl) ||
    params.fastingInsulinUuPerMl > 500 ||
    !nonNeg(params.gfrMlPerMin) ||
    params.gfrMlPerMin > 250 ||
    !fin(sglt2Block) ||
    sglt2Block < 0 ||
    sglt2Block > 0.9 ||
    !pos(baseTmG)
  ) {
    return {
      ok: false,
      reason: 'Endocrine–metabolic model requires glucose in (0, 1500] mg/dL, insulin in [0, 500] µU/mL, GFR in [0, 250] mL/min, and SGLT2 block in [0, 0.9].',
      clinicallyReviewed: false,
    }
  }
  const glucoseMmol = params.fastingGlucoseMgPerDl / 18.0182
  const homaIr = (params.fastingGlucoseMgPerDl * params.fastingInsulinUuPerMl) / 405
  const homaBetaPct = params.fastingGlucoseMgPerDl > 63
    ? r2((360 * params.fastingInsulinUuPerMl) / (params.fastingGlucoseMgPerDl - 63))
    : null
  const homaBetaNote = homaBetaPct === null
    ? 'HOMA-%B denominator (Glucose − 63 mg/dL) is undefined at <= 63 mg/dL; withheld rather than extrapolated.'
    : null
  const filteredLoad = (params.gfrMlPerMin * params.fastingGlucoseMgPerDl) / 100
  // SGLT2 inhibition lowers total TmG up to ~55% net because S3-segment SGLT1 partially compensates (DeFronzo et al. 2013).
  const effectiveTmG = baseTmG * (1 - 0.55 * sglt2Block)
  const reabsorbed = Math.min(filteredLoad, effectiveTmG)
  const glycosuria = Math.max(0, filteredLoad - effectiveTmG)
  const threshold = params.gfrMlPerMin > 0 ? r2((effectiveTmG / params.gfrMlPerMin) * 100) : null

  return {
    ok: true,
    fastingGlucoseMmolPerL: r2(glucoseMmol),
    homaIr: r2(homaIr),
    homaBetaPct,
    homaBetaNote,
    filteredGlucoseLoadMgPerMin: r2(filteredLoad),
    effectiveTmGMgPerMin: r2(effectiveTmG),
    reabsorbedGlucoseMgPerMin: r2(reabsorbed),
    glycosuriaMgPerMin: r2(glycosuria),
    impliedRenalThresholdMgPerDl: threshold,
    provenance: {
      equation: 'HOMA-IR = (G·I)/405; HOMA-%B = 360·I/(G−63) [G>63]; Filtered = GFR·G/100; Glycosuria = max(0, Filtered − TmG_eff)',
      source: 'Matthews et al., Diabetologia 1985; Boron & Boulpaep Medical Physiology 3e Ch. 35; DeFronzo et al., Diabetes Care 2013',
      uncertaintyNote: 'Fasting steady-state HOMA and sharp-knee TmG omit nephron-heterogeneity splay (~180–200 mg/dL onset) and postprandial incretin dynamics.',
      failureMode: 'Out-of-domain values fail closed; HOMA-%B returns null at glucose <= 63 mg/dL to avoid singularity.',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

// ── 10. Coupled Cardiopulmonary–Hematologic–Renal–Metabolic Multiscale Cascade ─
export type RenalAutoregulationZone =
  | 'hypoperfusion_below_autoregulation'
  | 'autoregulatory_plateau'
  | 'hypertensive_breakthrough'

export type CoupledOrganCascadeResult =
  | {
      readonly ok: true
      readonly respiratory: {
        readonly alveolarPO2MmHg: number
        readonly capillaryPaO2MmHg: number
        readonly aaGradientMmHg: number
        readonly diffusingCapacityRel: number
        readonly arterialPh: number
        readonly bohrEffectiveP50MmHg: number
        readonly hemoglobinSaO2Pct: number
        readonly arterialCaO2MlPerDl: number
        readonly oxygenConventionId: OxygenContentConventionId
      }
      readonly cardiovascular: {
        readonly strokeVolumeMl: number
        readonly cardiacOutputLPerMin: number
        readonly ejectionFractionPct: number
        readonly meanArterialPressureMmHg: number
        readonly oxygenDeliveryDo2MlPerMin: number
        readonly oxygenExtractionRatioPct: number
        readonly mixedVenousCvO2MlPerDl: number
        readonly supplyDependentHypoxiaThresholdCrossed: boolean
        readonly coronaryPoiseuilleRelativeFlow01: number
      }
      readonly renal: {
        readonly autoregulationZone: RenalAutoregulationZone
        readonly coupledPGcMmHg: number
        readonly netFiltrationPressureMmHg: number
        readonly coupledGfrMlPerMin: number
      }
      readonly metabolic: {
        readonly filteredGlucoseLoadMgPerMin: number
        readonly effectiveTmGMgPerMin: number
        readonly glycosuriaMgPerMin: number
      }
      readonly provenance: SolverProvenance
    }
  | SolverFailure

export function computeCoupledOrganCascade(params: {
  readonly fio2Fraction: number
  readonly patmMmHg?: number
  readonly paCO2MmHg?: number
  readonly respiratoryQuotient?: number
  readonly barrierThicknessUm: number
  readonly surfaceAreaM2?: number
  readonly hco3MeqPerL?: number
  readonly hemoglobinGPerDl?: number
  readonly oxygenConventionId?: OxygenContentConventionId
  readonly heartRateBpm?: number
  readonly edvMl: number
  readonly esvMl: number
  readonly svrDynSecPerCm5: number
  readonly cvpMmHg?: number
  readonly coronaryDiameterStenosis01?: number
  readonly vo2MlPerMin?: number
  readonly kfMlPerMinPerMmHg?: number
  readonly pBsMmHg?: number
  readonly piGcMmHg?: number
  readonly fastingGlucoseMgPerDl?: number
  readonly sglt2InhibitionFraction01?: number
}): CoupledOrganCascadeResult {
  const patm = params.patmMmHg ?? 760
  const paCO2 = params.paCO2MmHg ?? 40
  const rq = params.respiratoryQuotient ?? 0.8
  const area = params.surfaceAreaM2 ?? 70
  const hco3 = params.hco3MeqPerL ?? 24
  const hb = params.hemoglobinGPerDl ?? 15
  const convId = params.oxygenConventionId ?? DEFAULT_OXYGEN_CONTENT_CONVENTION
  const hr = params.heartRateBpm ?? 72
  const cvp = params.cvpMmHg ?? 4
  const stenosis = params.coronaryDiameterStenosis01 ?? 0
  const vo2 = params.vo2MlPerMin ?? 250
  const kf = params.kfMlPerMinPerMmHg ?? 12.5
  const pBs = params.pBsMmHg ?? 15
  const piGc = params.piGcMmHg ?? 30
  const glucose = params.fastingGlucoseMgPerDl ?? 95
  const sglt2Block = params.sglt2InhibitionFraction01 ?? 0

  if (
    !pos(params.fio2Fraction) || params.fio2Fraction > 1 ||
    !fin(patm) || patm <= WATER_VAPOR_PRESSURE_MMHG || patm > 2280 ||
    !pos(paCO2) || paCO2 > 150 ||
    !pos(rq) || rq < 0.5 || rq > 1.2 ||
    !pos(params.barrierThicknessUm) || params.barrierThicknessUm < 0.1 || params.barrierThicknessUm > 10 ||
    !pos(area) || area < 5 || area > 120 ||
    !pos(hco3) || hco3 < 2 || hco3 > 60 ||
    !pos(hb) || hb < 1 || hb > 25 ||
    !pos(hr) || hr < 20 || hr > 240 ||
    !pos(params.edvMl) || params.edvMl < 20 || params.edvMl > 350 ||
    !fin(params.esvMl) || params.esvMl < 5 || params.esvMl >= params.edvMl ||
    !pos(params.svrDynSecPerCm5) || params.svrDynSecPerCm5 < 200 || params.svrDynSecPerCm5 > 4000 ||
    !fin(cvp) || cvp < -5 || cvp > 35 ||
    !fin(stenosis) || stenosis < 0 || stenosis >= 0.99 ||
    !pos(vo2) || vo2 < 20 || vo2 > 4000 ||
    !pos(kf) || !nonNeg(pBs) || !nonNeg(piGc)
  ) {
    return {
      ok: false,
      reason: 'Coupled cascade inputs out of physical/physiological domain; failed closed without extrapolation.',
      clinicallyReviewed: false,
    }
  }

  // 1. Respiratory -> Blood (Alveolar Gas -> Fick diffusion equilibration -> Bohr-shifted Hill -> Canonical CaO2)
  const pAO2 = params.fio2Fraction * (patm - WATER_VAPOR_PRESSURE_MMHG) - paCO2 / rq
  if (!pos(pAO2)) {
    return {
      ok: false,
      reason: 'Computed alveolar PAO2 is non-positive under the given FiO2, Patm, and PaCO2.',
      clinicallyReviewed: false,
    }
  }
  const dRel = (area / 70) * (0.5 / params.barrierThicknessUm)
  const eqFrac = 1 - Math.exp(-3.0 * dRel)
  const pvO2Ref = Math.min(40, pAO2)
  const paO2 = pvO2Ref + (pAO2 - pvO2Ref) * eqFrac
  const aaGrad = Math.max(0, pAO2 - paO2)
  const ph = 6.1 + Math.log10(hco3 / (0.03 * paCO2))
  const bohrP50 = Math.min(60, Math.max(12, 26.8 * Math.pow(10, 0.48 * (7.4 - ph))))
  const hillN = 2.7
  const pPow = Math.pow(paO2, hillN)
  const saO2Frac = pPow / (pPow + Math.pow(bohrP50, hillN))
  let caO2: number
  try {
    caO2 = oxygenContentMlDl(convId, { value: hb, unit: 'g/dL' }, saO2Frac, paO2)
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Invalid oxygen-content convention.', clinicallyReviewed: false }
  }

  // 2. Cardiovascular Perfusion & Global O2 Delivery
  const sv = params.edvMl - params.esvMl
  const co = (hr * sv) / 1000
  const ef = (sv / params.edvMl) * 100
  const map = cvp + (co * params.svrDynSecPerCm5) / 80
  const do2 = 10 * co * caO2
  const o2erFrac = Math.min(1, vo2 / do2)
  const cvO2 = Math.max(0, caO2 - vo2 / (10 * co))
  const criticalDo2 = Math.max(330, vo2 * 1.4)
  const coronaryQ = Math.pow(1 - stenosis, 4)

  // 3. Systemic MAP -> Renal Myogenic/TGF Autoregulation -> Starling GFR
  let zone: RenalAutoregulationZone
  let pGc: number
  if (map < 80) {
    zone = 'hypoperfusion_below_autoregulation'
    pGc = Math.max(15, 55 - 0.55 * (80 - map))
  } else if (map <= 160) {
    zone = 'autoregulatory_plateau'
    pGc = 55 + 0.05 * (map - 93)
  } else {
    zone = 'hypertensive_breakthrough'
    pGc = 58.35 + 0.35 * (map - 160)
  }
  const nfp = (pGc - pBs) - piGc
  const gfr = Math.max(0, kf * nfp)

  // 4. Renal GFR -> Metabolic Filtered Glucose & SGLT2 Coupling
  const met = computeEndocrineMetabolicHomeostasis({
    fastingGlucoseMgPerDl: glucose,
    fastingInsulinUuPerMl: 8,
    gfrMlPerMin: gfr,
    sglt2InhibitionFraction01: sglt2Block,
  })
  if (!met.ok) return met

  return {
    ok: true,
    respiratory: {
      alveolarPO2MmHg: r2(pAO2),
      capillaryPaO2MmHg: r2(paO2),
      aaGradientMmHg: r2(aaGrad),
      diffusingCapacityRel: r3(dRel),
      arterialPh: r3(ph),
      bohrEffectiveP50MmHg: r2(bohrP50),
      hemoglobinSaO2Pct: r2(saO2Frac * 100),
      arterialCaO2MlPerDl: r2(caO2),
      oxygenConventionId: convId,
    },
    cardiovascular: {
      strokeVolumeMl: r2(sv),
      cardiacOutputLPerMin: r2(co),
      ejectionFractionPct: r2(ef),
      meanArterialPressureMmHg: r2(map),
      oxygenDeliveryDo2MlPerMin: r2(do2),
      oxygenExtractionRatioPct: r2(o2erFrac * 100),
      mixedVenousCvO2MlPerDl: r2(cvO2),
      supplyDependentHypoxiaThresholdCrossed: do2 < criticalDo2,
      coronaryPoiseuilleRelativeFlow01: Number(coronaryQ.toFixed(4)),
    },
    renal: {
      autoregulationZone: zone,
      coupledPGcMmHg: r2(pGc),
      netFiltrationPressureMmHg: r2(nfp),
      coupledGfrMlPerMin: r2(gfr),
    },
    metabolic: {
      filteredGlucoseLoadMgPerMin: met.filteredGlucoseLoadMgPerMin,
      effectiveTmGMgPerMin: met.effectiveTmGMgPerMin,
      glycosuriaMgPerMin: met.glycosuriaMgPerMin,
    },
    provenance: {
      equation: 'PAO2 -> Fick PaO2 -> Bohr P50(pH) -> Hill SaO2 -> CaO2(canonical) -> DO2=10·CO·CaO2 -> MAP(CO,SVR) -> Renal Autoregulation Pgc(MAP) -> Starling GFR -> SGLT2 Filtered Glucose',
      source: 'West Respiratory Physiology 11e; Boron & Boulpaep 3e; Guyton & Hall 14e; StatPearls Oxygen Transport (PMID 30855920)',
      uncertaintyNote: 'Lumped steady-state cross-system mechanistic model; omits baroreflex time dynamics, V/Q shunt heterogeneity, and individual comorbidities.',
      failureMode: 'Any out-of-domain physical parameter, non-positive PAO2, EDV <= ESV, or non-executable oxygen convention fails closed.',
      epistemicClass: 'mechanistic_reference_computation',
      clinicallyReviewed: false,
      clinicalValidationPhase: 'C6_DEFERRED',
    },
  }
}

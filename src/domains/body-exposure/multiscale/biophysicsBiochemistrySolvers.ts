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

export const GAS_CONSTANT_R = 8.314462618 // J / (mol · K)
export const FARADAY_CONSTANT_F = 96485.33212 // C / mol
export const BODY_TEMP_K = 310.15 // 37.0 °C
export const WATER_VAPOR_PRESSURE_MMHG = 47.0 // saturated H2O vapor at 37 °C

export type SolverFailure = {
  readonly ok: false
  readonly reason: string
  readonly clinicallyReviewed: false
}

export interface SolverProvenance {
  readonly equation: string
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

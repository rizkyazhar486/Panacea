/**
 * Pure mechanistic Molecular Pharmacology, RK4 Pharmacokinetics, and Coupled Physiology ODE solvers.
 * Strict invariants: deterministic pure math (no DOM/clock/RNG/fetch), fail-closed abstention on invalid inputs,
 * explicit research-only truthClass and clinicallyReviewed=false boundaries.
 */

import {
  DEFAULT_OXYGEN_CONTENT_CONVENTION,
  oxygenContentMlDl,
  type OxygenContentConventionId,
} from '../../lib/physiology/oxygenContentConventions'

export interface DomainEstimateProvenance {
  readonly truthClass: 'mechanistic_model_estimate'
  readonly clinicallyReviewed: false
  readonly regulatoryStatus: 'research_non_clinical_only'
}

const PROVENANCE: DomainEstimateProvenance = {
  truthClass: 'mechanistic_model_estimate',
  clinicallyReviewed: false,
  regulatoryStatus: 'research_non_clinical_only',
}

function allFinite(...values: readonly number[]): boolean {
  return values.every((v) => Number.isFinite(v))
}

function stepRk4(
  y: readonly number[],
  t: number,
  dt: number,
  deriv: (state: readonly number[], time: number) => readonly number[],
): number[] {
  const k1 = deriv(y, t)
  const y2 = y.map((v, i) => v + 0.5 * dt * k1[i])
  const k2 = deriv(y2, t + 0.5 * dt)
  const y3 = y.map((v, i) => v + 0.5 * dt * k2[i])
  const k3 = deriv(y3, t + 0.5 * dt)
  const y4 = y.map((v, i) => v + dt * k3[i])
  const k4 = deriv(y4, t + dt)
  return y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]))
}

export interface MichaelisMentenInput {
  readonly substrateConcentrationUm: number
  readonly vmaxUmPerMin: number
  readonly kmUm: number
  readonly competitiveInhibitorUm?: number
  readonly kiUm?: number
}

export type MichaelisMentenResult =
  | (DomainEstimateProvenance & {
      readonly status: 'COMPUTED'
      readonly apparentKmUm: number
      readonly velocityUmPerMin: number
      readonly saturationFraction: number
    })
  | (DomainEstimateProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

export function solveMichaelisMenten(input: MichaelisMentenInput): MichaelisMentenResult {
  const inh = input.competitiveInhibitorUm ?? 0
  const ki = input.kiUm ?? 1
  if (!allFinite(input.substrateConcentrationUm, input.vmaxUmPerMin, input.kmUm, inh, ki)) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'non_finite_kinetics_input' }
  }
  if (input.substrateConcentrationUm < 0 || input.vmaxUmPerMin <= 0 || input.kmUm <= 0 || inh < 0 || (inh > 0 && ki <= 0)) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'out_of_domain_kinetics_parameter' }
  }
  const apparentKmUm = inh > 0 ? input.kmUm * (1 + inh / ki) : input.kmUm
  const saturationFraction = input.substrateConcentrationUm / (apparentKmUm + input.substrateConcentrationUm)
  return {
    ...PROVENANCE,
    status: 'COMPUTED',
    apparentKmUm,
    velocityUmPerMin: input.vmaxUmPerMin * saturationFraction,
    saturationFraction,
  }
}

export interface ReceptorOccupancyInput {
  readonly ligandConcentrationNm: number
  readonly kdNm: number
  readonly hillCoefficient: number
  readonly emaxPercent: number
  readonly baselinePercent?: number
}

export type ReceptorOccupancyResult =
  | (DomainEstimateProvenance & {
      readonly status: 'COMPUTED'
      readonly occupancyFraction: number
      readonly effectPercent: number
    })
  | (DomainEstimateProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

export function solveReceptorOccupancy(input: ReceptorOccupancyInput): ReceptorOccupancyResult {
  const baseline = input.baselinePercent ?? 0
  if (!allFinite(input.ligandConcentrationNm, input.kdNm, input.hillCoefficient, input.emaxPercent, baseline)) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'non_finite_receptor_input' }
  }
  if (input.ligandConcentrationNm < 0 || input.kdNm <= 0 || input.hillCoefficient <= 0 || input.hillCoefficient > 8 || input.emaxPercent < 0) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'out_of_domain_receptor_parameter' }
  }
  const cN = Math.pow(input.ligandConcentrationNm, input.hillCoefficient)
  const kdN = Math.pow(input.kdNm, input.hillCoefficient)
  const occupancyFraction = cN / (kdN + cN)
  return {
    ...PROVENANCE,
    status: 'COMPUTED',
    occupancyFraction,
    effectPercent: baseline + input.emaxPercent * occupancyFraction,
  }
}

export type PharmacokineticsRk4Input =
  | {
      readonly mode: 'one_compartment_iv_bolus'
      readonly doseMg: number
      readonly clearanceLPerH: number
      readonly volumeL: number
      readonly horizonHours: number
      readonly stepHours: number
    }
  | {
      readonly mode: 'one_compartment_oral'
      readonly doseMg: number
      readonly bioavailabilityF: number
      readonly absorptionRateKaPerH: number
      readonly clearanceLPerH: number
      readonly volumeL: number
      readonly horizonHours: number
      readonly stepHours: number
    }
  | {
      readonly mode: 'two_compartment_iv'
      readonly doseMg: number
      readonly clearanceLPerH: number
      readonly volumeCentralL: number
      readonly intercompartmentClearanceQ: number
      readonly volumePeripheralL: number
      readonly horizonHours: number
      readonly stepHours: number
    }

export interface PkTrajectorySample {
  readonly tHours: number
  readonly concentrationMgPerL: number
  readonly peripheralAmountMg?: number
  readonly analyticalMgPerL?: number
  readonly massBalanceRelError: number
}

export type PharmacokineticsRk4Result =
  | (DomainEstimateProvenance & {
      readonly status: 'COMPUTED'
      readonly solver: 'RK4'
      readonly stepSizeHours: number
      readonly samples: readonly PkTrajectorySample[]
      readonly cMaxMgPerL: number
      readonly tMaxHours: number
      readonly aucTrapMgHPerL: number
      readonly maxAnalyticalAbsError: number | null
      readonly maxMassBalanceRelError: number
    })
  | (DomainEstimateProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

export function simulatePharmacokineticsRk4(input: PharmacokineticsRk4Input): PharmacokineticsRk4Result {
  if (!allFinite(input.doseMg, input.horizonHours, input.stepHours) || input.doseMg <= 0 || input.horizonHours <= 0 || input.stepHours <= 0 || input.stepHours > input.horizonHours) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'invalid_pk_horizon_or_dose' }
  }
  const steps = Math.max(1, Math.round(input.horizonHours / input.stepHours))
  if (steps > 200_000) return { ...PROVENANCE, status: 'ABSTAINED', reason: 'step_count_exceeds_safety_budget' }
  const dt = input.horizonHours / steps

  let state: number[]
  let totalDoseExpected: number
  let deriv: (y: readonly number[], t: number) => readonly number[]
  let volumeCentral: number
  let analyticalAt: ((t: number) => number) | null = null

  if (input.mode === 'one_compartment_iv_bolus') {
    if (!allFinite(input.clearanceLPerH, input.volumeL) || input.clearanceLPerH < 0 || input.volumeL <= 0) {
      return { ...PROVENANCE, status: 'ABSTAINED', reason: 'invalid_one_comp_iv_params' }
    }
    const ke = input.clearanceLPerH / input.volumeL
    volumeCentral = input.volumeL
    totalDoseExpected = input.doseMg
    state = [input.doseMg, 0]
    deriv = ([a]) => [-ke * a, ke * a]
    analyticalAt = (t) => (input.doseMg / input.volumeL) * Math.exp(-ke * t)
  } else if (input.mode === 'one_compartment_oral') {
    if (!allFinite(input.bioavailabilityF, input.absorptionRateKaPerH, input.clearanceLPerH, input.volumeL) ||
      input.bioavailabilityF <= 0 || input.bioavailabilityF > 1 || input.absorptionRateKaPerH <= 0 || input.clearanceLPerH < 0 || input.volumeL <= 0) {
      return { ...PROVENANCE, status: 'ABSTAINED', reason: 'invalid_one_comp_oral_params' }
    }
    const ka = input.absorptionRateKaPerH
    const ke = input.clearanceLPerH / input.volumeL
    volumeCentral = input.volumeL
    totalDoseExpected = input.bioavailabilityF * input.doseMg
    state = [totalDoseExpected, 0, 0]
    deriv = ([gut, cent]) => [-ka * gut, ka * gut - ke * cent, ke * cent]
    analyticalAt = (t) => {
      if (Math.abs(ka - ke) < 1e-6) return ((totalDoseExpected * ka) / volumeCentral) * t * Math.exp(-ka * t)
      return ((totalDoseExpected * ka) / (volumeCentral * (ka - ke))) * (Math.exp(-ke * t) - Math.exp(-ka * t))
    }
  } else {
    if (!allFinite(input.clearanceLPerH, input.volumeCentralL, input.intercompartmentClearanceQ, input.volumePeripheralL) ||
      input.clearanceLPerH < 0 || input.volumeCentralL <= 0 || input.intercompartmentClearanceQ < 0 || input.volumePeripheralL <= 0) {
      return { ...PROVENANCE, status: 'ABSTAINED', reason: 'invalid_two_comp_params' }
    }
    const ke = input.clearanceLPerH / input.volumeCentralL
    const k12 = input.intercompartmentClearanceQ / input.volumeCentralL
    const k21 = input.intercompartmentClearanceQ / input.volumePeripheralL
    volumeCentral = input.volumeCentralL
    totalDoseExpected = input.doseMg
    state = [input.doseMg, 0, 0]
    deriv = ([a1, a2]) => [-(ke + k12) * a1 + k21 * a2, k12 * a1 - k21 * a2, ke * a1]
  }

  const samples: PkTrajectorySample[] = []
  let maxAnalyticalAbsError = analyticalAt ? 0 : null
  let maxMassBalanceRelError = 0
  let cMaxMgPerL = -1
  let tMaxHours = 0
  let aucTrapMgHPerL = 0

  const recordPoint = (tHours: number, y: readonly number[]) => {
    const centralAmt = input.mode === 'one_compartment_oral' ? y[1] : y[0]
    const conc = centralAmt / volumeCentral
    const massTotal = y.reduce((a, b) => a + b, 0)
    const massErr = Math.abs(massTotal - totalDoseExpected) / totalDoseExpected
    if (massErr > maxMassBalanceRelError) maxMassBalanceRelError = massErr
    let analytical: number | undefined
    if (analyticalAt) {
      analytical = analyticalAt(tHours)
      const absErr = Math.abs(conc - analytical)
      if (maxAnalyticalAbsError !== null && absErr > maxAnalyticalAbsError) maxAnalyticalAbsError = absErr
    }
    if (conc > cMaxMgPerL) {
      cMaxMgPerL = conc
      tMaxHours = tHours
    }
    const prev = samples[samples.length - 1]
    if (prev) aucTrapMgHPerL += 0.5 * (prev.concentrationMgPerL + conc) * (tHours - prev.tHours)
    samples.push({
      tHours,
      concentrationMgPerL: conc,
      ...(input.mode === 'two_compartment_iv' ? { peripheralAmountMg: y[1] } : {}),
      ...(analytical !== undefined ? { analyticalMgPerL: analytical } : {}),
      massBalanceRelError: massErr,
    })
  }

  recordPoint(0, state)
  for (let i = 1; i <= steps; i++) {
    const tPrev = (i - 1) * dt
    state = stepRk4(state, tPrev, dt, deriv)
    recordPoint(i * dt, state)
  }

  return {
    ...PROVENANCE,
    status: 'COMPUTED',
    solver: 'RK4',
    stepSizeHours: dt,
    samples,
    cMaxMgPerL,
    tMaxHours,
    aucTrapMgHPerL,
    maxAnalyticalAbsError,
    maxMassBalanceRelError,
  }
}

export interface CoupledPhysiologyInput {
  readonly heartRateBpm: number
  readonly strokeVolumeMl: number
  readonly cvpMmHg: number
  readonly baselineSvrMmHgMinPerL: number
  readonly baselineRadiusMm: number
  readonly actualRadiusMm: number
  readonly hemoglobinGPerDl: number
  readonly saO2Fraction: number
  readonly paO2MmHg: number
  readonly svO2Fraction: number
  readonly basalGlucoseMgDl?: number
  readonly basalInsulinUUmL?: number
  readonly glucoseLoadMgDl?: number
  readonly insulinBolusUUmL?: number
  readonly horizonMin?: number
  readonly stepMin?: number
}

export type CoupledPhysiologyResult =
  | (DomainEstimateProvenance & {
      readonly status: 'COMPUTED'
      readonly oxygenContentConventionId: OxygenContentConventionId
      readonly cardiacOutputLPerMin: number
      readonly poiseuilleResistanceMultiplier: number
      readonly effectiveSvrMmHgMinPerL: number
      readonly meanArterialPressureMmHg: number
      readonly arterialO2ContentMlPerDl: number
      readonly oxygenDeliveryDo2MlPerMin: number
      readonly fickVo2MlPerMin: number
      readonly peakGlucoseMgDl: number
      readonly finalGlucoseMgDl: number
      readonly glucoseTrajectory: readonly { readonly tMin: number; readonly glucoseMgDl: number; readonly insulinUUmL: number }[]
    })
  | (DomainEstimateProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

export function simulateCoupledPhysiologyStateSpace(input: CoupledPhysiologyInput): CoupledPhysiologyResult {
  const gb = input.basalGlucoseMgDl ?? 90
  const ib = input.basalInsulinUUmL ?? 10
  const glucoseLoad = input.glucoseLoadMgDl ?? 0
  const insulinBolus = input.insulinBolusUUmL ?? 0
  const horizonMin = input.horizonMin ?? 120
  const stepMin = input.stepMin ?? 1
  if (!allFinite(
    input.heartRateBpm, input.strokeVolumeMl, input.cvpMmHg, input.baselineSvrMmHgMinPerL,
    input.baselineRadiusMm, input.actualRadiusMm, input.hemoglobinGPerDl,
    input.saO2Fraction, input.paO2MmHg, input.svO2Fraction,
    gb, ib, glucoseLoad, insulinBolus, horizonMin, stepMin,
  )) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'non_finite_physiology_input' }
  }
  if (
    input.heartRateBpm < 20 || input.heartRateBpm > 240 ||
    input.strokeVolumeMl < 10 || input.strokeVolumeMl > 200 ||
    input.baselineSvrMmHgMinPerL <= 0 ||
    input.baselineRadiusMm <= 0 || input.actualRadiusMm <= 0 ||
    input.hemoglobinGPerDl < 1 || input.hemoglobinGPerDl > 25 ||
    input.saO2Fraction <= 0 || input.saO2Fraction > 1 ||
    input.svO2Fraction <= 0 || input.svO2Fraction > input.saO2Fraction ||
    input.paO2MmHg < 0 || gb <= 20 || ib <= 0 || glucoseLoad < 0 || insulinBolus < 0 ||
    horizonMin <= 0 || stepMin <= 0 || stepMin > horizonMin
  ) {
    return { ...PROVENANCE, status: 'ABSTAINED', reason: 'out_of_physiological_domain' }
  }

  const poiseuilleResistanceMultiplier = Math.pow(input.baselineRadiusMm / input.actualRadiusMm, 4)
  const effectiveSvrMmHgMinPerL = input.baselineSvrMmHgMinPerL * poiseuilleResistanceMultiplier
  const cardiacOutputLPerMin = (input.heartRateBpm * input.strokeVolumeMl) / 1000
  const meanArterialPressureMmHg = input.cvpMmHg + cardiacOutputLPerMin * effectiveSvrMmHgMinPerL
  const arterialO2ContentMlPerDl = oxygenContentMlDl(
    DEFAULT_OXYGEN_CONTENT_CONVENTION,
    { value: input.hemoglobinGPerDl, unit: 'g/dL' },
    input.saO2Fraction,
    input.paO2MmHg,
  )
  const venousO2ContentMlPerDl = oxygenContentMlDl(
    DEFAULT_OXYGEN_CONTENT_CONVENTION,
    { value: input.hemoglobinGPerDl, unit: 'g/dL' },
    input.svO2Fraction,
    input.paO2MmHg * 0.4,
  )
  const oxygenDeliveryDo2MlPerMin = cardiacOutputLPerMin * arterialO2ContentMlPerDl * 10
  const fickVo2MlPerMin = cardiacOutputLPerMin * (arterialO2ContentMlPerDl - venousO2ContentMlPerDl) * 10

  // Bergman minimal model + exogenous exponential meal/bolus fluxes; coupled to cardiac output perfusion factor
  const perfusionGain = Math.max(0.4, Math.min(2.0, cardiacOutputLPerMin / 5.0))
  const sg = 0.025 * perfusionGain
  const p2 = 0.03
  const p3 = 1.8e-5 * perfusionGain
  const nClear = 0.22 * perfusionGain
  const tauG = 12
  const tauI = 8
  const steps = Math.min(20_000, Math.max(1, Math.round(horizonMin / stepMin)))
  const dt = horizonMin / steps

  let y = [gb, 0, ib]
  const trajectory = [{ tMin: 0, glucoseMgDl: gb, insulinUUmL: ib }]
  let peakGlucoseMgDl = gb
  const deriv = (state: readonly number[], t: number) => {
    const [g, x, ins] = state
    const gFlux = glucoseLoad > 0 ? (glucoseLoad / tauG) * Math.exp(-t / tauG) : 0
    const iFlux = insulinBolus > 0 ? (insulinBolus / tauI) * Math.exp(-t / tauI) : 0
    return [
      -(sg + x) * g + sg * gb + gFlux,
      -p2 * x + p3 * (ins - ib),
      -nClear * (ins - ib) + iFlux,
    ]
  }
  for (let i = 1; i <= steps; i++) {
    y = stepRk4(y, (i - 1) * dt, dt, deriv)
    if (y[0] > peakGlucoseMgDl) peakGlucoseMgDl = y[0]
    trajectory.push({ tMin: i * dt, glucoseMgDl: y[0], insulinUUmL: y[2] })
  }

  return {
    ...PROVENANCE,
    status: 'COMPUTED',
    oxygenContentConventionId: DEFAULT_OXYGEN_CONTENT_CONVENTION,
    cardiacOutputLPerMin,
    poiseuilleResistanceMultiplier,
    effectiveSvrMmHgMinPerL,
    meanArterialPressureMmHg,
    arterialO2ContentMlPerDl,
    oxygenDeliveryDo2MlPerMin,
    fickVo2MlPerMin,
    peakGlucoseMgDl,
    finalGlucoseMgDl: y[0],
    glucoseTrajectory: trajectory,
  }
}

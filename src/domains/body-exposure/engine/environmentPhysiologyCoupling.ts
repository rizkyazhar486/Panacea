import type { SimInput } from '../../../lib/bodySim.ts'

export interface EnvironmentExposomeInput {
  /** Altitude above sea level in metres (0 = sea level, 5500 = extreme high altitude). */
  altitudeM: number
  /** Ambient air temperature in °C (22 °C = thermoneutral). */
  ambientTempC: number
  /** Ambient fine particulate matter PM2.5 in µg/m³ (WHO 24h guideline <= 15). */
  pm25UgM3: number
  /** Relative systemic hydration % (100 = euhydrated). */
  hydrationPct: number
}

export const DEFAULT_ENVIRONMENT: EnvironmentExposomeInput = {
  altitudeM: 0,
  ambientTempC: 22,
  pm25UgM3: 10,
  hydrationPct: 100,
}

export interface CoupledEnvironmentSummary {
  barometricMmHg: number
  inspiredPo2MmHg: number
  thermalStressLabel: 'Cold stress' | 'Thermoneutral' | 'Heat stress'
  airQualityLabel: 'Clean' | 'Moderate' | 'Unhealthy' | 'Hazardous'
  effectiveInput: SimInput
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))

/**
 * Couples environmental exposome drivers (altitude, ambient temperature, PM2.5 air quality, hydration)
 * into the deterministic steady-state human physiology model (lib/bodySim).
 */
export function applyEnvironmentToPhysiology(
  base: SimInput,
  env: EnvironmentExposomeInput,
): CoupledEnvironmentSummary {
  const altitudeM = clamp(env.altitudeM, 0, 6000)
  const ambientTempC = clamp(env.ambientTempC, -5, 48)
  const pm25UgM3 = clamp(env.pm25UgM3, 0, 400)
  const hydrationPct = clamp(env.hydrationPct, 60, 120)

  const barometricMmHg = 760 * Math.exp(-altitudeM / 8400)
  const seaLevelDry = 760 - 47
  const altDry = Math.max(180, barometricMmHg - 47)
  const altO2Ratio = altDry / seaLevelDry

  const isBaseline =
    altitudeM === 0 &&
    ambientTempC >= 20 &&
    ambientTempC <= 24 &&
    pm25UgM3 <= 12 &&
    hydrationPct === 100

  const inspiredPo2MmHg = Math.round(base.fio2 * altDry)
  const thermalStressLabel =
    ambientTempC < 16 ? 'Cold stress' : ambientTempC > 28 ? 'Heat stress' : 'Thermoneutral'
  const airQualityLabel =
    pm25UgM3 <= 15 ? 'Clean' : pm25UgM3 <= 55 ? 'Moderate' : pm25UgM3 <= 150 ? 'Unhealthy' : 'Hazardous'

  if (isBaseline) {
    return {
      barometricMmHg: Math.round(barometricMmHg),
      inspiredPo2MmHg,
      thermalStressLabel,
      airQualityLabel,
      effectiveInput: { ...base },
    }
  }

  const effectiveFio2 = clamp(base.fio2 * altO2Ratio, 0.08, 1.0)
  const altHrDelta = altitudeM > 1500 ? ((altitudeM - 1500) / 1000) * 6 : 0
  const altRrDelta = altitudeM > 1500 ? ((altitudeM - 1500) / 1000) * 2 : 0

  const pmExcess = Math.max(0, pm25UgM3 - 15)
  const pmShuntDelta = Math.min(0.16, (pmExcess / 300) * 0.14)
  const pmDeadSpaceDelta = Math.min(0.22, (pmExcess / 300) * 0.18)

  let tempSvrFactor = 1
  let tempHrDelta = 0
  let tempVo2Factor = 1
  let tempVolDelta = 0
  if (ambientTempC > 28) {
    const heat = ambientTempC - 28
    tempSvrFactor = Math.max(0.68, 1 - heat * 0.016)
    tempHrDelta = heat * 1.4
    tempVolDelta = -Math.min(0.12, heat * 0.005)
  } else if (ambientTempC < 15) {
    const cold = 15 - ambientTempC
    tempSvrFactor = Math.min(1.38, 1 + cold * 0.018)
    tempVo2Factor = Math.min(1.6, 1 + cold * 0.025)
  }

  const hydrationVolFactor = 0.72 + (hydrationPct / 100) * 0.28

  const effectiveInput: SimInput = {
    ...base,
    heartRate: Math.round(clamp(base.heartRate + altHrDelta + tempHrDelta, 35, 200)),
    bloodVolume: Number(clamp(base.bloodVolume * hydrationVolFactor + tempVolDelta, 0.45, 1.4).toFixed(3)),
    svr: Number(clamp(base.svr * tempSvrFactor, 0.3, 2.4).toFixed(3)),
    respRate: Math.round(clamp(base.respRate + altRrDelta, 6, 48)),
    fio2: Number(effectiveFio2.toFixed(3)),
    shuntFraction: Number(clamp(base.shuntFraction + pmShuntDelta, 0.01, 0.65).toFixed(3)),
    deadSpaceFraction: Number(clamp(base.deadSpaceFraction + pmDeadSpaceDelta, 0.15, 0.78).toFixed(3)),
    vo2: Math.round(clamp(base.vo2 * tempVo2Factor, 120, 1800)),
    vco2: Math.round(clamp(base.vco2 * tempVo2Factor, 100, 1600)),
  }

  return {
    barometricMmHg: Math.round(barometricMmHg),
    inspiredPo2MmHg,
    thermalStressLabel,
    airQualityLabel,
    effectiveInput,
  }
}

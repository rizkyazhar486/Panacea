/**
 * PanaceaMed OS — Parametric 3D Anthropometric Body Morphing & Static Spinal Posture Biomechanics Engine.
 * Pure, deterministic scientific computation (no browser/DOM globals).
 *
 * Scientific references:
 * - Du Bois D, Du Bois EF (1916) Arch Intern Med 17:863-871 (BSA)
 * - Mosteller RD (1987) N Engl J Med 317:1098 (BSA)
 * - Boer P (1984) Am J Physiol 247:F632-F635 (Predictive LBM fallback)
 * - Kouri EM et al. (1995) Clin J Sport Med 5:223-228 (Normalized FFMI)
 * - Krakauer NY, Krakauer JC (2012) PLoS ONE 7(7):e39504 (ABSI)
 * - NICE NG246 (2022) Waist-to-height ratio (WHtR) central adiposity bands
 * - Winter DA (2009) Biomechanics and Motor Control of Human Movement, 4th ed. (Anthropometric segment mass/COM)
 * - NIOSH (1981) Work Practices Guide for Manual Lifting (3,400 N L4-L5 static compressive action limit)
 */

export type BiologicalSex = 'M' | 'F'
export type PostureCameraPreset = 'anterior' | 'posterior' | 'left_lateral' | 'right_lateral'
export type WhtrRiskBand = 'healthy' | 'increased' | 'high'
// Hanya satu ambang bersumber: Action Limit NIOSH (1981) 3.400 N. Pita 'elevated' >= 1.800 N sebelumnya
// tidak punya sumber dan dihapus; di bawah 3.400 N bukan berarti aman, hanya di bawah batas itu.
export type LumbarLoadRiskBand = 'below_niosh_3400N' | 'exceeds_niosh_3400N'

export interface AnthropometryPostureInput {
  readonly sex: BiologicalSex
  readonly heightCm: number
  readonly weightKg: number
  readonly ageYears: number
  readonly waistCm: number
  readonly hipCm: number
  readonly neckCm: number
  readonly bodyFatPct?: number | null
  readonly skeletalMuscleKg?: number | null
  /** Forward head sagittal flexion angle at C7-T1 (degrees, 0..60). */
  readonly forwardHeadDeg: number
  /** Sagittal trunk flexion angle at L4-L5 (degrees, 0..60). */
  readonly trunkFlexionDeg: number
  /** Frontal shoulder height tilt (+ right higher, - left higher, degrees, -12..12). */
  readonly shoulderTiltDeg: number
  /** Frontal pelvic obliquity (+ right ASIS higher, degrees, -12..12). */
  readonly pelvicObliquityDeg: number
  /** Bilateral knee valgus (+) / varus (-) alignment (degrees, -12..12). */
  readonly kneeValgusDeg: number
}

export interface TorsoCrossSectionLevel {
  readonly id: 'pelvis_base' | 'hip' | 'waist' | 'lower_rib' | 'chest' | 'shoulder_base' | 'neck_base' | 'neck_top'
  readonly label: string
  readonly yMeters: number
  readonly rxMeters: number
  readonly rzMeters: number
  readonly zOffsetMeters: number
  readonly xOffsetMeters: number
  readonly circumferenceCm: number
}

export interface CervicalSpinalBiomechanics {
  readonly headMassKg: number
  readonly leverArmCm: number
  readonly flexionAngleDeg: number
  readonly flexionTorqueNm: number
  readonly extensorForceN: number
  readonly c7CompressiveLoadN: number
  readonly effectiveHeadMassKgEq: number
  readonly tragusPlumbOffsetMm: number
}

export interface LumbarSpinalBiomechanics {
  readonly hatMassKg: number
  readonly leverArmCm: number
  readonly trunkFlexionDeg: number
  readonly flexionTorqueNm: number
  readonly erectorForceN: number
  readonly l4l5CompressiveForceN: number
  readonly l4l5ShearForceN: number
  readonly nioshActionLimitPct: number
  readonly riskBand: LumbarLoadRiskBand
  readonly c7S1PlumbOffsetMm: number
}

export interface AnthropometryMetrics {
  readonly bmi: number
  readonly bsaDuBoisM2: number
  readonly bsaMostellerM2: number
  readonly leanBodyMassKg: number
  readonly lbmSource: 'measured_body_fat' | 'boer_1984_predictive'
  readonly fatMassKg: number
  readonly bodyFatPct: number
  readonly ffmi: number
  readonly ffmiNormalized: number
  readonly whtr: number
  readonly whtrBand: WhtrRiskBand
  readonly waistToHipRatio: number
  readonly absi: number
}

export interface Anthropometry3DGeometry {
  readonly heightMeters: number
  readonly torsoLevels: readonly TorsoCrossSectionLevel[]
  readonly headCenter: readonly [number, number, number]
  readonly headRadii: readonly [number, number, number]
  readonly shoulderHalfSpanM: number
  readonly shoulderTiltRad: number
  readonly pelvicObliquityRad: number
  readonly kneeValgusRad: number
  readonly upperArmRadiusM: number
  readonly thighRadiusM: number
  readonly calfRadiusM: number
  readonly shoulderHeightDiffMm: number
  readonly asisHeightDiffMm: number
  readonly ringLevels: ReadonlyArray<{
    readonly id: 'neck' | 'chest' | 'waist' | 'hip'
    readonly label: string
    readonly yMeters: number
    readonly rxMeters: number
    readonly rzMeters: number
    readonly zOffsetMeters: number
    readonly circumferenceCm: number
  }>
}

export type AnthropometryEvaluation =
  | { readonly ok: false; readonly error: string }
  | {
      readonly ok: true
      readonly truthClass: 'estimated'
      readonly clinicallyValidated: false
      readonly opticalLaserScan: false
      readonly epistemicNotice: string
      readonly metrics: AnthropometryMetrics
      readonly cervical: CervicalSpinalBiomechanics
      readonly lumbar: LumbarSpinalBiomechanics
      readonly geometry: Anthropometry3DGeometry
    }

const GRAVITY_MS2 = 9.80665
const WINTER_HEAD_MASS_FRACTION = 0.081
const WINTER_HAT_MASS_FRACTION = 0.678
const CERVICAL_EXTENSOR_LEVER_M = 0.045
const LUMBAR_ERECTOR_LEVER_M = 0.055
const NIOSH_COMPRESSIVE_ACTION_LIMIT_N = 3400

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function round(v: number, digits = 2): number {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

/**
 * Ramanujan's first approximation for ellipse perimeter P(a, b).
 */
export function ellipsePerimeterMeters(rx: number, rz: number): number {
  const a = Math.max(1e-6, rx)
  const b = Math.max(1e-6, rz)
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

/**
 * Inverts Ramanujan's perimeter formula given exact target circumference C (meters)
 * and AP/ML aspect ratio kappa = rz / rx.
 */
export function radiiFromCircumference(circumferenceMeters: number, apToMlRatio: number): { readonly rx: number; readonly rz: number } {
  const c = Math.max(0.05, circumferenceMeters)
  const k = clamp(apToMlRatio, 0.55, 1.05)
  const factor = Math.PI * (3 * (1 + k) - Math.sqrt((3 + k) * (1 + 3 * k)))
  const rx = c / factor
  return { rx, rz: rx * k }
}

export function evaluateAnthropometryAndPosture(input: AnthropometryPostureInput): AnthropometryEvaluation {
  const numericFields = [
    input.heightCm,
    input.weightKg,
    input.ageYears,
    input.waistCm,
    input.hipCm,
    input.neckCm,
    input.forwardHeadDeg,
    input.trunkFlexionDeg,
    input.shoulderTiltDeg,
    input.pelvicObliquityDeg,
    input.kneeValgusDeg,
  ]
  if (numericFields.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    return { ok: false, error: 'non_finite_anthropometric_input' }
  }
  if (input.heightCm < 110 || input.heightCm > 240) return { ok: false, error: 'height_out_of_human_range' }
  if (input.weightKg < 25 || input.weightKg > 300) return { ok: false, error: 'weight_out_of_human_range' }
  if (input.ageYears < 10 || input.ageYears > 120) return { ok: false, error: 'age_out_of_range' }
  if (input.waistCm < 40 || input.waistCm > 220) return { ok: false, error: 'waist_out_of_range' }
  if (input.hipCm < 50 || input.hipCm > 240) return { ok: false, error: 'hip_out_of_range' }
  if (input.neckCm < 20 || input.neckCm > 70) return { ok: false, error: 'neck_out_of_range' }

  const hM = input.heightCm / 100
  const bmi = input.weightKg / (hM * hM)
  const bsaDuBoisM2 = 0.007184 * (input.weightKg ** 0.425) * (input.heightCm ** 0.725)
  const bsaMostellerM2 = Math.sqrt((input.heightCm * input.weightKg) / 3600)

  const hasMeasuredBf =
    typeof input.bodyFatPct === 'number' &&
    Number.isFinite(input.bodyFatPct) &&
    input.bodyFatPct >= 3 &&
    input.bodyFatPct <= 68

  const boerLbmRaw = input.sex === 'M'
    ? 0.407 * input.weightKg + 0.267 * input.heightCm - 19.2
    : 0.252 * input.weightKg + 0.473 * input.heightCm - 48.3
  const boerLbm = clamp(boerLbmRaw, input.weightKg * 0.35, input.weightKg * 0.95)

  const leanBodyMassKg = hasMeasuredBf
    ? input.weightKg * (1 - (input.bodyFatPct as number) / 100)
    : boerLbm
  const fatMassKg = Math.max(0, input.weightKg - leanBodyMassKg)
  const bodyFatPct = (fatMassKg / input.weightKg) * 100
  const ffmi = leanBodyMassKg / (hM * hM)
  const ffmiNormalized = ffmi + 6.1 * (1.8 - hM)

  const whtr = input.waistCm / input.heightCm
  const whtrBand: WhtrRiskBand = whtr < 0.5 ? 'healthy' : whtr < 0.6 ? 'increased' : 'high'
  const waistToHipRatio = input.waistCm / input.hipCm
  const absi = (input.waistCm / 100) / ((bmi ** (2 / 3)) * Math.sqrt(hM))

  // Cervical C7-T1 static sagittal lever biomechanics (Winter 2009 + static moment balance)
  const phiDeg = clamp(input.forwardHeadDeg, 0, 60)
  const phiRad = (phiDeg * Math.PI) / 180
  const headMassKg = WINTER_HEAD_MASS_FRACTION * input.weightKg
  const cervicalLeverM = 0.092 * hM
  const headWeightN = headMassKg * GRAVITY_MS2
  const cervicalTorqueNm = headWeightN * cervicalLeverM * Math.sin(phiRad)
  const cervicalExtensorForceN = cervicalTorqueNm / CERVICAL_EXTENSOR_LEVER_M
  const c7CompressiveLoadN = headWeightN * Math.cos(phiRad) + cervicalExtensorForceN
  const effectiveHeadMassKgEq = c7CompressiveLoadN / GRAVITY_MS2
  const tragusPlumbOffsetMm = cervicalLeverM * Math.sin(phiRad) * 1000

  // Lumbar L4-L5 static sagittal lever biomechanics (Winter 2009 HAT + NIOSH 3,400 N action limit)
  const thetaDeg = clamp(input.trunkFlexionDeg, 0, 60)
  const thetaRad = (thetaDeg * Math.PI) / 180
  const hatMassKg = WINTER_HAT_MASS_FRACTION * input.weightKg
  const hatLeverM = 0.195 * hM
  const hatWeightN = hatMassKg * GRAVITY_MS2
  const lumbarTorqueNm = hatWeightN * hatLeverM * Math.sin(thetaRad)
  const erectorForceN = lumbarTorqueNm / LUMBAR_ERECTOR_LEVER_M
  const l4l5CompressiveForceN = hatWeightN * Math.cos(thetaRad) + erectorForceN
  const l4l5ShearForceN = hatWeightN * Math.sin(thetaRad)
  const nioshActionLimitPct = (l4l5CompressiveForceN / NIOSH_COMPRESSIVE_ACTION_LIMIT_N) * 100
  const riskBand: LumbarLoadRiskBand =
    l4l5CompressiveForceN >= NIOSH_COMPRESSIVE_ACTION_LIMIT_N ? 'exceeds_niosh_3400N' : 'below_niosh_3400N'
  const c7S1PlumbOffsetMm = (0.31 * hM) * Math.sin(thetaRad) * 1000

  // Calibrated 3D segmental anthropometric cross-sections matching tape circumferences
  const shoulderTiltDeg = clamp(input.shoulderTiltDeg, -12, 12)
  const pelvicObliquityDeg = clamp(input.pelvicObliquityDeg, -12, 12)
  const kneeValgusDeg = clamp(input.kneeValgusDeg, -12, 12)
  const shoulderTiltRad = (shoulderTiltDeg * Math.PI) / 180
  const pelvicObliquityRad = (pelvicObliquityDeg * Math.PI) / 180
  const kneeValgusRad = (kneeValgusDeg * Math.PI) / 180

  const muscleGain = typeof input.skeletalMuscleKg === 'number' && Number.isFinite(input.skeletalMuscleKg) && input.skeletalMuscleKg > 0
    ? clamp((input.skeletalMuscleKg / input.weightKg) / 0.42, 0.82, 1.24)
    : clamp(ffmi / (input.sex === 'M' ? 19.5 : 16.5), 0.84, 1.22)

  const chestCm = input.sex === 'M'
    ? Math.max(input.waistCm * 1.07, 0.565 * input.heightCm * (0.94 + 0.08 * muscleGain))
    : Math.max(input.waistCm * 1.14, 0.535 * input.heightCm * (0.94 + 0.06 * muscleGain))

  const waistRadii = radiiFromCircumference(input.waistCm / 100, input.sex === 'M' ? 0.78 : 0.75)
  const hipRadii = radiiFromCircumference(input.hipCm / 100, input.sex === 'M' ? 0.76 : 0.78)
  const chestRadii = radiiFromCircumference(chestCm / 100, input.sex === 'M' ? 0.72 : 0.74)
  const neckRadii = radiiFromCircumference(input.neckCm / 100, 0.94)

  // Sagittal spine forward curve shift from L4-L5 (y=0.58H) to C7 (y=0.82H) and cranium (y=0.935H)
  const l4Y = 0.58 * hM
  const shiftZ = (yM: number): number => {
    if (yM <= l4Y) return 0
    const dy = yM - l4Y
    return dy * Math.sin(thetaRad)
  }

  const levelsSpec: Array<{
    id: TorsoCrossSectionLevel['id']
    label: string
    yFrac: number
    rx: number
    rz: number
  }> = [
    { id: 'pelvis_base', label: 'Sub-gluteal base', yFrac: 0.475, rx: hipRadii.rx * 0.92, rz: hipRadii.rz * 0.90 },
    { id: 'hip', label: 'Hip / Trochanter', yFrac: 0.530, rx: hipRadii.rx, rz: hipRadii.rz },
    { id: 'waist', label: 'Waist / Umbilicus', yFrac: 0.615, rx: waistRadii.rx, rz: waistRadii.rz },
    { id: 'lower_rib', label: 'Lower Ribcage', yFrac: 0.680, rx: (waistRadii.rx + chestRadii.rx) * 0.50, rz: (waistRadii.rz + chestRadii.rz) * 0.50 },
    { id: 'chest', label: 'Chest / Mid-Thorax', yFrac: 0.745, rx: chestRadii.rx, rz: chestRadii.rz },
    { id: 'shoulder_base', label: 'Shoulder Girdle', yFrac: 0.815, rx: chestRadii.rx * (input.sex === 'M' ? 1.16 : 1.04), rz: chestRadii.rz * 0.74 },
    { id: 'neck_base', label: 'C7 Neck Base', yFrac: 0.840, rx: neckRadii.rx * 1.06, rz: neckRadii.rz * 1.06 },
    { id: 'neck_top', label: 'Upper Neck', yFrac: 0.885, rx: neckRadii.rx * 0.94, rz: neckRadii.rz * 0.94 },
  ]

  const torsoLevels: TorsoCrossSectionLevel[] = levelsSpec.map((lv) => {
    const yMeters = lv.yFrac * hM
    const neckExtraZ = lv.id === 'neck_top' ? cervicalLeverM * 0.48 * Math.sin(phiRad) : 0
    const zOffsetMeters = shiftZ(yMeters) + neckExtraZ
    const xOffsetMeters = lv.yFrac > 0.65 ? Math.sin(shoulderTiltRad) * 0.03 * ((lv.yFrac - 0.65) / 0.2) : 0
    const circCm = ellipsePerimeterMeters(lv.rx, lv.rz) * 100
    return {
      id: lv.id,
      label: lv.label,
      yMeters: round(yMeters, 4),
      rxMeters: round(lv.rx, 4),
      rzMeters: round(lv.rz, 4),
      zOffsetMeters: round(zOffsetMeters, 4),
      xOffsetMeters: round(xOffsetMeters, 4),
      circumferenceCm: round(circCm, 1),
    }
  })

  const c7Z = shiftZ(0.84 * hM)
  const headY = 0.935 * hM - cervicalLeverM * (1 - Math.cos(phiRad)) * 0.35
  const headZ = c7Z + cervicalLeverM * Math.sin(phiRad)
  const headX = Math.sin(shoulderTiltRad) * 0.025
  const headRadii: readonly [number, number, number] = [
    round(0.046 * hM, 4),
    round(0.064 * hM, 4),
    round(0.056 * hM, 4),
  ]

  const shoulderHalfSpanM = chestRadii.rx * (input.sex === 'M' ? 1.24 : 1.10)
  const biacromialM = shoulderHalfSpanM * 2
  const asisSpanM = hipRadii.rx * 1.45
  const shoulderHeightDiffMm = Math.abs(biacromialM * Math.sin(shoulderTiltRad)) * 1000
  const asisHeightDiffMm = Math.abs(asisSpanM * Math.sin(pelvicObliquityRad)) * 1000

  const upperArmRadiusM = clamp(0.025 * hM * Math.sqrt(bmi / 22) * (0.94 + 0.08 * muscleGain), 0.034, 0.072)
  const thighRadiusM = clamp(hipRadii.rx * 0.48, 0.062, 0.135)
  const calfRadiusM = clamp(thighRadiusM * 0.67, 0.042, 0.092)

  const levelById = new Map(torsoLevels.map((l) => [l.id, l]))
  const ringLevels = (['neck_top', 'chest', 'waist', 'hip'] as const).map((k) => {
    const lv = levelById.get(k)!
    const id = k === 'neck_top' ? 'neck' : k
    const label = id === 'neck' ? 'Neck' : id === 'chest' ? 'Chest (est.)' : id === 'waist' ? 'Waist' : 'Hip'
    return {
      id: id as 'neck' | 'chest' | 'waist' | 'hip',
      label,
      yMeters: lv.yMeters,
      rxMeters: lv.rxMeters,
      rzMeters: lv.rzMeters,
      zOffsetMeters: lv.zOffsetMeters,
      circumferenceCm: lv.circumferenceCm,
    }
  })

  return {
    ok: true,
    truthClass: 'estimated',
    clinicallyValidated: false,
    opticalLaserScan: false,
    epistemicNotice:
      'Parametric 3D anthropometric morph and static planar biomechanics reconstruction derived from user measurements; not an optical structured-light 3D laser body scan, DEXA scan, or clinical diagnosis.',
    metrics: {
      bmi: round(bmi, 1),
      bsaDuBoisM2: round(bsaDuBoisM2, 2),
      bsaMostellerM2: round(bsaMostellerM2, 2),
      leanBodyMassKg: round(leanBodyMassKg, 1),
      lbmSource: hasMeasuredBf ? 'measured_body_fat' : 'boer_1984_predictive',
      fatMassKg: round(fatMassKg, 1),
      bodyFatPct: round(bodyFatPct, 1),
      ffmi: round(ffmi, 1),
      ffmiNormalized: round(ffmiNormalized, 1),
      whtr: round(whtr, 3),
      whtrBand,
      waistToHipRatio: round(waistToHipRatio, 2),
      absi: round(absi, 4),
    },
    cervical: {
      headMassKg: round(headMassKg, 2),
      leverArmCm: round(cervicalLeverM * 100, 1),
      flexionAngleDeg: round(phiDeg, 1),
      flexionTorqueNm: round(cervicalTorqueNm, 2),
      extensorForceN: round(cervicalExtensorForceN, 1),
      c7CompressiveLoadN: round(c7CompressiveLoadN, 1),
      effectiveHeadMassKgEq: round(effectiveHeadMassKgEq, 1),
      tragusPlumbOffsetMm: round(tragusPlumbOffsetMm, 1),
    },
    lumbar: {
      hatMassKg: round(hatMassKg, 1),
      leverArmCm: round(hatLeverM * 100, 1),
      trunkFlexionDeg: round(thetaDeg, 1),
      flexionTorqueNm: round(lumbarTorqueNm, 1),
      erectorForceN: round(erectorForceN, 1),
      l4l5CompressiveForceN: round(l4l5CompressiveForceN, 0),
      l4l5ShearForceN: round(l4l5ShearForceN, 0),
      nioshActionLimitPct: round(nioshActionLimitPct, 1),
      riskBand,
      c7S1PlumbOffsetMm: round(c7S1PlumbOffsetMm, 1),
    },
    geometry: {
      heightMeters: round(hM, 3),
      torsoLevels,
      headCenter: [round(headX, 4), round(headY, 4), round(headZ, 4)],
      headRadii,
      shoulderHalfSpanM: round(shoulderHalfSpanM, 4),
      shoulderTiltRad: round(shoulderTiltRad, 4),
      pelvicObliquityRad: round(pelvicObliquityRad, 4),
      kneeValgusRad: round(kneeValgusRad, 4),
      upperArmRadiusM: round(upperArmRadiusM, 4),
      thighRadiusM: round(thighRadiusM, 4),
      calfRadiusM: round(calfRadiusM, 4),
      shoulderHeightDiffMm: round(shoulderHeightDiffMm, 1),
      asisHeightDiffMm: round(asisHeightDiffMm, 1),
      ringLevels,
    },
  }
}

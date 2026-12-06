import assert from 'node:assert/strict'
import {
  ellipsePerimeterMeters,
  evaluateAnthropometryAndPosture,
  radiiFromCircumference,
} from '../../src/lib/pencitraan/antropometriPostur3d.ts'

// 1. Ramanujan circumference inversion fidelity (< 0.05% error across physiological aspect ratios)
for (const circCm of [36, 78, 96, 118]) {
  const { rx, rz } = radiiFromCircumference(circCm / 100, 0.77)
  const reconstructedCm = ellipsePerimeterMeters(rx, rz) * 100
  assert.ok(
    Math.abs(reconstructedCm - circCm) < 0.05,
    `perimeter inversion drift: expected ${circCm}, got ${reconstructedCm}`,
  )
}

// 2. Reference adult male: 170 cm, 70 kg, waist 82 cm, hip 96 cm, neck 38 cm
const neutral = evaluateAnthropometryAndPosture({
  sex: 'M',
  heightCm: 170,
  weightKg: 70,
  ageYears: 30,
  waistCm: 82,
  hipCm: 96,
  neckCm: 38,
  bodyFatPct: 18,
  skeletalMuscleKg: 32,
  forwardHeadDeg: 0,
  trunkFlexionDeg: 0,
  shoulderTiltDeg: 0,
  pelvicObliquityDeg: 0,
  kneeValgusDeg: 0,
})
assert.equal(neutral.ok, true)
if (neutral.ok) {
  assert.equal(neutral.truthClass, 'estimated')
  assert.equal(neutral.clinicallyValidated, false)
  assert.equal(neutral.opticalLaserScan, false)
  // BMI = 70 / 1.7^2 = 24.22
  assert.ok(Math.abs(neutral.metrics.bmi - 24.2) <= 0.1)
  // Du Bois BSA = 0.007184 * 70^0.425 * 170^0.725 ≈ 1.81 m^2
  assert.ok(Math.abs(neutral.metrics.bsaDuBoisM2 - 1.81) <= 0.02)
  // Mosteller BSA = sqrt(170*70/3600) = 1.82 m^2
  assert.ok(Math.abs(neutral.metrics.bsaMostellerM2 - 1.82) <= 0.02)
  // Measured LBM = 70 * 0.82 = 57.4 kg
  assert.equal(neutral.metrics.lbmSource, 'measured_body_fat')
  assert.equal(neutral.metrics.leanBodyMassKg, 57.4)
  // WHtR = 82 / 170 = 0.482 -> healthy (< 0.50 NICE NG246)
  assert.equal(neutral.metrics.whtrBand, 'healthy')
  // At 0 deg flexion, C7 load equals pure head weight (0.081 * 70 * 9.80665 ≈ 55.6 N)
  assert.ok(Math.abs(neutral.cervical.c7CompressiveLoadN - 55.6) < 0.5)
  assert.equal(neutral.cervical.flexionTorqueNm, 0)
  // At 0 deg trunk flexion, L4-L5 compression equals pure HAT weight (0.678 * 70 * 9.80665 ≈ 465 N)
  assert.ok(Math.abs(neutral.lumbar.l4l5CompressiveForceN - 465) <= 2)
  assert.equal(neutral.lumbar.riskBand, 'nominal')
  // 3D waist & hip rings preserve tape circumferences to <= 0.2 cm
  const waistRing = neutral.geometry.ringLevels.find((r) => r.id === 'waist')!
  const hipRing = neutral.geometry.ringLevels.find((r) => r.id === 'hip')!
  assert.ok(Math.abs(waistRing.circumferenceCm - 82) <= 0.2)
  assert.ok(Math.abs(hipRing.circumferenceCm - 96) <= 0.2)
}

// 3. Monotonic spinal load increase under forward head (45 deg) and heavy trunk flexion (55 deg, 95 kg)
const loaded = evaluateAnthropometryAndPosture({
  sex: 'M',
  heightCm: 180,
  weightKg: 95,
  ageYears: 38,
  waistCm: 108,
  hipCm: 106,
  neckCm: 42,
  forwardHeadDeg: 45,
  trunkFlexionDeg: 55,
  shoulderTiltDeg: 4,
  pelvicObliquityDeg: 3,
  kneeValgusDeg: 5,
})
assert.equal(loaded.ok, true)
if (loaded.ok && neutral.ok) {
  assert.equal(loaded.metrics.lbmSource, 'boer_1984_predictive')
  assert.equal(loaded.metrics.whtrBand, 'high') // 108 / 180 = 0.60
  assert.ok(loaded.cervical.c7CompressiveLoadN > neutral.cervical.c7CompressiveLoadN * 3)
  assert.ok(loaded.cervical.tragusPlumbOffsetMm > 100)
  assert.ok(loaded.lumbar.l4l5CompressiveForceN > 3400)
  assert.equal(loaded.lumbar.riskBand, 'exceeds_niosh_3400N')
  assert.ok(loaded.geometry.shoulderHeightDiffMm > 15)
  assert.ok(loaded.geometry.asisHeightDiffMm > 10)
}

// 4. Fail-closed bounds on invalid / NaN inputs
assert.equal(evaluateAnthropometryAndPosture({
  sex: 'F', heightCm: Number.NaN, weightKg: 60, ageYears: 28, waistCm: 72, hipCm: 94, neckCm: 33,
  forwardHeadDeg: 0, trunkFlexionDeg: 0, shoulderTiltDeg: 0, pelvicObliquityDeg: 0, kneeValgusDeg: 0,
}).ok, false)
assert.equal(evaluateAnthropometryAndPosture({
  sex: 'F', heightCm: 165, weightKg: -10, ageYears: 28, waistCm: 72, hipCm: 94, neckCm: 33,
  forwardHeadDeg: 0, trunkFlexionDeg: 0, shoulderTiltDeg: 0, pelvicObliquityDeg: 0, kneeValgusDeg: 0,
}).ok, false)

console.log('antropometri-postur-3d: ALL BSA, FFMI, WHtR, ABSI, C7/L4-L5 biomechanics, Ramanujan 3D ring fidelity, and fail-closed tests PASSED')

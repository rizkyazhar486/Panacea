import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  analyzeMovementSequence,
  angularVelocityDegPerSec,
  bilateralAsymmetryPct,
  depthBackProject,
  evaluateAuthorizedNeuralIntent,
  jointAngleDeg,
  lidarTimeOfFlightMeters,
  linearAcceleration,
  linearVelocity,
  mechanicalPowerWatts,
  referenceZScore,
  registrationRmse,
  runningCadenceSpm,
  SPORT_BIOMECHANICS_REGISTRY,
  validateVideoQualityGate,
} from '../../src/domains/personal-health/engine/universalBiomechanicsEngine.ts'

// 1. Exact deterministic biomechanics formulas (ARTICLE III)
assert.equal(jointAngleDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), 90)
assert.equal(jointAngleDeg({ x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), 180)
assert.equal(jointAngleDeg({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), null, 'Degenerate vector must return null')
assert.equal(linearVelocity({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 }, 2), 2.5)
assert.equal(angularVelocityDegPerSec(90, 150, 0.2), 300)
assert.equal(linearAcceleration(2, 6, 0.5), 8)
assert.equal(runningCadenceSpm(90, 30), 180)
assert.equal(bilateralAsymmetryPct(150, 150), 0)
assert.equal(bilateralAsymmetryPct(110, 90), 20)
assert.equal(referenceZScore(175, 165, 5), 2)
assert.deepEqual(mechanicalPowerWatts(50, 4), { watts: 200, modality: 'modeled_requires_force_sensor' })

// 2. Exact LiDAR spatial perception formulas (LiDAR §13)
assert.ok(Math.abs((lidarTimeOfFlightMeters(10) ?? 0) - 1.498962) < 1e-5, '10 ns round-trip ToF ≈ 1.498962 m')
assert.deepEqual(depthBackProject(320, 240, 2.0, { fx: 500, fy: 500, cx: 320, cy: 240 }), { x: 0, y: 0, z: 2 })
assert.deepEqual(depthBackProject(570, 240, 2.0, { fx: 500, fy: 500, cx: 320, cy: 240 }), { x: 1, y: 0, z: 2 })
assert.equal(registrationRmse([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]), 0)
assert.equal(registrationRmse([{ x: 0, y: 0, z: 0 }], [{ x: 3, y: 4, z: 0 }]), 5)

// 3. Fail-closed video quality gate + Tennis & Running end-to-end deterministic analysis
const poor = validateVideoQualityGate({ durationSec: 0.4, widthPx: 240, heightPx: 180, fps: 10, meanLandmarkVisibility01: 0.3 })
assert.equal(poor.abstain, true)
assert.ok(poor.issues.length >= 4)

const tennisReport = analyzeMovementSequence(
  'tennis',
  [
    { timestampSec: 0.1, shoulder: { x: 0.4, y: 0.4, z: 0 }, elbow: { x: 0.4, y: 0.6, z: 0 }, wrist: { x: 0.6, y: 0.6, z: 0 }, hip: { x: 0.4, y: 0.7, z: 0 }, knee: { x: 0.4, y: 0.85, z: 0 }, ankle: { x: 0.4, y: 1, z: 0 } },
    { timestampSec: 0.3, shoulder: { x: 0.4, y: 0.4, z: 0 }, elbow: { x: 0.5, y: 0.25, z: 0 }, wrist: { x: 0.6, y: 0.1, z: 0 }, hip: { x: 0.4, y: 0.7, z: 0 }, knee: { x: 0.4, y: 0.85, z: 0 }, ankle: { x: 0.4, y: 1, z: 0 } },
  ],
  { durationSec: 3.0, widthPx: 1280, heightPx: 720, fps: 60, meanLandmarkVisibility01: 0.94 },
)
assert.equal(tennisReport.quality.abstain, false)
assert.equal(tennisReport.provenance.isActualLidar, false, 'Monocular RGB video must never be labeled LiDAR')
assert.ok((tennisReport.rangeOfMotionDeg ?? 0) > 60)
assert.ok(tennisReport.observations.length >= 1)
assert.equal(Object.keys(SPORT_BIOMECHANICS_REGISTRY).length, 7)

// 4. AI Synthesis Neural Safety Gate fail-closed checks
assert.equal(evaluateAuthorizedNeuralIntent({
  command: 'select', confidence01: 0.95, signalQuality: { contactQuality01: 0.9, artifactDetected: false, missingChannelCount: 0 },
  armed: false, userConfirmed: true, sourceMode: 'simulation',
}).authorized, false, 'Disarmed BCI must reject')
assert.equal(evaluateAuthorizedNeuralIntent({
  command: 'select', confidence01: 0.95, signalQuality: { contactQuality01: 0.9, artifactDetected: false, missingChannelCount: 0 },
  armed: true, userConfirmed: false, sourceMode: 'simulation',
}).authorized, false, 'Unconfirmed select must reject')
const okIntent = evaluateAuthorizedNeuralIntent({
  command: 'right', confidence01: 0.92, signalQuality: { contactQuality01: 0.91, artifactDetected: false, missingChannelCount: 0 },
  armed: true, userConfirmed: true, sourceMode: 'recorded_replay',
})
assert.equal(okIntent.authorized, true)
assert.equal(okIntent.physicalActuationPermitted, false)

// 5. UI isolation & dark surface verification
const coachUi = readFileSync(resolve(process.cwd(), 'src/components/fitness/UniversalVideoCoachAnalyzer.tsx'), 'utf8')
assert.match(coachUi, /data-for-you-clinical-isolation="isolated-from-emr"/)
assert.match(coachUi, /className="dark /)

console.log('universal-video-biomechanics-coach: PASS (kinematics, LiDAR ToF/back-projection, Tennis/Running, neural safety gate)')

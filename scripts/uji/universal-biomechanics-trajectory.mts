// Workstream F — Deterministic unit & math proof for shared multimodal sports computer vision:
//   - All 9 sports (including football & basketball) registered in ONE unified engine
//   - Distal trajectory path length, displacement, straightness ratio & peak speed
//   - Longitudinal same-sport delta & fail-closed cross-sport refusal (clinicallyReviewed: false)
import assert from 'node:assert/strict'
import {
  analyzeDistalTrajectory,
  analyzeMovementSequence,
  compareBiomechanicsSessions,
  SPORT_BIOMECHANICS_REGISTRY,
  type PoseKeyframe,
  type SportBiomechanicsId,
} from '../../src/domains/personal-health/engine/universalBiomechanicsEngine.ts'

const EXPECTED_SPORTS: readonly SportBiomechanicsId[] = [
  'running', 'tennis', 'padel', 'golf', 'cycling', 'swimming', 'football', 'basketball', 'strength',
]
for (const id of EXPECTED_SPORTS) {
  assert.ok(SPORT_BIOMECHANICS_REGISTRY[id], `missing sport adapter: ${id}`)
}

const qualityOk = { durationSec: 2.0, widthPx: 1280, heightPx: 720, fps: 60, meanLandmarkVisibility01: 0.94 }

// 1. Football kicking lower-limb kinematics
const footballFrames: PoseKeyframe[] = [
  { timestampSec: 0.0, shoulder: { x: 0.5, y: 0.2, z: 0 }, elbow: { x: 0.5, y: 0.3, z: 0 }, wrist: { x: 0.5, y: 0.4, z: 0 }, hip: { x: 0.5, y: 0.5, z: 0 }, knee: { x: 0.5, y: 0.7, z: 0 }, ankle: { x: 0.3, y: 0.7, z: 0 } },
  { timestampSec: 0.2, shoulder: { x: 0.5, y: 0.2, z: 0 }, elbow: { x: 0.5, y: 0.3, z: 0 }, wrist: { x: 0.5, y: 0.4, z: 0 }, hip: { x: 0.5, y: 0.5, z: 0 }, knee: { x: 0.5, y: 0.7, z: 0 }, ankle: { x: 0.56, y: 0.89, z: 0 } },
]
const fbRep = analyzeMovementSequence('football', footballFrames, qualityOk)
assert.equal(fbRep.quality.abstain, false, 'football frames must be analyzable')
assert.ok(fbRep.rangeOfMotionDeg !== null && fbRep.rangeOfMotionDeg > 60, 'kicking knee ROM must exceed 60 deg')

// 2. Basketball jump-shot upper-limb kinematics
const bballFrames: PoseKeyframe[] = [
  { timestampSec: 0.0, shoulder: { x: 0.5, y: 0.4, z: 0 }, elbow: { x: 0.6, y: 0.4, z: 0 }, wrist: { x: 0.6, y: 0.3, z: 0 }, hip: { x: 0.5, y: 0.6, z: 0 }, knee: { x: 0.5, y: 0.8, z: 0 }, ankle: { x: 0.5, y: 0.95, z: 0 } },
  { timestampSec: 0.25, shoulder: { x: 0.5, y: 0.4, z: 0 }, elbow: { x: 0.6, y: 0.3, z: 0 }, wrist: { x: 0.68, y: 0.18, z: 0 }, hip: { x: 0.5, y: 0.6, z: 0 }, knee: { x: 0.5, y: 0.8, z: 0 }, ankle: { x: 0.5, y: 0.95, z: 0 } },
]
const bbRep = analyzeMovementSequence('basketball', bballFrames, qualityOk)
assert.equal(bbRep.quality.abstain, false, 'basketball frames must be analyzable')
assert.ok(bbRep.maxPrimaryAngleDeg !== null && bbRep.maxPrimaryAngleDeg > 140, 'basketball elbow release angle must exceed 140 deg')

// 3. Exact 2D Euclidean distal trajectory math (3-4-5 right-angle L-path: path=0.7, disp=0.5, straightness=5/7)
const lPath: PoseKeyframe[] = [
  { timestampSec: 0.0, shoulder: { x: 0, y: 0, z: 0 }, elbow: { x: 0, y: 0, z: 0 }, wrist: { x: 0.1, y: 0.1, z: 0 }, hip: { x: 0, y: 0, z: 0 }, knee: { x: 0, y: 0, z: 0 }, ankle: { x: 0, y: 0, z: 0 } },
  { timestampSec: 0.5, shoulder: { x: 0, y: 0, z: 0 }, elbow: { x: 0, y: 0, z: 0 }, wrist: { x: 0.4, y: 0.1, z: 0 }, hip: { x: 0, y: 0, z: 0 }, knee: { x: 0, y: 0, z: 0 }, ankle: { x: 0, y: 0, z: 0 } },
  { timestampSec: 1.0, shoulder: { x: 0, y: 0, z: 0 }, elbow: { x: 0, y: 0, z: 0 }, wrist: { x: 0.4, y: 0.5, z: 0 }, hip: { x: 0, y: 0, z: 0 }, knee: { x: 0, y: 0, z: 0 }, ankle: { x: 0, y: 0, z: 0 } },
]
const traj = analyzeDistalTrajectory(lPath, 'upper')
assert.equal(traj.landmark, 'wrist')
assert.ok(traj.pathLengthNorm !== null && Math.abs(traj.pathLengthNorm - 0.7) < 1e-4)
assert.ok(traj.displacementNorm !== null && Math.abs(traj.displacementNorm - 0.5) < 1e-4)
assert.ok(traj.straightness01 !== null && Math.abs(traj.straightness01 - 5 / 7) < 0.002)
assert.ok(traj.peakSpeedNormPerSec !== null && Math.abs(traj.peakSpeedNormPerSec - 0.8) < 1e-3)

// 4. Longitudinal comparison: same-sport succeeds (clinicallyReviewed: false); cross-sport refuses fail-closed
const snapPrior = {
  id: 's1', sportId: 'basketball' as const, recordedAtIso: '2026-12-01T00:00:00Z',
  rangeOfMotionDeg: 62.0, peakAngularVelocityDegPerSec: 280.0, meanPrimaryAngleDeg: 132.5, straightness01: 0.82, sampleCount: 4,
}
const snapCurr = {
  id: 's2', sportId: 'basketball' as const, recordedAtIso: '2026-12-07T00:00:00Z',
  rangeOfMotionDeg: 70.5, peakAngularVelocityDegPerSec: 315.0, meanPrimaryAngleDeg: 141.0, straightness01: 0.9, sampleCount: 4,
}
const okCmp = compareBiomechanicsSessions(snapPrior, snapCurr)
assert.equal(okCmp.ok, true)
assert.equal(okCmp.clinicallyReviewed, false)
if (okCmp.ok) {
  assert.equal(okCmp.deltaRomDeg, 8.5)
  assert.equal(okCmp.deltaPeakOmegaDegPerSec, 35)
  assert.equal(okCmp.deltaStraightness01, 0.08)
}

const blockedCmp = compareBiomechanicsSessions(snapPrior, { ...snapCurr, sportId: 'football' })
assert.equal(blockedCmp.ok, false)
assert.equal(blockedCmp.clinicallyReviewed, false)

console.log('universal-biomechanics-trajectory: 9 sports (incl. football & basketball), distal trajectory math & fail-closed longitudinal comparison PASSED')

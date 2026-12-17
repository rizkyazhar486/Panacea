// Pose-from-video kinematics: the math that turns model landmarks into joint angles, ROM, angular velocity
// and rig bone directions. Inputs here are hand-built landmark geometry with known answers, not product data.
import assert from 'node:assert/strict'
import {
  JOINT_SPECS,
  POSE_LANDMARK as L,
  computeFrameJointAngles,
  computeRigPoseTarget,
  frameAtTime,
  nearestFrameIndex,
  summarizePoseTrack,
  toPoseKeyframes,
  worldToRigFrame,
  type PoseFrame,
  type PoseLandmarkPoint,
  type PoseTrack,
} from '../../src/domains/personal-health/engine/poseVideoKinematics.ts'
import { analyzeMovementSequence } from '../../src/domains/personal-health/engine/universalBiomechanicsEngine.ts'

const SOURCE = { model: 'test', modelUrl: 'test', license: 'test', runtime: 'test' }

function blank(): PoseLandmarkPoint[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
}
function frame(t: number, set: Record<number, Partial<PoseLandmarkPoint>>, world?: Record<number, Partial<PoseLandmarkPoint>>): PoseFrame {
  const image = blank()
  for (const [i, p] of Object.entries(set)) image[Number(i)] = { ...image[Number(i)]!, ...p }
  let w: PoseLandmarkPoint[] | null = null
  if (world) {
    w = blank().map((p) => ({ ...p, x: 0, y: 0, z: 0 }))
    for (const [i, p] of Object.entries(world)) w[Number(i)] = { ...w[Number(i)]!, ...p }
  }
  return { timestampSec: t, image, world: w }
}
const angle = (f: PoseFrame, id: string, w = 1000, h = 1000) => computeFrameJointAngles(f, w, h).find((a) => a.id === id)!

// 1. Right-angle knee on a square frame: flexion = 180 − 90 = 90.
{
  const f = frame(0, { [L.leftHip]: { x: 0.5, y: 0.3 }, [L.leftKnee]: { x: 0.5, y: 0.5 }, [L.leftAnkle]: { x: 0.7, y: 0.5 } })
  assert.equal(angle(f, 'leftKnee').image2dDeg, 90)
  assert.equal(angle(f, 'leftKnee').world3dEstDeg, null, 'no world landmarks → no 3D estimate')
}

// 2. Non-square video: normalised coordinates are scaled by pixel size before the angle is taken.
{
  // In pixels: thigh 300 px straight up from the knee, shank 300 px right and 300 px down → included 135°, flexion 45°.
  const f = frame(0, {
    [L.leftHip]: { x: 0.5, y: 0.5 - 300 / 1080 },
    [L.leftKnee]: { x: 0.5, y: 0.5 },
    [L.leftAnkle]: { x: 0.5 + 300 / 1920, y: 0.5 + 300 / 1080 },
  })
  assert.equal(angle(f, 'leftKnee', 1920, 1080).image2dDeg, 45, '1920×1080 diagonal keeps its true 45° after aspect correction')
  assert.notEqual(angle(f, 'leftKnee', 1000, 1000).image2dDeg, 45, 'ignoring the aspect ratio would distort the angle')
}

// 3. Low visibility abstains instead of guessing.
{
  const f = frame(0, { [L.leftHip]: { x: 0.5, y: 0.3 }, [L.leftKnee]: { x: 0.5, y: 0.5 }, [L.leftAnkle]: { x: 0.7, y: 0.5, visibility: 0.3 } })
  const a = angle(f, 'leftKnee')
  assert.equal(a.image2dDeg, null)
  assert.equal(a.minVisibility, 0.3)
  const none: PoseFrame = { timestampSec: 0, image: null, world: null }
  assert.ok(computeFrameJointAngles(none, 1000, 1000).every((r) => r.image2dDeg === null && r.world3dEstDeg === null && r.minVisibility === null))
}

// 4. World landmarks: straight leg in 3D → 0° flexion; elbow at 90° in depth → 90°.
{
  const f = frame(0, {}, {
    [L.rightHip]: { x: -0.1, y: 0, z: 0 }, [L.rightKnee]: { x: -0.1, y: 0.42, z: 0 }, [L.rightAnkle]: { x: -0.1, y: 0.84, z: 0 },
    [L.rightShoulder]: { x: -0.18, y: -0.5, z: 0 }, [L.rightElbow]: { x: -0.18, y: -0.2, z: 0 }, [L.rightWrist]: { x: -0.18, y: -0.2, z: -0.25 },
  })
  assert.equal(angle(f, 'rightKnee').world3dEstDeg, 0)
  assert.equal(angle(f, 'rightElbow').world3dEstDeg, 90)
}

// 5. Nearest-frame lookup and the half-period window (no stale pose shown across gaps).
{
  const frames = [0, 0.1, 0.2, 0.6].map((t) => ({ timestampSec: t, image: null, world: null }))
  assert.equal(nearestFrameIndex(frames, -1), 0)
  assert.equal(nearestFrameIndex(frames, 0.14), 1)
  assert.equal(nearestFrameIndex(frames, 0.16), 2)
  assert.equal(nearestFrameIndex(frames, 9), 3)
  assert.equal(nearestFrameIndex([], 1), -1)
  const track: PoseTrack = { frames, sampleFps: 10, videoWidthPx: 100, videoHeightPx: 100, durationSec: 0.6, source: SOURCE }
  assert.equal(frameAtTime(track, 0.12)?.timestampSec, 0.1)
  assert.equal(frameAtTime(track, 0.4), null, 'between samples 0.2 and 0.6 nothing is shown')
}

// 6. Track summary: knee flexion ramps 0→90° over 1 s at 10 samples/s → ROM 90°, peak ω 90°/s.
{
  const frames: PoseFrame[] = []
  for (let i = 0; i <= 10; i++) {
    const flex = (i / 10) * 90
    const rad = (flex * Math.PI) / 180
    // Thigh vertical; shank rotated by `flex` from straight down.
    frames.push(frame(i / 10, {
      [L.leftHip]: { x: 0.5, y: 0.3 }, [L.leftKnee]: { x: 0.5, y: 0.5 },
      [L.leftAnkle]: { x: 0.5 + 0.2 * Math.sin(rad), y: 0.5 + 0.2 * Math.cos(rad) },
    }))
  }
  frames.push({ timestampSec: 1.1, image: null, world: null })
  const track: PoseTrack = { frames, sampleFps: 10, videoWidthPx: 1000, videoHeightPx: 1000, durationSec: 1.1, source: SOURCE }
  const s = summarizePoseTrack(track)
  assert.equal(s.frameCount, 12)
  assert.equal(s.detectedFrameCount, 11)
  const knee = s.joints.find((j) => j.id === 'leftKnee')!
  assert.equal(knee.validSamples, 11)
  assert.equal(knee.minDeg, 0)
  assert.equal(knee.maxDeg, 90)
  assert.equal(knee.romDeg, 90)
  assert.equal(knee.peakAngularVelocityDegPerSec, 90)
  assert.equal(s.joints.length, JOINT_SPECS.length)
}

// 7. Real landmarks feed the existing engine: toPoseKeyframes → analyzeMovementSequence (no duplicate engine).
{
  const frames: PoseFrame[] = []
  for (let i = 0; i <= 20; i++) {
    const t = i / 10
    const flex = 60 * Math.sin((Math.PI * i) / 20) // 0 → 60 → 0 over 2 s
    const rad = (flex * Math.PI) / 180
    frames.push(frame(t, {
      [L.rightShoulder]: { x: 0.5, y: 0.1 }, [L.rightElbow]: { x: 0.5, y: 0.25 }, [L.rightWrist]: { x: 0.5, y: 0.4 },
      [L.rightHip]: { x: 0.5, y: 0.3 }, [L.rightKnee]: { x: 0.5, y: 0.5 },
      [L.rightAnkle]: { x: 0.5 + 0.2 * Math.sin(rad), y: 0.5 + 0.2 * Math.cos(rad) },
    }))
  }
  const track: PoseTrack = { frames, sampleFps: 10, videoWidthPx: 640, videoHeightPx: 640, durationSec: 2, source: SOURCE }
  const kfs = toPoseKeyframes(track, 'right')
  assert.equal(kfs.length, 21)
  const report = analyzeMovementSequence('running', kfs, { durationSec: 2, widthPx: 640, heightPx: 640, fps: 10, meanLandmarkVisibility01: 0.9 })
  // fps 10 < 15 fails the engine's quality gate: it must abstain, not invent numbers.
  assert.equal(report.quality.abstain, true)
  const ok = analyzeMovementSequence('running', kfs, { durationSec: 2, widthPx: 640, heightPx: 640, fps: 15, meanLandmarkVisibility01: 0.9 })
  assert.equal(ok.quality.passed, true)
  assert.equal(ok.minPrimaryAngleDeg, 120, 'included knee angle at 60° flexion')
  assert.equal(ok.maxPrimaryAngleDeg, 180)
  assert.equal(ok.rangeOfMotionDeg, 60)
}

// 8. Retargeting frame: model world (x right, y down, z away) → rig (y up, z toward viewer), proper rotation.
{
  const ex = worldToRigFrame({ x: 1, y: 0, z: 0 })
  const ey = worldToRigFrame({ x: 0, y: 1, z: 0 })
  const ez = worldToRigFrame({ x: 0, y: 0, z: 1 })
  const det = ex.x * (ey.y * ez.z - ey.z * ez.y) - ex.y * (ey.x * ez.z - ey.z * ez.x) + ex.z * (ey.x * ez.y - ey.y * ez.x)
  assert.equal(det, 1, 'no mirroring: the rig is not a reflected copy of the subject')

  // Subject facing the camera: their left hip appears on image right (+x).
  const f = frame(0, { [L.rightKnee]: { visibility: 0 } }, {
    [L.leftHip]: { x: 0.1, y: 0, z: 0 }, [L.rightHip]: { x: -0.1, y: 0, z: 0 },
    [L.leftShoulder]: { x: 0.18, y: -0.5, z: 0 }, [L.rightShoulder]: { x: -0.18, y: -0.5, z: 0 },
    [L.leftKnee]: { x: 0.1, y: 0.42, z: 0 }, [L.leftAnkle]: { x: 0.1, y: 0.42, z: -0.42 },
  })
  const target = computeRigPoseTarget(f)
  assert.equal(target.truthClass, 'retargeted_est')
  const near = (a: { x: number; y: number; z: number }, b: [number, number, number]) =>
    assert.ok(Math.abs(a.x - b[0]) < 1e-9 && Math.abs(a.y - b[1]) < 1e-9 && Math.abs(a.z - b[2]) < 1e-9, JSON.stringify(a))
  near(target.pelvis!.xLeft, [1, 0, 0])
  near(target.pelvis!.yUp, [0, 1, 0])
  near(target.pelvis!.zForward, [0, 0, 1])
  near(target.bones['THIGH.L']!, [0, -1, 0])
  near(target.bones['SHIN.L']!, [0, 0, 1]) // shank toward the camera (z smaller in model = closer)
  assert.equal(target.bones['THIGH.R'], undefined, 'right knee not seen → right thigh and shank stay at rest, no guess')
  assert.equal(target.bones['SHIN.R'], undefined)

  const hidden = frame(0, { [L.leftKnee]: { visibility: 0.2 } }, {
    [L.leftHip]: { x: 0.1, y: 0, z: 0 }, [L.leftKnee]: { x: 0.1, y: 0.42, z: 0 },
  })
  assert.equal(computeRigPoseTarget(hidden).bones['THIGH.L'], undefined, 'image visibility gates the 3D bone too')
  assert.equal(computeRigPoseTarget({ timestampSec: 0, image: null, world: null }).pelvis, null)
}


// 9. Negative and boundary cases (paired: each differs only in the condition under test).
{
  const base = { [L.leftHip]: { x: 0.5, y: 0.3 }, [L.leftKnee]: { x: 0.5, y: 0.5 }, [L.leftAnkle]: { x: 0.7, y: 0.5 } }
  // Visibility exactly at the threshold is accepted; one step below is refused.
  assert.equal(angle(frame(0, { ...base, [L.leftAnkle]: { x: 0.7, y: 0.5, visibility: 0.5 } }), 'leftKnee').image2dDeg, 90)
  assert.equal(angle(frame(0, { ...base, [L.leftAnkle]: { x: 0.7, y: 0.5, visibility: 0.49 } }), 'leftKnee').image2dDeg, null)
  // Non-finite coordinates are refused, not coerced.
  assert.equal(angle(frame(0, { ...base, [L.leftAnkle]: { x: Number.NaN, y: 0.5 } }), 'leftKnee').image2dDeg, null)
  assert.equal(angle(frame(0, { ...base, [L.leftAnkle]: { x: Infinity, y: 0.5 } }), 'leftKnee').image2dDeg, null)
  // Missing or invalid video size refuses the 2D angle (cannot correct the aspect ratio).
  for (const [w, h] of [[0, 1080], [1920, Number.NaN], [-5, 10]] as const) {
    assert.equal(angle(frame(0, base), 'leftKnee', w, h).image2dDeg, null)
  }
  assert.equal(angle(frame(0, base), 'leftKnee', 1000, 1000).image2dDeg, 90, 'same frame with a valid size is accepted')
  // Degenerate geometry (two landmarks at one point) abstains.
  assert.equal(angle(frame(0, { ...base, [L.leftAnkle]: { x: 0.5, y: 0.5 } }), 'leftKnee').image2dDeg, null)
  // Time lookups reject non-finite time.
  assert.equal(nearestFrameIndex([{ timestampSec: 0, image: null, world: null }], Number.NaN), -1)
  // Sync window boundary: half a period (0.05 s at 10/s) + 0.02 s tolerance.
  const track: PoseTrack = { frames: [{ timestampSec: 1, image: null, world: null }], sampleFps: 10, videoWidthPx: 1, videoHeightPx: 1, durationSec: 1, source: SOURCE }
  assert.equal(frameAtTime(track, 1.069)?.timestampSec, 1)
  assert.equal(frameAtTime(track, 1.071), null)
}

// 10. Angular velocity is not computed across a gap in detection longer than two sample periods.
{
  const knee = (t: number, flex: number) => {
    const rad = (flex * Math.PI) / 180
    return frame(t, { [L.leftHip]: { x: 0.5, y: 0.3 }, [L.leftKnee]: { x: 0.5, y: 0.5 }, [L.leftAnkle]: { x: 0.5 + 0.2 * Math.sin(rad), y: 0.5 + 0.2 * Math.cos(rad) } })
  }
  const gap: PoseTrack = { frames: [knee(0, 0), knee(0.1, 10), knee(1.0, 90)], sampleFps: 10, videoWidthPx: 1000, videoHeightPx: 1000, durationSec: 1, source: SOURCE }
  const j = summarizePoseTrack(gap).joints.find((x) => x.id === 'leftKnee')!
  assert.equal(j.peakAngularVelocityDegPerSec, 100, 'only the 0→0.1 s pair counts; the 0.9 s gap is skipped')
  assert.equal(j.romDeg, 90, 'range still uses every valid sample')
  const empty: PoseTrack = { frames: [], sampleFps: 10, videoWidthPx: 1, videoHeightPx: 1, durationSec: 0, source: SOURCE }
  const es = summarizePoseTrack(empty)
  assert.equal(es.detectedFraction, 0)
  assert.ok(es.joints.every((x) => x.validSamples === 0 && x.romDeg === null && x.peakAngularVelocityDegPerSec === null))
  assert.deepEqual(toPoseKeyframes(empty, 'left'), [])
}

console.log('pose video kinematics: aspect-correct 2D angles, 3D estimates, abstention, sync window, ROM/ω, engine reuse, rig retarget frame')

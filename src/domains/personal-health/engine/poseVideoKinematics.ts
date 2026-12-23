/**
 * Pose-from-video kinematics for the Biomechanics Motion Lab.
 *
 * Input: per-frame landmarks produced by a pose-estimation model (MediaPipe Pose Landmarker,
 * BlazePose GHUM 3D, 33 landmarks) run on the user's own video, in the browser.
 * Output: joint angles, range of motion, angular velocity and bone directions for retargeting.
 *
 * Truth classes kept apart on every value:
 * - 'model_image_2d'      image-plane angle from 2D landmarks the model inferred from the video pixels.
 *                         Not a calibrated goniometer: out-of-plane motion foreshortens it.
 * - 'model_world_3d_est'  angle from the model's 3D "world" landmarks (metres, hip-centred). Depth is
 *                         a monocular estimate, never a measured depth.
 * - 'retargeted_est'      segment directions applied to the anatomical rig (swing only; twist about
 *                         the bone axis is not observable from these landmarks and is left at rest).
 * Simulated / reference curves (gait presets, ROM clips) stay outside this module.
 *
 * Pure and deterministic. Missing or low-visibility landmarks abstain (null); nothing is interpolated
 * or invented.
 */

import {
  angularVelocityDegPerSec,
  jointAngleDeg,
  type PoseKeyframe,
  type Vec3,
} from './universalBiomechanicsEngine.ts'

/** BlazePose 33-landmark topology, index = position in the model output. */
export const POSE_LANDMARK = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftPinky: 17,
  rightPinky: 18,
  leftIndex: 19,
  rightIndex: 20,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
} as const

export const POSE_LANDMARK_COUNT = 33

/** Bones drawn over the video. Face points are left out on purpose (not used for kinematics). */
export const POSE_SKELETON_EDGES: readonly (readonly [number, number])[] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 19], [16, 20], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
]

export interface PoseLandmarkPoint {
  readonly x: number
  readonly y: number
  readonly z: number
  /** Model's visibility score 0..1 (absent in some outputs). */
  readonly visibility?: number
}

export interface PoseFrame {
  readonly timestampSec: number
  /** Normalised image coordinates (x,y in 0..1 of width/height), null when no person was detected. */
  readonly image: readonly PoseLandmarkPoint[] | null
  /** Model world coordinates in metres, origin at mid-hip, x right / y down / z away from camera (image convention). */
  readonly world: readonly PoseLandmarkPoint[] | null
}

export interface PoseTrackSource {
  readonly model: string
  readonly modelUrl: string
  readonly license: string
  readonly runtime: string
}

export interface PoseTrack {
  readonly frames: readonly PoseFrame[]
  readonly sampleFps: number
  readonly videoWidthPx: number
  readonly videoHeightPx: number
  readonly durationSec: number
  readonly source: PoseTrackSource
}

export const MIN_LANDMARK_VISIBILITY = 0.5

/** Longest clip processed in one pass; keeps memory and time bounded on phones. */
export const MAX_ANALYSIS_SECONDS = 120

export type JointId =
  | 'leftKnee' | 'rightKnee'
  | 'leftHip' | 'rightHip'
  | 'leftElbow' | 'rightElbow'
  | 'leftShoulder' | 'rightShoulder'
  | 'leftAnkle' | 'rightAnkle'

export interface JointSpec {
  readonly id: JointId
  readonly label: string
  /** Three landmarks: proximal, vertex, distal. */
  readonly triplet: readonly [number, number, number]
  /** What the reported number means. 'flexion' = 180 − included angle; 'included' = the angle itself. */
  readonly report: 'flexion' | 'included'
  readonly meaning: string
}

const L = POSE_LANDMARK
export const JOINT_SPECS: readonly JointSpec[] = [
  { id: 'leftKnee', label: 'Left knee flexion', triplet: [L.leftHip, L.leftKnee, L.leftAnkle], report: 'flexion', meaning: '180° − hip–knee–ankle angle (0° = straight leg)' },
  { id: 'rightKnee', label: 'Right knee flexion', triplet: [L.rightHip, L.rightKnee, L.rightAnkle], report: 'flexion', meaning: '180° − hip–knee–ankle angle (0° = straight leg)' },
  { id: 'leftHip', label: 'Left trunk–thigh flexion', triplet: [L.leftShoulder, L.leftHip, L.leftKnee], report: 'flexion', meaning: '180° − shoulder–hip–knee angle; trunk-referenced, not pelvis-referenced hip flexion' },
  { id: 'rightHip', label: 'Right trunk–thigh flexion', triplet: [L.rightShoulder, L.rightHip, L.rightKnee], report: 'flexion', meaning: '180° − shoulder–hip–knee angle; trunk-referenced, not pelvis-referenced hip flexion' },
  { id: 'leftElbow', label: 'Left elbow flexion', triplet: [L.leftShoulder, L.leftElbow, L.leftWrist], report: 'flexion', meaning: '180° − shoulder–elbow–wrist angle (0° = straight arm)' },
  { id: 'rightElbow', label: 'Right elbow flexion', triplet: [L.rightShoulder, L.rightElbow, L.rightWrist], report: 'flexion', meaning: '180° − shoulder–elbow–wrist angle (0° = straight arm)' },
  { id: 'leftShoulder', label: 'Left arm–trunk angle', triplet: [L.leftHip, L.leftShoulder, L.leftElbow], report: 'included', meaning: 'hip–shoulder–elbow angle (arm elevation relative to trunk, any plane)' },
  { id: 'rightShoulder', label: 'Right arm–trunk angle', triplet: [L.rightHip, L.rightShoulder, L.rightElbow], report: 'included', meaning: 'hip–shoulder–elbow angle (arm elevation relative to trunk, any plane)' },
  { id: 'leftAnkle', label: 'Left shank–foot angle', triplet: [L.leftKnee, L.leftAnkle, L.leftFootIndex], report: 'included', meaning: 'knee–ankle–toe angle (≈90° at neutral; smaller = dorsiflexed)' },
  { id: 'rightAnkle', label: 'Right shank–foot angle', triplet: [L.rightKnee, L.rightAnkle, L.rightFootIndex], report: 'included', meaning: 'knee–ankle–toe angle (≈90° at neutral; smaller = dorsiflexed)' },
]

export interface JointAngleReading {
  readonly id: JointId
  /** Image-plane value (truth class 'model_image_2d'), null when any landmark is missing or not visible. */
  readonly image2dDeg: number | null
  /** World-landmark value (truth class 'model_world_3d_est'), null when unavailable. */
  readonly world3dEstDeg: number | null
  /** Lowest visibility of the three landmarks, null when no landmarks. */
  readonly minVisibility: number | null
}

function visibilityOf(p: PoseLandmarkPoint | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility) ? p.visibility : 1
}

function finitePoint(p: PoseLandmarkPoint | undefined): p is PoseLandmarkPoint {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
}

function toReported(spec: JointSpec, included: number | null): number | null {
  if (included === null) return null
  return Number((spec.report === 'flexion' ? 180 - included : included).toFixed(1))
}

/**
 * Joint angles for one frame. 2D angles scale normalised x/y by the video's pixel size so a
 * non-square frame does not distort the angle.
 */
export function computeFrameJointAngles(
  frame: PoseFrame,
  videoWidthPx: number,
  videoHeightPx: number,
  minVisibility = MIN_LANDMARK_VISIBILITY,
): JointAngleReading[] {
  const w = Number.isFinite(videoWidthPx) && videoWidthPx > 0 ? videoWidthPx : NaN
  const h = Number.isFinite(videoHeightPx) && videoHeightPx > 0 ? videoHeightPx : NaN
  return JOINT_SPECS.map((spec) => {
    const [a, b, c] = spec.triplet
    const img = frame.image
    const wld = frame.world
    const pts = img ? [img[a], img[b], img[c]] : []
    const vis = img ? Math.min(...pts.map(visibilityOf)) : null
    const visible = vis !== null && vis >= minVisibility

    let image2dDeg: number | null = null
    if (img && visible && pts.every(finitePoint) && Number.isFinite(w) && Number.isFinite(h)) {
      const [pa, pb, pc] = pts as PoseLandmarkPoint[]
      const v = (p: PoseLandmarkPoint): Vec3 => ({ x: p.x * w, y: p.y * h, z: 0 })
      image2dDeg = toReported(spec, jointAngleDeg(v(pa!), v(pb!), v(pc!)))
    }

    let world3dEstDeg: number | null = null
    if (wld && visible) {
      const wp = [wld[a], wld[b], wld[c]]
      if (wp.every(finitePoint)) {
        const [pa, pb, pc] = wp as PoseLandmarkPoint[]
        world3dEstDeg = toReported(spec, jointAngleDeg(pa!, pb!, pc!))
      }
    }

    return { id: spec.id, image2dDeg, world3dEstDeg, minVisibility: vis === null ? null : Number(vis.toFixed(3)) }
  })
}

/** Index of the frame closest in time to t (binary search over sorted timestamps); -1 for an empty track. */
export function nearestFrameIndex(frames: readonly PoseFrame[], tSec: number): number {
  if (frames.length === 0 || !Number.isFinite(tSec)) return -1
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (frames[mid]!.timestampSec < tSec) lo = mid + 1
    else hi = mid
  }
  if (lo > 0 && Math.abs(frames[lo - 1]!.timestampSec - tSec) <= Math.abs(frames[lo]!.timestampSec - tSec)) return lo - 1
  return lo
}

/**
 * Frame shown at time t: the nearest sample, but only when it lies within half a sample period
 * (plus a small tolerance). Outside that window nothing is shown rather than a stale pose.
 */
export function frameAtTime(track: PoseTrack, tSec: number): PoseFrame | null {
  const i = nearestFrameIndex(track.frames, tSec)
  if (i < 0) return null
  const f = track.frames[i]!
  const halfPeriod = track.sampleFps > 0 ? 0.5 / track.sampleFps : 0
  return Math.abs(f.timestampSec - tSec) <= halfPeriod + 0.02 ? f : null
}

export interface JointSeriesSummary {
  readonly id: JointId
  readonly validSamples: number
  readonly minDeg: number | null
  readonly maxDeg: number | null
  readonly romDeg: number | null
  /** Largest |Δθ/Δt| between consecutive valid samples, only across gaps ≤ 2 sample periods. */
  readonly peakAngularVelocityDegPerSec: number | null
}

export interface PoseTrackSummary {
  readonly frameCount: number
  readonly detectedFrameCount: number
  readonly detectedFraction: number
  /** Mean visibility of the 12 limb landmarks over detected frames. */
  readonly meanLimbVisibility: number
  readonly joints: readonly JointSeriesSummary[]
  readonly basis: 'model_image_2d' | 'model_world_3d_est'
}

const LIMB_POINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]

export function jointSeries(
  track: PoseTrack,
  id: JointId,
  basis: 'model_image_2d' | 'model_world_3d_est',
): { t: number; deg: number }[] {
  const out: { t: number; deg: number }[] = []
  for (const f of track.frames) {
    const r = computeFrameJointAngles(f, track.videoWidthPx, track.videoHeightPx).find((x) => x.id === id)
    const v = basis === 'model_image_2d' ? r?.image2dDeg : r?.world3dEstDeg
    if (typeof v === 'number') out.push({ t: f.timestampSec, deg: v })
  }
  return out
}

export function summarizePoseTrack(
  track: PoseTrack,
  basis: 'model_image_2d' | 'model_world_3d_est' = 'model_image_2d',
): PoseTrackSummary {
  const detected = track.frames.filter((f) => f.image && f.image.length === POSE_LANDMARK_COUNT)
  let visSum = 0
  let visN = 0
  for (const f of detected) {
    for (const i of LIMB_POINTS) {
      visSum += visibilityOf(f.image![i])
      visN++
    }
  }
  const maxGap = track.sampleFps > 0 ? 2 / track.sampleFps + 1e-6 : Infinity
  const joints = JOINT_SPECS.map((spec): JointSeriesSummary => {
    const s = jointSeries(track, spec.id, basis)
    if (s.length === 0) return { id: spec.id, validSamples: 0, minDeg: null, maxDeg: null, romDeg: null, peakAngularVelocityDegPerSec: null }
    const vals = s.map((p) => p.deg)
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    let peak: number | null = null
    for (let i = 1; i < s.length; i++) {
      const dt = s[i]!.t - s[i - 1]!.t
      if (dt > maxGap) continue
      const w = angularVelocityDegPerSec(s[i - 1]!.deg, s[i]!.deg, dt)
      if (w !== null && (peak === null || Math.abs(w) > Math.abs(peak))) peak = w
    }
    return {
      id: spec.id,
      validSamples: s.length,
      minDeg: Number(min.toFixed(1)),
      maxDeg: Number(max.toFixed(1)),
      romDeg: Number((max - min).toFixed(1)),
      peakAngularVelocityDegPerSec: peak === null ? null : Number(Math.abs(peak).toFixed(1)),
    }
  })
  return {
    frameCount: track.frames.length,
    detectedFrameCount: detected.length,
    detectedFraction: track.frames.length ? Number((detected.length / track.frames.length).toFixed(3)) : 0,
    meanLimbVisibility: visN ? Number((visSum / visN).toFixed(3)) : 0,
    joints,
    basis,
  }
}

/**
 * Map detected frames to the existing engine's PoseKeyframe (one side) so analyzeMovementSequence
 * and validateVideoQualityGate run on real landmarks. Coordinates are image pixels (z = 0).
 */
export function toPoseKeyframes(track: PoseTrack, side: 'left' | 'right'): PoseKeyframe[] {
  const s = side === 'left'
    ? { sh: L.leftShoulder, el: L.leftElbow, wr: L.leftWrist, hp: L.leftHip, kn: L.leftKnee, an: L.leftAnkle }
    : { sh: L.rightShoulder, el: L.rightElbow, wr: L.rightWrist, hp: L.rightHip, kn: L.rightKnee, an: L.rightAnkle }
  const w = track.videoWidthPx
  const h = track.videoHeightPx
  const out: PoseKeyframe[] = []
  for (const f of track.frames) {
    const img = f.image
    if (!img) continue
    const ids = [s.sh, s.el, s.wr, s.hp, s.kn, s.an]
    if (ids.some((i) => !finitePoint(img[i]) || visibilityOf(img[i]) < MIN_LANDMARK_VISIBILITY)) continue
    const v = (i: number): Vec3 => ({ x: img[i]!.x * w, y: img[i]!.y * h, z: 0 })
    out.push({ timestampSec: f.timestampSec, shoulder: v(s.sh), elbow: v(s.el), wrist: v(s.wr), hip: v(s.hp), knee: v(s.kn), ankle: v(s.an) })
  }
  return out
}

// ── Retargeting: world landmarks → rig-frame bone directions ────────────────

/** Rig bones the retargeter drives, matched to node names in bodyexposure/adult_male.rig_rom.glb. */
export type RigBoneId =
  | 'THIGH.L' | 'SHIN.L' | 'FOOT.L'
  | 'THIGH.R' | 'SHIN.R' | 'FOOT.R'
  | 'UPPER_ARM.L' | 'FOREARM.L'
  | 'UPPER_ARM.R' | 'FOREARM.R'

/** Bone → [from, to] landmark pair that defines its direction. Rig 'L' = the subject's anatomical left. */
export const RIG_BONE_LANDMARKS: Readonly<Record<RigBoneId, readonly [number, number]>> = {
  'THIGH.L': [L.leftHip, L.leftKnee],
  'SHIN.L': [L.leftKnee, L.leftAnkle],
  'FOOT.L': [L.leftAnkle, L.leftFootIndex],
  'THIGH.R': [L.rightHip, L.rightKnee],
  'SHIN.R': [L.rightKnee, L.rightAnkle],
  'FOOT.R': [L.rightAnkle, L.rightFootIndex],
  'UPPER_ARM.L': [L.leftShoulder, L.leftElbow],
  'FOREARM.L': [L.leftElbow, L.leftWrist],
  'UPPER_ARM.R': [L.rightShoulder, L.rightElbow],
  'FOREARM.R': [L.rightElbow, L.rightWrist],
}

/**
 * Model world frame (x right in image, y down, z away from camera) → rig/three.js frame
 * (y up, z toward the viewer). A proper rotation (det = +1): (x, y, z) → (x, −y, −z).
 */
export function worldToRigFrame(p: PoseLandmarkPoint): Vec3 {
  return { x: p.x, y: -p.y, z: -p.z }
}

function unit(v: Vec3): Vec3 | null {
  const n = Math.hypot(v.x, v.y, v.z)
  if (!Number.isFinite(n) || n < 1e-6) return null
  return { x: v.x / n, y: v.y / n, z: v.z / n }
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

export interface RigPoseTarget {
  readonly truthClass: 'retargeted_est'
  /** Pelvis orthonormal frame in rig coordinates: x = subject's left, y = up (mid-hip → mid-shoulder), z = forward. */
  readonly pelvis: { readonly xLeft: Vec3; readonly yUp: Vec3; readonly zForward: Vec3 } | null
  /** Unit direction (rig frame) for each bone that had both landmarks visible. Missing bones stay at rest. */
  readonly bones: Partial<Record<RigBoneId, Vec3>>
}

export function computeRigPoseTarget(frame: PoseFrame, minVisibility = MIN_LANDMARK_VISIBILITY): RigPoseTarget {
  const wld = frame.world
  const img = frame.image
  if (!wld || wld.length !== POSE_LANDMARK_COUNT) return { truthClass: 'retargeted_est', pelvis: null, bones: {} }
  const ok = (i: number) => finitePoint(wld[i]) && visibilityOf(img?.[i] ?? wld[i]) >= minVisibility
  const P = (i: number) => worldToRigFrame(wld[i]!)

  const bones: Partial<Record<RigBoneId, Vec3>> = {}
  for (const [bone, [a, b]] of Object.entries(RIG_BONE_LANDMARKS) as [RigBoneId, readonly [number, number]][]) {
    if (!ok(a) || !ok(b)) continue
    const d = unit(sub(P(b), P(a)))
    if (d) bones[bone] = d
  }

  let pelvis: RigPoseTarget['pelvis'] = null
  if ([L.leftHip, L.rightHip, L.leftShoulder, L.rightShoulder].every(ok)) {
    const xLeft = unit(sub(P(L.leftHip), P(L.rightHip)))
    const midHip = { x: (P(L.leftHip).x + P(L.rightHip).x) / 2, y: (P(L.leftHip).y + P(L.rightHip).y) / 2, z: (P(L.leftHip).z + P(L.rightHip).z) / 2 }
    const midSh = { x: (P(L.leftShoulder).x + P(L.rightShoulder).x) / 2, y: (P(L.leftShoulder).y + P(L.rightShoulder).y) / 2, z: (P(L.leftShoulder).z + P(L.rightShoulder).z) / 2 }
    const upRaw = unit(sub(midSh, midHip))
    if (xLeft && upRaw) {
      // Gram–Schmidt: keep the hip axis, make "up" orthogonal to it, forward = x × y (right-handed).
      const dot = upRaw.x * xLeft.x + upRaw.y * xLeft.y + upRaw.z * xLeft.z
      const yUp = unit({ x: upRaw.x - dot * xLeft.x, y: upRaw.y - dot * xLeft.y, z: upRaw.z - dot * xLeft.z })
      if (yUp) {
        const zForward = unit(cross(xLeft, yUp))
        if (zForward) pelvis = { xLeft, yUp, zForward }
      }
    }
  }
  return { truthClass: 'retargeted_est', pelvis, bones }
}

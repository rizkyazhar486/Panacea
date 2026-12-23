/**
 * PanaceaMed OS — Unified Video Biomechanics, Spatial Perception & Neural Intent Kernel.
 *
 * Pure deterministic computational foundations for ARTICLE III (Unified Biomechanics & Sports AI Coach),
 * LiDAR Spatial Perception (§3 & §13), Universal CV (§IV–VII), and AI Synthesis Neural Safety (§III & §X).
 *
 * Strict Epistemic Rules:
 * - Language models never invent numeric measurements; every kinematic value is computed here.
 * - Direct image-space / calibrated kinematics are separated from modeled kinetics (force/torque/power).
 * - Monocular RGB video is never labeled as LiDAR depth or direct EMG/EEG neural recording.
 * - Insufficient video quality, missing calibration, or degenerate landmarks abstain fail-closed.
 */

export type SportBiomechanicsId =
  | 'running'
  | 'tennis'
  | 'padel'
  | 'golf'
  | 'cycling'
  | 'swimming'
  | 'football'
  | 'basketball'
  | 'strength'

export type SpatialAcquisitionMode =
  | 'native_lidar'
  | 'hardware_depth'
  | 'stereo_reconstruction'
  | 'monocular_estimated_depth'
  | 'photogrammetry'
  | 'imported_measured_mesh'
  | 'synthetic_simulation'

export interface Vec3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface CameraIntrinsics {
  readonly fx: number
  readonly fy: number
  readonly cx: number
  readonly cy: number
}

export interface SpatialAcquisitionMetadata {
  readonly mode: SpatialAcquisitionMode
  readonly deviceLabel: string
  readonly capturedAtIso: string
  readonly coordinateFrame: 'camera_optical' | 'world_yup' | 'image_normalized_2d'
  readonly unit: 'meters' | 'millimeters' | 'pixels_uncalibrated'
  readonly confidence01: number
  readonly processingVersion: string
  readonly isActualLidar: boolean
}

export interface SportAdapterSpec {
  readonly id: SportBiomechanicsId
  readonly label: string
  readonly maturityStatus: 'validated_kinematics' | 'configurable_adapter'
  readonly cameraSetupGuidance: string
  readonly phases: readonly string[]
  readonly observableKinematics: readonly string[]
  readonly requiresAdditionalSensors: readonly string[]
  readonly referenceRanges: {
    readonly primaryJointLabel: string
    readonly minDeg: number
    readonly maxDeg: number
    readonly referenceNote: string
  }
}

export const SPORT_BIOMECHANICS_REGISTRY: Readonly<Record<SportBiomechanicsId, SportAdapterSpec>> = {
  running: {
    id: 'running',
    label: 'Running & Walking',
    maturityStatus: 'validated_kinematics',
    cameraSetupGuidance: 'Place camera perpendicular (sagittal side view) 3–4 m away at hip height, >= 30 fps, full body visible.',
    phases: ['foot_strike', 'mid_stance', 'toe_off', 'swing_recovery'],
    observableKinematics: ['Cadence (spm)', 'Knee flexion angle (deg)', 'Trunk forward lean (deg)', 'Bilateral symmetry ASI (%)'],
    requiresAdditionalSensors: ['Ground reaction force (force plate)', 'Internal tibial bone load', 'VO2max (metabolic cart)'],
    referenceRanges: {
      primaryJointLabel: 'Mid-stance knee flexion',
      minDeg: 135,
      maxDeg: 162,
      referenceNote: 'Typical recreational stance knee angle range (135°–162° interior); varies by speed and anthropometry.',
    },
  },
  tennis: {
    id: 'tennis',
    label: 'Tennis (Serve / Forehand / Backhand)',
    maturityStatus: 'validated_kinematics',
    cameraSetupGuidance: 'Record from side-rear 45° angle 5–6 m away at >= 60 fps so full racket swing, shoulder, elbow, hip and feet stay in frame.',
    phases: ['preparation', 'loading_trophy', 'acceleration', 'contact', 'follow_through', 'recovery'],
    observableKinematics: ['Elbow extension at contact (deg)', 'Shoulder abduction/elevation (deg)', 'Trunk rotation timing', 'Angular velocity ω (deg/s)'],
    requiresAdditionalSensors: ['Racket impact force (N)', 'Internal rotator cuff torque', 'Ball spin RPM (unless calibrated high-speed tracking)'],
    referenceRanges: {
      primaryJointLabel: 'Elbow angle near contact',
      minDeg: 145,
      maxDeg: 175,
      referenceNote: 'Extended lever at contact (145°–175°) supports reach and kinetic transfer without hyperextension.',
    },
  },
  padel: {
    id: 'padel',
    label: 'Padel',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Position behind glass baseline or 45° sideline capturing split-step, bandeja overhead preparation and footwork.',
    phases: ['split_step', 'unit_turn', 'contact', 'recovery_position'],
    observableKinematics: ['Shoulder-elbow overhead angle', 'Knee bend depth in split-step', 'Recovery step timing'],
    requiresAdditionalSensors: ['Impact torque', 'Court-calibrated ball velocity without homography reference'],
    referenceRanges: {
      primaryJointLabel: 'Overhead elbow angle',
      minDeg: 120,
      maxDeg: 165,
      referenceNote: 'Controlled compact elbow extension for bandeja/vibora contact.',
    },
  },
  golf: {
    id: 'golf',
    label: 'Golf Swing',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Record face-on or down-the-line at waist height >= 60 fps with full club arc visible.',
    phases: ['address', 'backswing', 'transition', 'downswing', 'impact', 'follow_through'],
    observableKinematics: ['Lead-arm elbow extension', 'Spine tilt maintenance', 'Tempo ratio (backswing:downswing)'],
    requiresAdditionalSensors: ['Ground pressure shift (pressure mat)', 'Clubhead loft/launch spin (launch monitor)'],
    referenceRanges: {
      primaryJointLabel: 'Lead elbow at impact',
      minDeg: 155,
      maxDeg: 178,
      referenceNote: 'Stable lead-arm radius through impact supports consistent low-point control.',
    },
  },
  cycling: {
    id: 'cycling',
    label: 'Cycling Bike-Fit & Cadence',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Sagittal perpendicular side view 3 m away at bottom-bracket height showing hip, knee, ankle and pedal stroke.',
    phases: ['top_dead_center', 'power_downstroke', 'bottom_dead_center', 'recovery_upstroke'],
    observableKinematics: ['Knee angle at bottom dead center (deg)', 'Pedaling cadence (rpm)', 'Trunk flexion angle'],
    requiresAdditionalSensors: ['Pedal torque / power watts (power meter)', 'Muscle activation (EMG)'],
    referenceRanges: {
      primaryJointLabel: 'Bottom-dead-center knee angle',
      minDeg: 140,
      maxDeg: 150,
      referenceNote: 'Common road bike-fit dynamic knee angle range (30°–40° flexion = 140°–150° interior angle).',
    },
  },
  swimming: {
    id: 'swimming',
    label: 'Swimming (Above-Water Kinematics)',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Record above-water sagittal or front angle. Optical water refraction prevents uncalibrated underwater depth estimation.',
    phases: ['entry_catch', 'pull_through', 'recovery', 'breath_rotation'],
    observableKinematics: ['Above-water stroke rate (cycles/min)', 'Shoulder/head roll timing'],
    requiresAdditionalSensors: ['Underwater drag force', 'Refraction-calibrated underwater 3D kinematics'],
    referenceRanges: {
      primaryJointLabel: 'High-elbow recovery angle',
      minDeg: 95,
      maxDeg: 135,
      referenceNote: 'Above-water recovery observation only; underwater pull requires dedicated calibrated underwater optics.',
    },
  },
  football: {
    id: 'football',
    label: 'Football / Soccer (Kick & Deceleration)',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Record sagittal or 45° front-lateral view 5–6 m away at >= 60 fps capturing plant leg, kicking hip-knee-ankle arc and follow-through.',
    phases: ['approach', 'plant_foot_strike', 'backswing_cocking', 'leg_acceleration', 'ball_contact', 'follow_through'],
    observableKinematics: ['Kicking knee extension angle (deg)', 'Swing angular velocity ω (deg/s)', 'Ankle trajectory efficiency', 'Bilateral symmetry ASI (%)'],
    requiresAdditionalSensors: ['Ball impact force (N)', 'ACL shear/valgus torque (3D motion capture + force plates)', 'Ball spin/velocity without calibrated scale'],
    referenceRanges: {
      primaryJointLabel: 'Kicking knee angle near contact',
      minDeg: 135,
      maxDeg: 170,
      referenceNote: 'Progressive knee extension (135°–170° interior) into contact transfers momentum while protecting terminal hyperextension.',
    },
  },
  basketball: {
    id: 'basketball',
    label: 'Basketball (Jump Shot & Release)',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Record shooting-side sagittal view 4–5 m away at >= 60 fps showing shooting shoulder, elbow, wrist release and landing knees.',
    phases: ['dip_load', 'set_point', 'upward_extension', 'wrist_release', 'follow_through', 'landing'],
    observableKinematics: ['Shooting elbow extension at release (deg)', 'Release angular velocity ω (deg/s)', 'Wrist upward trajectory linearity'],
    requiresAdditionalSensors: ['Vertical jump ground force (force plate)', 'Ball entry arc & backspin RPM (optical court calibration)'],
    referenceRanges: {
      primaryJointLabel: 'Shooting elbow angle at release',
      minDeg: 145,
      maxDeg: 175,
      referenceNote: 'Consistent upward elbow extension (145°–175°) through release supports repeatable shot arc without lateral flare.',
    },
  },
  strength: {
    id: 'strength',
    label: 'Strength & Gym (Squat / Deadlift / Press)',
    maturityStatus: 'configurable_adapter',
    cameraSetupGuidance: 'Record 45° front-lateral or strict sagittal view 3 m away with hips, knees, ankles and spine clear of rack occlusion.',
    phases: ['setup', 'eccentric_descent', 'bottom_turnaround', 'concentric_ascent', 'lockout'],
    observableKinematics: ['Knee & hip flexion ROM (deg)', 'Repetition count & tempo', 'Trunk inclination consistency'],
    requiresAdditionalSensors: ['Spinal compressive load (N)', 'Barbell force / power without known mass & calibrated scale'],
    referenceRanges: {
      primaryJointLabel: 'Bottom-of-squat knee angle',
      minDeg: 75,
      maxDeg: 105,
      referenceNote: 'Individual anatomy and mobility determine safe squat depth; pain or loss of control overrides depth targets.',
    },
  },
}

// ── Deterministic Mathematical Foundations (ARTICLE III & LiDAR §13) ─────────

const SPEED_OF_LIGHT_M_PER_S = 299_792_458

/** Joint angle θ = arccos[(u · v) / (||u|| ||v||)] at vertex b in degrees [0, 180]. Rejects degenerate vectors. */
export function jointAngleDeg(a: Vec3, b: Vec3, c: Vec3): number | null {
  const ux = a.x - b.x, uy = a.y - b.y, uz = a.z - b.z
  const vx = c.x - b.x, vy = c.y - b.y, vz = c.z - b.z
  const normU = Math.hypot(ux, uy, uz)
  const normV = Math.hypot(vx, vy, vz)
  if (!Number.isFinite(normU) || !Number.isFinite(normV) || normU < 1e-9 || normV < 1e-9) return null
  const cosTheta = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (normU * normV)))
  return Number(((Math.acos(cosTheta) * 180) / Math.PI).toFixed(2))
}

/** Linear velocity magnitude v = ||Δp|| / Δt. */
export function linearVelocity(p0: Vec3, p1: Vec3, dtSec: number): number | null {
  if (!Number.isFinite(dtSec) || dtSec <= 1e-9) return null
  const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)
  return Number((dist / dtSec).toFixed(4))
}

/** Angular velocity ω = (θ₁ − θ₀) / Δt in deg/s. */
export function angularVelocityDegPerSec(theta0Deg: number, theta1Deg: number, dtSec: number): number | null {
  if (!Number.isFinite(dtSec) || dtSec <= 1e-9 || !Number.isFinite(theta0Deg) || !Number.isFinite(theta1Deg)) return null
  return Number(((theta1Deg - theta0Deg) / dtSec).toFixed(2))
}

/** Acceleration a = (v₁ − v₀) / Δt. */
export function linearAcceleration(v0: number, v1: number, dtSec: number): number | null {
  if (!Number.isFinite(dtSec) || dtSec <= 1e-9 || !Number.isFinite(v0) || !Number.isFinite(v1)) return null
  return Number(((v1 - v0) / dtSec).toFixed(4))
}

/** Running cadence = 60 × N / T (steps per minute). */
export function runningCadenceSpm(stepCount: number, durationSec: number): number | null {
  if (!Number.isFinite(stepCount) || !Number.isFinite(durationSec) || stepCount < 0 || durationSec <= 0) return null
  return Number(((60 * stepCount) / durationSec).toFixed(1))
}

/** Bilateral Asymmetry Index ASI = 100 × |L − R| / [(|L| + |R|) / 2]. */
export function bilateralAsymmetryPct(left: number, right: number): number | null {
  const denom = (Math.abs(left) + Math.abs(right)) / 2
  if (!Number.isFinite(denom) || denom < 1e-9) return null
  return Number(((100 * Math.abs(left - right)) / denom).toFixed(2))
}

/** Standardized reference z-score z = (x − μ_ref) / σ_ref. */
export function referenceZScore(x: number, meanRef: number, stdRef: number): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(meanRef) || !Number.isFinite(stdRef) || stdRef <= 1e-9) return null
  return Number(((x - meanRef) / stdRef).toFixed(3))
}

/** Mechanical rotational power P = τω (requires independently supported torque sensor/model). */
export function mechanicalPowerWatts(torqueNm: number, omegaRadPerSec: number): { watts: number; modality: 'modeled_requires_force_sensor' } | null {
  if (!Number.isFinite(torqueNm) || !Number.isFinite(omegaRadPerSec)) return null
  return { watts: Number((torqueNm * omegaRadPerSec).toFixed(2)), modality: 'modeled_requires_force_sensor' }
}

/** LiDAR Time-of-Flight distance d = c × Δt / 2 (roundTripNs in nanoseconds -> meters). */
export function lidarTimeOfFlightMeters(roundTripNs: number): number | null {
  if (!Number.isFinite(roundTripNs) || roundTripNs < 0) return null
  return Number(((SPEED_OF_LIGHT_M_PER_S * (roundTripNs * 1e-9)) / 2).toFixed(6))
}

/** Pinhole depth back-projection: X = (u − cx) Z / fx, Y = (v − cy) Z / fy, Z = depth. */
export function depthBackProject(u: number, v: number, zMeters: number, k: CameraIntrinsics): Vec3 | null {
  if (!Number.isFinite(zMeters) || zMeters <= 0 || k.fx <= 1e-9 || k.fy <= 1e-9) return null
  return {
    x: Number((((u - k.cx) * zMeters) / k.fx).toFixed(5)),
    y: Number((((v - k.cy) * zMeters) / k.fy).toFixed(5)),
    z: Number(zMeters.toFixed(5)),
  }
}

/** Point-pair registration RMSE = sqrt[(1/N) Σ ||pᵢ − qᵢ||²]. */
export function registrationRmse(pList: readonly Vec3[], qList: readonly Vec3[]): number | null {
  if (pList.length === 0 || pList.length !== qList.length) return null
  let sumSq = 0
  for (let i = 0; i < pList.length; i++) {
    const p = pList[i]!, q = qList[i]!
    sumSq += (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2
  }
  return Number(Math.sqrt(sumSq / pList.length).toFixed(6))
}

// ── Fail-Closed Video Quality Gate & Movement Sequence Analyzer ──────────────

export interface VideoQualityInput {
  readonly durationSec: number
  readonly widthPx: number
  readonly heightPx: number
  readonly fps: number
  readonly meanLandmarkVisibility01: number
}

export interface VideoQualityGateResult {
  readonly passed: boolean
  readonly abstain: boolean
  readonly issues: readonly string[]
}

export function validateVideoQualityGate(meta: VideoQualityInput): VideoQualityGateResult {
  const issues: string[] = []
  if (!Number.isFinite(meta.durationSec) || meta.durationSec < 1.0) issues.push('Video too short (< 1.0 s) for movement phase analysis.')
  if (!Number.isFinite(meta.widthPx) || !Number.isFinite(meta.heightPx) || Math.min(meta.widthPx, meta.heightPx) < 320) {
    issues.push('Resolution below 320 px minimum; landmark precision degraded.')
  }
  if (!Number.isFinite(meta.fps) || meta.fps < 15) issues.push('Frame rate below 15 fps; rapid limb velocity cannot be differentiated reliably.')
  if (!Number.isFinite(meta.meanLandmarkVisibility01) || meta.meanLandmarkVisibility01 < 0.6) {
    issues.push('Body landmark visibility below 0.60; re-record with full body unobstructed and clear lighting.')
  }
  return { passed: issues.length === 0, abstain: issues.length > 0, issues }
}

export interface PoseKeyframe {
  readonly timestampSec: number
  readonly shoulder: Vec3
  readonly elbow: Vec3
  readonly wrist: Vec3
  readonly hip: Vec3
  readonly knee: Vec3
  readonly ankle: Vec3
  readonly oppositeKneeAngleDeg?: number
}

export interface EvidenceCoachObservation {
  readonly observation: string
  readonly timestampSec: number
  readonly measurementLabel: string
  readonly measuredValue: string
  readonly confidenceNote: string
  readonly drill: string
  readonly retestMetric: string
}

export interface MovementAnalysisReport {
  readonly sportId: SportBiomechanicsId
  readonly quality: VideoQualityGateResult
  readonly primaryJointAnglesDeg: readonly number[]
  readonly minPrimaryAngleDeg: number | null
  readonly maxPrimaryAngleDeg: number | null
  readonly rangeOfMotionDeg: number | null
  readonly peakAngularVelocityDegPerSec: number | null
  readonly bilateralAsiPct: number | null
  readonly observations: readonly EvidenceCoachObservation[]
  readonly provenance: SpatialAcquisitionMetadata
}

export function analyzeMovementSequence(
  sportId: SportBiomechanicsId,
  keyframes: readonly PoseKeyframe[],
  videoMeta: VideoQualityInput,
): MovementAnalysisReport {
  const quality = validateVideoQualityGate(videoMeta)
  const spec = SPORT_BIOMECHANICS_REGISTRY[sportId]
  const provenance: SpatialAcquisitionMetadata = {
    mode: 'monocular_estimated_depth',
    deviceLabel: 'Browser RGB Video (2D Image-Space Kinematics)',
    capturedAtIso: new Date().toISOString(),
    coordinateFrame: 'image_normalized_2d',
    unit: 'pixels_uncalibrated',
    confidence01: Number(Math.max(0, Math.min(1, videoMeta.meanLandmarkVisibility01)).toFixed(2)),
    processingVersion: 'panacea-biomech-v1.0',
    isActualLidar: false,
  }

  if (quality.abstain || keyframes.length < 2) {
    return {
      sportId,
      quality: {
        passed: false,
        abstain: true,
        issues: keyframes.length < 2 ? [...quality.issues, 'Mark at least 2 timestamped movement keyframes to compute kinematics.'] : quality.issues,
      },
      primaryJointAnglesDeg: [],
      minPrimaryAngleDeg: null,
      maxPrimaryAngleDeg: null,
      rangeOfMotionDeg: null,
      peakAngularVelocityDegPerSec: null,
      bilateralAsiPct: null,
      observations: [],
      provenance,
    }
  }

  const isUpperLimb = sportId === 'tennis' || sportId === 'padel' || sportId === 'golf' || sportId === 'swimming' || sportId === 'basketball'
  const sorted = [...keyframes].sort((a, b) => a.timestampSec - b.timestampSec)
  const angles: number[] = []
  const validFrames: PoseKeyframe[] = []

  for (const kf of sorted) {
    const theta = isUpperLimb
      ? jointAngleDeg(kf.shoulder, kf.elbow, kf.wrist)
      : jointAngleDeg(kf.hip, kf.knee, kf.ankle)
    if (theta !== null) {
      angles.push(theta)
      validFrames.push(kf)
    }
  }

  if (angles.length < 2) {
    return {
      sportId,
      quality: { passed: false, abstain: true, issues: ['Degenerate landmark geometry; joint vectors collapsed.'] },
      primaryJointAnglesDeg: [],
      minPrimaryAngleDeg: null,
      maxPrimaryAngleDeg: null,
      rangeOfMotionDeg: null,
      peakAngularVelocityDegPerSec: null,
      bilateralAsiPct: null,
      observations: [],
      provenance,
    }
  }

  let peakOmega = 0
  let peakOmegaTs = validFrames[1]!.timestampSec
  for (let i = 1; i < angles.length; i++) {
    const dt = validFrames[i]!.timestampSec - validFrames[i - 1]!.timestampSec
    const omega = angularVelocityDegPerSec(angles[i - 1]!, angles[i]!, dt)
    if (omega !== null && Math.abs(omega) > Math.abs(peakOmega)) {
      peakOmega = omega
      peakOmegaTs = validFrames[i]!.timestampSec
    }
  }

  const minAngle = Math.min(...angles)
  const maxAngle = Math.max(...angles)
  const rom = Number((maxAngle - minAngle).toFixed(2))
  const oppAngles = validFrames.map((f) => f.oppositeKneeAngleDeg).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const bilateralAsiPct = oppAngles.length > 0
    ? bilateralAsymmetryPct(angles[0]!, oppAngles[0]!)
    : null

  const targetAngle = isUpperLimb ? maxAngle : minAngle
  const ref = spec.referenceRanges
  const observations: EvidenceCoachObservation[] = []

  if (targetAngle < ref.minDeg) {
    observations.push({
      observation: `${ref.primaryJointLabel} measured ${targetAngle}° (below typical reference band ${ref.minDeg}°–${ref.maxDeg}°).`,
      timestampSec: validFrames[isUpperLimb ? angles.indexOf(maxAngle) : angles.indexOf(minAngle)]!.timestampSec,
      measurementLabel: ref.primaryJointLabel,
      measuredValue: `${targetAngle}° (ROM ${rom}°)`,
      confidenceNote: `2D monocular angle ±5° uncertainty (visibility ${provenance.confidence01}); individual mobility applies.`,
      drill: isUpperLimb
        ? 'Shadow swing at 60% speed pausing at contact point to check comfortable elbow extension without tension.'
        : 'Tempo control drill with wall/mirror feedback focusing on controlled knee/hip alignment through mid-phase.',
      retestMetric: `Re-record from identical camera angle and compare ${ref.primaryJointLabel} and ROM.`,
    })
  } else if (targetAngle > ref.maxDeg) {
    observations.push({
      observation: `${ref.primaryJointLabel} measured ${targetAngle}° (above typical reference band ${ref.minDeg}°–${ref.maxDeg}°).`,
      timestampSec: validFrames[isUpperLimb ? angles.indexOf(maxAngle) : angles.indexOf(minAngle)]!.timestampSec,
      measurementLabel: ref.primaryJointLabel,
      measuredValue: `${targetAngle}° (ROM ${rom}°)`,
      confidenceNote: `2D monocular angle ±5° uncertainty (visibility ${provenance.confidence01}).`,
      drill: isUpperLimb
        ? 'Avoid forced terminal joint lockout; cue smooth deceleration into follow-through.'
        : 'Shorten stride/stance reach slightly and evaluate cadence stability across 3 repetitions.',
      retestMetric: `Re-record 3 consecutive reps and check ${ref.primaryJointLabel} consistency.`,
    })
  } else {
    observations.push({
      observation: `${ref.primaryJointLabel} (${targetAngle}°) is within the typical observational band (${ref.minDeg}°–${ref.maxDeg}°).`,
      timestampSec: peakOmegaTs,
      measurementLabel: `${ref.primaryJointLabel} & Peak ω`,
      measuredValue: `${targetAngle}° · ω ${Math.abs(peakOmega).toFixed(1)}°/s`,
      confidenceNote: `Measured directly from pinned video landmarks (visibility ${provenance.confidence01}); no force/torque inferred.`,
      drill: 'Maintain rhythm consistency across 5 repetitions and re-test under mild fatigue to detect late-session drift.',
      retestMetric: `Compare peak angular velocity ω (${Math.abs(peakOmega).toFixed(1)}°/s) across sessions.`,
    })
  }

  return {
    sportId,
    quality,
    primaryJointAnglesDeg: angles,
    minPrimaryAngleDeg: minAngle,
    maxPrimaryAngleDeg: maxAngle,
    rangeOfMotionDeg: rom,
    peakAngularVelocityDegPerSec: Number(peakOmega.toFixed(2)),
    bilateralAsiPct,
    observations,
    provenance,
  }
}

// ── AI Synthesis Canonical Neural Acquisition & Safe Intent Gate (§V & §X) ───

export type NeuralCommandClass = 'neutral' | 'left' | 'right' | 'select' | 'cancel'

export interface NeuralSignalQualityAssessment {
  readonly contactQuality01: number
  readonly artifactDetected: boolean
  readonly missingChannelCount: number
}

export interface MentalCommandCandidate {
  readonly command: NeuralCommandClass
  readonly confidence01: number
  readonly signalQuality: NeuralSignalQualityAssessment
  readonly armed: boolean
  readonly userConfirmed: boolean
  readonly sourceMode: 'hardware_eeg' | 'recorded_replay' | 'simulation'
}

export interface AuthorizedIntentDecision {
  readonly authorized: boolean
  readonly command: NeuralCommandClass
  readonly reason: string
  readonly physicalActuationPermitted: false
}

/**
 * Fail-closed neural intent safety gate (AI Synthesis §V.A & §X):
 * - Neutral state, unarmed session, low contact quality, artifacts, low confidence (<0.80),
 *   or unconfirmed irreversible selection are ALWAYS rejected.
 * - Physical medical/robotic actuation is unconditionally false in web OS software.
 */
export function evaluateAuthorizedNeuralIntent(candidate: MentalCommandCandidate): AuthorizedIntentDecision {
  if (!candidate.armed) {
    return { authorized: false, command: 'neutral', reason: 'bci_session_disarmed', physicalActuationPermitted: false }
  }
  if (candidate.command === 'neutral') {
    return { authorized: false, command: 'neutral', reason: 'neutral_state_rejected', physicalActuationPermitted: false }
  }
  if (candidate.signalQuality.artifactDetected || candidate.signalQuality.contactQuality01 < 0.7 || candidate.signalQuality.missingChannelCount > 2) {
    return { authorized: false, command: 'neutral', reason: 'insufficient_signal_quality', physicalActuationPermitted: false }
  }
  if (!Number.isFinite(candidate.confidence01) || candidate.confidence01 < 0.8) {
    return { authorized: false, command: 'neutral', reason: 'below_confidence_threshold', physicalActuationPermitted: false }
  }
  if (candidate.command === 'select' && !candidate.userConfirmed) {
    return { authorized: false, command: 'neutral', reason: 'explicit_confirmation_required', physicalActuationPermitted: false }
  }
  return {
    authorized: true,
    command: candidate.command,
    reason: 'authorized_virtual_intent',
    physicalActuationPermitted: false,
  }
}


// ── Shared Multimodal Distal Trajectory & Longitudinal Session Comparison ───

export interface DistalTrajectoryPoint {
  readonly x: number
  readonly y: number
  readonly timestampSec: number
}

export interface DistalTrajectorySummary {
  readonly limb: 'upper' | 'lower'
  readonly landmark: 'wrist' | 'ankle'
  readonly points: readonly DistalTrajectoryPoint[]
  readonly pathLengthNorm: number | null
  readonly displacementNorm: number | null
  readonly straightness01: number | null
  readonly peakSpeedNormPerSec: number | null
  readonly unit: 'normalized_image_units'
}

/**
 * Computes exact 2D image-normalized trajectory path length, straight-line displacement,
 * straightness efficiency ratio (displacement / pathLength in [0, 1]), and peak distal speed
 * from ordered pose keyframes. Never fabricates physical meters without camera calibration.
 */
export function analyzeDistalTrajectory(
  keyframes: readonly PoseKeyframe[],
  limb: 'upper' | 'lower',
): DistalTrajectorySummary {
  const landmark = limb === 'upper' ? 'wrist' : 'ankle'
  const sorted = [...keyframes]
    .filter((kf) => Number.isFinite(kf.timestampSec))
    .sort((a, b) => a.timestampSec - b.timestampSec)

  const points: DistalTrajectoryPoint[] = []
  for (const kf of sorted) {
    const pt = limb === 'upper' ? kf.wrist : kf.ankle
    if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      points.push({
        x: Number(pt.x.toFixed(4)),
        y: Number(pt.y.toFixed(4)),
        timestampSec: Number(kf.timestampSec.toFixed(3)),
      })
    }
  }

  if (points.length < 2) {
    return {
      limb,
      landmark,
      points,
      pathLengthNorm: null,
      displacementNorm: null,
      straightness01: null,
      peakSpeedNormPerSec: null,
      unit: 'normalized_image_units',
    }
  }

  let pathLen = 0
  let peakSpeed: number | null = null
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!
    const curr = points[i]!
    const seg = Math.hypot(curr.x - prev.x, curr.y - prev.y)
    pathLen += seg
    const dt = curr.timestampSec - prev.timestampSec
    if (dt > 1e-4) {
      const spd = seg / dt
      if (peakSpeed === null || spd > peakSpeed) peakSpeed = spd
    }
  }

  const first = points[0]!
  const last = points[points.length - 1]!
  const disp = Math.hypot(last.x - first.x, last.y - first.y)
  const straightness = pathLen > 1e-6 ? Math.min(1, disp / pathLen) : null

  return {
    limb,
    landmark,
    points,
    pathLengthNorm: Number(pathLen.toFixed(4)),
    displacementNorm: Number(disp.toFixed(4)),
    straightness01: straightness !== null ? Number(straightness.toFixed(3)) : null,
    peakSpeedNormPerSec: peakSpeed !== null ? Number(peakSpeed.toFixed(3)) : null,
    unit: 'normalized_image_units',
  }
}

export interface BiomechanicsSessionSnapshot {
  readonly id: string
  readonly sportId: SportBiomechanicsId
  readonly recordedAtIso: string
  readonly rangeOfMotionDeg: number
  readonly peakAngularVelocityDegPerSec: number
  readonly meanPrimaryAngleDeg: number
  readonly straightness01: number | null
  readonly sampleCount: number
}

export type BiomechanicsLongitudinalComparison =
  | {
      readonly ok: true
      readonly sportId: SportBiomechanicsId
      readonly deltaRomDeg: number
      readonly deltaPeakOmegaDegPerSec: number
      readonly deltaMeanAngleDeg: number
      readonly deltaStraightness01: number | null
      readonly scope: 'nonclinical_coaching_comparison'
      readonly clinicallyReviewed: false
    }
  | {
      readonly ok: false
      readonly reason: string
      readonly clinicallyReviewed: false
    }

/**
 * Compares two saved sports biomechanics snapshots longitudinally.
 * Refuses fail-closed on cross-sport mismatch or non-finite values.
 */
export function compareBiomechanicsSessions(
  prior: BiomechanicsSessionSnapshot,
  current: BiomechanicsSessionSnapshot,
): BiomechanicsLongitudinalComparison {
  if (prior.sportId !== current.sportId) {
    return {
      ok: false,
      reason: 'Cross-sport longitudinal comparison is blocked; compare sessions within the same sport adapter.',
      clinicallyReviewed: false,
    }
  }
  const nums = [
    prior.rangeOfMotionDeg,
    current.rangeOfMotionDeg,
    prior.peakAngularVelocityDegPerSec,
    current.peakAngularVelocityDegPerSec,
    prior.meanPrimaryAngleDeg,
    current.meanPrimaryAngleDeg,
  ]
  if (!nums.every((n) => Number.isFinite(n))) {
    return {
      ok: false,
      reason: 'Biomechanics snapshots must contain finite measured angles and angular velocities.',
      clinicallyReviewed: false,
    }
  }
  const deltaStraightness01 =
    prior.straightness01 !== null && current.straightness01 !== null && Number.isFinite(prior.straightness01) && Number.isFinite(current.straightness01)
      ? Number((current.straightness01 - prior.straightness01).toFixed(3))
      : null

  return {
    ok: true,
    sportId: current.sportId,
    deltaRomDeg: Number((current.rangeOfMotionDeg - prior.rangeOfMotionDeg).toFixed(2)),
    deltaPeakOmegaDegPerSec: Number((Math.abs(current.peakAngularVelocityDegPerSec) - Math.abs(prior.peakAngularVelocityDegPerSec)).toFixed(2)),
    deltaMeanAngleDeg: Number((current.meanPrimaryAngleDeg - prior.meanPrimaryAngleDeg).toFixed(2)),
    deltaStraightness01,
    scope: 'nonclinical_coaching_comparison',
    clinicallyReviewed: false,
  }
}

// Spatial Reality Input Adapter & Pose Synchronization Protocol (Sections XI-XIII).
// Supports browser-first mouse/touch/keyboard, WebHID/Gamepad 6-axis controllers (SpaceMouse),
// and authenticated ARKit iPad / Illumetry IO companion pose packets with strict security,
// monotonic sequence numbers, bounded latency, drift detection, and tracking-loss freeze.
// Never fabricates connected hardware status or exposes PHI on unauthenticated local sockets.
import { jepitPose, type PoseIris } from './bidangIris'

export type HardwareVerificationStatus = 'BROWSER_API_AVAILABLE' | 'BROWSER_API_UNAVAILABLE' | 'HARDWARE_VERIFICATION_BLOCKED'

export interface SpatialHardwareCapabilityReport {
  readonly desktopMouseKeyboard: 'BROWSER_API_AVAILABLE'
  readonly touchGestures: HardwareVerificationStatus
  readonly webXr: HardwareVerificationStatus
  readonly webHidSpaceMouse: HardwareVerificationStatus
  readonly gamepadApi: HardwareVerificationStatus
  readonly illumetryIoCompanion: 'HARDWARE_VERIFICATION_BLOCKED'
  readonly arkitIpadSliceController: 'HARDWARE_VERIFICATION_BLOCKED'
  readonly note: string
}

export function deteksiPerangkatSpasial(env?: {
  hasNavigator?: boolean
  hasXr?: boolean
  hasHid?: boolean
  hasGamepads?: boolean
  maxTouchPoints?: number
}): SpatialHardwareCapabilityReport {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { xr?: unknown; hid?: unknown }) : undefined
  const hasXr = env?.hasXr ?? Boolean(nav?.xr)
  const hasHid = env?.hasHid ?? Boolean(nav?.hid)
  const hasGamepads = env?.hasGamepads ?? typeof nav?.getGamepads === 'function'
  const touchPts = env?.maxTouchPoints ?? (nav?.maxTouchPoints ?? 0)
  return {
    desktopMouseKeyboard: 'BROWSER_API_AVAILABLE',
    touchGestures: touchPts > 0 ? 'BROWSER_API_AVAILABLE' : 'BROWSER_API_UNAVAILABLE',
    webXr: hasXr ? 'BROWSER_API_AVAILABLE' : 'BROWSER_API_UNAVAILABLE',
    webHidSpaceMouse: hasHid ? 'BROWSER_API_AVAILABLE' : 'BROWSER_API_UNAVAILABLE',
    gamepadApi: hasGamepads ? 'BROWSER_API_AVAILABLE' : 'BROWSER_API_UNAVAILABLE',
    illumetryIoCompanion: 'HARDWARE_VERIFICATION_BLOCKED',
    arkitIpadSliceController: 'HARDWARE_VERIFICATION_BLOCKED',
    note: 'Illumetry IO stereo/head-track and ARKit iPad 6-DoF companion require authenticated native SDK pairing and physical hardware verification.',
  }
}

export interface SpatialPosePacket {
  readonly sessionTokenHash: string
  readonly deviceKind: 'arkit_ipad' | 'illumetry_stylus' | 'spacemouse_6dof'
  readonly seq: number
  readonly poseTimestampMs: number
  readonly trackingState: 'tracked' | 'limited' | 'lost'
  readonly trackingConfidence: number
  readonly sudutDerajat: readonly [number, number, number]
  readonly geserMm: readonly [number, number, number]
  readonly recentered?: boolean
}

export interface SpatialPoseSyncState {
  readonly expectedSessionTokenHash: string
  readonly lastSeq: number
  readonly lastPose: PoseIris
  readonly frozen: boolean
  readonly maxLatencyMs: number
  readonly maxStepJumpMm: number
}

export type SpatialPoseSyncResult =
  | { readonly accepted: true; readonly nextState: SpatialPoseSyncState; readonly latencyMs: number }
  | { readonly accepted: false; readonly frozen: boolean; readonly reason: string; readonly nextState: SpatialPoseSyncState }

/**
 * Validates and ingests an external 6-DoF spatial controller pose packet.
 * Fails closed on invalid session token, stale timestamps, out-of-order seq,
 * low tracking confidence, sudden drift jumps, or tracking loss (freezes plane).
 */
export function terimaPosePerangkatSpasial(
  state: SpatialPoseSyncState,
  packet: SpatialPosePacket,
  nowMs: number,
  setengahDiagonalMm: number,
): SpatialPoseSyncResult {
  if (!packet.sessionTokenHash || packet.sessionTokenHash !== state.expectedSessionTokenHash) {
    return { accepted: false, frozen: true, reason: 'unauthorized_spatial_session', nextState: { ...state, frozen: true } }
  }
  if (!Number.isSafeInteger(packet.seq) || packet.seq <= state.lastSeq) {
    return { accepted: false, frozen: state.frozen, reason: 'stale_or_out_of_order_sequence', nextState: state }
  }
  const latencyMs = nowMs - packet.poseTimestampMs
  if (!Number.isFinite(latencyMs) || latencyMs < -50 || latencyMs > state.maxLatencyMs) {
    return { accepted: false, frozen: true, reason: 'pose_latency_exceeded_or_stale', nextState: { ...state, frozen: true } }
  }
  if (packet.trackingState !== 'tracked' || !Number.isFinite(packet.trackingConfidence) || packet.trackingConfidence < 0.7) {
    return { accepted: false, frozen: true, reason: 'tracking_lost_plane_frozen', nextState: { ...state, lastSeq: packet.seq, frozen: true } }
  }
  const nums = [...packet.sudutDerajat, ...packet.geserMm]
  if (nums.some((n) => !Number.isFinite(n))) {
    return { accepted: false, frozen: true, reason: 'nonfinite_pose_values', nextState: { ...state, frozen: true } }
  }
  if (!packet.recentered && state.lastSeq > 0) {
    const jump = Math.hypot(
      packet.geserMm[0] - state.lastPose.geserMm[0],
      packet.geserMm[1] - state.lastPose.geserMm[1],
      packet.geserMm[2] - state.lastPose.geserMm[2],
    )
    if (jump > state.maxStepJumpMm) {
      return { accepted: false, frozen: true, reason: 'tracking_drift_jump_detected', nextState: { ...state, lastSeq: packet.seq, frozen: true } }
    }
  }
  const nextPose = jepitPose(
    {
      dasar: state.lastPose.dasar,
      sudut: [packet.sudutDerajat[0], packet.sudutDerajat[1], packet.sudutDerajat[2]],
      geserMm: [packet.geserMm[0], packet.geserMm[1], packet.geserMm[2]],
    },
    setengahDiagonalMm,
  )
  return {
    accepted: true,
    latencyMs: Math.max(0, latencyMs),
    nextState: { ...state, lastSeq: packet.seq, lastPose: nextPose, frozen: false },
  }
}

export interface SpaceMouseConfig {
  readonly deadZone: number
  readonly translationSensitivityMm: number
  readonly rotationSensitivityDeg: number
  readonly lockTranslation: boolean
  readonly lockRotation: boolean
}

export const SPACEMOUSE_DEFAULT_CONFIG: SpaceMouseConfig = {
  deadZone: 0.08,
  translationSensitivityMm: 4.0,
  rotationSensitivityDeg: 3.0,
  lockTranslation: false,
  lockRotation: false,
}

function applyDeadZone(v: number, dz: number): number {
  if (!Number.isFinite(v) || Math.abs(v) <= dz) return 0
  return Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz))
}

/** Maps normalized [-1, 1] 6-axis SpaceMouse / gamepad vector [tx, ty, tz, rx, ry, rz] to PoseIris. */
export function petakanSumbuSpaceMouse(
  pose: PoseIris,
  axes6: readonly [number, number, number, number, number, number],
  cfg: SpaceMouseConfig,
  setengahDiagonalMm: number,
): PoseIris {
  const tx = cfg.lockTranslation ? 0 : applyDeadZone(axes6[0], cfg.deadZone) * cfg.translationSensitivityMm
  const ty = cfg.lockTranslation ? 0 : applyDeadZone(axes6[1], cfg.deadZone) * cfg.translationSensitivityMm
  const tz = cfg.lockTranslation ? 0 : applyDeadZone(axes6[2], cfg.deadZone) * cfg.translationSensitivityMm
  const rx = cfg.lockRotation ? 0 : applyDeadZone(axes6[3], cfg.deadZone) * cfg.rotationSensitivityDeg
  const ry = cfg.lockRotation ? 0 : applyDeadZone(axes6[4], cfg.deadZone) * cfg.rotationSensitivityDeg
  const rz = cfg.lockRotation ? 0 : applyDeadZone(axes6[5], cfg.deadZone) * cfg.rotationSensitivityDeg
  return jepitPose(
    {
      dasar: pose.dasar,
      sudut: [pose.sudut[0] + rx, pose.sudut[1] + ry, pose.sudut[2] + rz],
      geserMm: [pose.geserMm[0] + tx, pose.geserMm[1] + ty, pose.geserMm[2] + tz],
    },
    setengahDiagonalMm,
  )
}

// How high a person lifts each arm, read from the camera pose of one frame, and how that compares with another day.
import { POSE_LANDMARK as L, computeFrameJointAngles, type PoseFrame } from './poseVideoKinematics.ts'

export interface Arms { left: number; right: number }
export interface ArmDay extends Arms { day: string }
/** `reach`: how far each hand is above its own shoulder, in trunk lengths. It says what anyone can see in the picture. */
export interface Raise { arms: Arms; reach: Arms }
export interface Reading extends Raise { ms: number }
export type Look = 'nobody' | 'step-back' | 'face-camera' | 'ready'

/** Smaller changes than this are within what a camera can get wrong, so they are called the same. */
export const REAL_CHANGE = 15
/** An arm must stay up this long before its height counts. */
const HOLD_MS = 500
const MIN_READINGS = 3
/** Below this shoulder width (as a share of trunk length) the person stands sideways and the angle is not trustworthy. */
const MIN_WIDTH = 0.45

export function readArms(frame: PoseFrame, width: number, height: number): { look: Look; raise: Raise | null } {
  const points = frame.image
  if (!points) return { look: 'nobody', raise: null }
  const angles = computeFrameJointAngles(frame, width, height)
  const left = angles.find((a) => a.id === 'leftShoulder')?.image2dDeg ?? null
  const right = angles.find((a) => a.id === 'rightShoulder')?.image2dDeg ?? null
  const inside = [L.leftHip, L.rightHip, L.leftShoulder, L.rightShoulder, L.leftElbow, L.rightElbow, L.leftWrist, L.rightWrist]
    .every((i) => points[i].x >= 0 && points[i].x <= 1 && points[i].y >= 0 && points[i].y <= 1)
  if (left === null || right === null || !inside) return { look: 'step-back', raise: null }
  const trunk = Math.hypot((points[L.leftShoulder].x - points[L.leftHip].x) * width, (points[L.leftShoulder].y - points[L.leftHip].y) * height)
  // Facing the camera, the left shoulder is on the right of the picture; otherwise the sides were read the wrong way round.
  const shoulders = (points[L.leftShoulder].x - points[L.rightShoulder].x) * width
  if (shoulders < trunk * MIN_WIDTH) return { look: 'face-camera', raise: null }
  const above = (shoulder: number, wrist: number) => ((points[shoulder].y - points[wrist].y) * height) / trunk
  return { look: 'ready', raise: { arms: { left, right }, reach: { left: above(L.leftShoulder, L.leftWrist), right: above(L.rightShoulder, L.rightWrist) } } }
}

/** The highest each arm held for half a second; one wrong frame cannot raise it. null until something was held. */
export function highestHeld(readings: readonly Reading[]): Raise | null {
  const best = (what: 'arms' | 'reach', side: 'left' | 'right') => {
    let top: number | null = null
    readings.forEach((first, i) => {
      const held: number[] = []
      for (let j = i; j < readings.length; j++) {
        held.push(readings[j][what][side])
        if (readings[j].ms - first.ms < HOLD_MS) continue
        if (held.length >= MIN_READINGS) top = Math.max(top ?? -Infinity, Math.min(...held))
        break
      }
    })
    return top
  }
  const left = best('arms', 'left'), right = best('arms', 'right')
  const reachLeft = best('reach', 'left'), reachRight = best('reach', 'right')
  if (left === null || right === null || reachLeft === null || reachRight === null) return null
  return { arms: { left: Math.round(left), right: Math.round(right) }, reach: { left: reachLeft, right: reachRight } }
}

export type Height = 'overhead' | 'above-shoulder' | 'shoulder' | 'below-shoulder'
/** The top of the head is about 0.7 trunk lengths above the shoulders. */
export const heightOf = (reach: number): Height =>
  reach >= 0.7 ? 'overhead' : reach > 0.25 ? 'above-shoulder' : reach >= -0.25 ? 'shoulder' : 'below-shoulder'

export type Change = 'higher' | 'lower' | 'same'
export const changeOf = (before: number, now: number): Change =>
  Math.abs(now - before) < REAL_CHANGE ? 'same' : now > before ? 'higher' : 'lower'

export const lowerSide = ({ left, right }: Arms): 'left' | 'right' | null =>
  Math.abs(left - right) < REAL_CHANGE ? null : left < right ? 'left' : 'right'

/** null when the text is not a list of arm days, so an unreadable record is never overwritten. */
export function parseArmDays(raw: string | null): ArmDay[] | null {
  if (raw === null) return []
  const angle = (x: unknown) => typeof x === 'number' && x >= 0 && x <= 180
  try {
    const all: unknown = JSON.parse(raw)
    if (!Array.isArray(all)) return null
    return all.every((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.day) && angle(e.left) && angle(e.right)) ? all as ArmDay[] : null
  } catch { return null }
}

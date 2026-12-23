// Local, dimensionless gesture interpretation; never a clinical command.
export type HandPoint = { x: number; y: number; z: number }
export type HandSample = { x: number; y: number; pinch: number }
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export function readHand(points: readonly HandPoint[], aspect = 1): HandSample | null {
  if (!Number.isFinite(aspect) || aspect <= 0 || points.length !== 21 || points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z))) return null
  const distance = (a: HandPoint, b: HandPoint) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  const palm = distance(points[0], points[9])
  if (palm < 0.025) return null
  return { x: clamp(1-points[8].x, 0, 1), y: clamp(points[8].y, 0, 1), pinch: distance(points[4], points[8])/palm }
}
export function pinchActive(previous: boolean, ratio: number): boolean {
  return Number.isFinite(ratio) && ratio >= 0 && ratio < (previous ? 0.46 : 0.30)
}
export function spreadDistance(a: HandSample, b: HandSample): number {
  return Math.max(0.04, Math.hypot(a.x-b.x,a.y-b.y))
}
export function boundedOrbit(delta: number): number {
  return Number.isFinite(delta) && Math.abs(delta) >= 0.003 ? clamp(delta, -0.06, 0.06) : 0
}

// One-pole smoothing of the mirrored screen coordinates. Pinch hysteresis uses
// the current ratio so filtering the pointer does not delay release.
export function smoothPointer(previous: HandSample | null, next: HandSample, elapsedMs: number): HandSample {
  if (!previous || !Number.isFinite(elapsedMs) || elapsedMs <= 0 || elapsedMs > 350) return next
  const alpha = -Math.expm1(-elapsedMs / 45)
  return {
    x: previous.x + alpha * (next.x - previous.x),
    y: previous.y + alpha * (next.y - previous.y),
    pinch: next.pinch,
  }
}

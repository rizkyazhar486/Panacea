// Local, dimensionless gesture interpretation; never a clinical command.
export type HandPoint = { x: number; y: number; z: number }
export type HandSample = { x: number; y: number; pinch: number }
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export function readHand(points: readonly HandPoint[]): HandSample | null {
  if (points.length !== 21 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z))) return null
  const distance = (a: HandPoint, b: HandPoint) => Math.hypot(a.x-b.x, a.y-b.y)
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

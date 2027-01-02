// The wide stage lays its place list over the left of the canvas and its facts card over the right. A specimen framed
// on the whole canvas then sits half under the card, so it is framed on the strip between the two instead.

export interface StageClearance {
  /** Pixels covered from the left edge of the canvas. */
  left: number
  /** Pixels covered from the right edge of the canvas. */
  right: number
}

/** Below this a specimen is too small to read, so it may reach a little under the panels instead. */
const SMALLEST = 0.6
/** The framing sphere is wider than the specimen inside it; this much of it may lie under the panels. */
const SPHERE_SLACK = 1.35

/**
 * How to frame a specimen that fills the canvas height: how far its centre moves (pixels, positive to the right) and
 * how much it shrinks, so that it lies in the uncovered strip.
 */
export function frameInStrip(width: number, height: number, clearance: StageClearance): { shiftX: number; zoom: number } {
  const free = width - clearance.left - clearance.right
  if (!(width > 0 && height > 0) || free <= 0) return { shiftX: 0, zoom: 1 }
  return {
    shiftX: (clearance.left - clearance.right) / 2,
    zoom: Math.min(1, Math.max(SMALLEST, (free * SPHERE_SLACK) / height)),
  }
}

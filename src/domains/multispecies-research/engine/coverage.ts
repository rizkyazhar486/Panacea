// Cover maths. Pure: numbers in, numbers out.
//
// Cover (%) = coral area / valid surveyed area × 100. The survey never measures area directly: divers note what lies
// under evenly spaced points on a line, and the share of points that hit coral estimates the share of area.
//
// Reef-wide estimate (Cochran, Sampling Techniques, 3rd ed., 1977, simple random sampling without replacement):
//   mean = Σy/n · s² = Σ(y − mean)²/(n − 1) · SE = √((s²/n)(1 − n/N))
// Assumes that sites were drawn at random from one reef area of N grid cells. The 95% range is mean ± 1.96·SE, a
// normal approximation that is reasonable from about 30 sites; it covers sampling chance only, not observer error.

/** NOAA's grid cell count for the coral cap area (`ngrtot` for the FGBNMS stratum in its own package). */
export const FGB_GRID_CELLS = 360
export const MIN_SITES_FOR_RANGE = 30

export function coverPercent(coralArea: number, validArea: number): number {
  if (!Number.isFinite(coralArea) || !Number.isFinite(validArea)) throw new RangeError('areas must be numbers')
  if (validArea <= 0) throw new RangeError('no valid surveyed area')
  if (coralArea < 0 || coralArea > validArea) throw new RangeError('coral area must lie within the surveyed area')
  return (coralArea / validArea) * 100
}

export interface CoverEstimate {
  readonly n: number
  readonly mean: number
  readonly se: number
  /** null when there are too few sites for the normal approximation. */
  readonly range95: readonly [number, number] | null
}

export function estimateCover(sitePercents: readonly number[], gridCells: number): CoverEstimate {
  const n = sitePercents.length
  if (n < 2) throw new RangeError('at least two sites are needed for a standard error')
  if (!Number.isInteger(gridCells) || gridCells < n) throw new RangeError('more sites than grid cells')
  if (sitePercents.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) throw new RangeError('site cover must be 0 to 100%')
  const mean = sitePercents.reduce((a, b) => a + b, 0) / n
  const s2 = sitePercents.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)
  const se = Math.sqrt((s2 / n) * (1 - n / gridCells))
  return { n, mean, se, range95: n < MIN_SITES_FOR_RANGE ? null : [Math.max(0, mean - 1.96 * se), Math.min(100, mean + 1.96 * se)] }
}

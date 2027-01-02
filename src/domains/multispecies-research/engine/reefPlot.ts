import type { GroupCover } from './surveyTimeline.ts'

// A drawn 10 m × 10 m model plot. Only the share of each cover type is real: the number of cells per type matches the
// survey's mean cover. Where each colony sits, its size and its shape are simulated, and the same for every viewer.

export const PLOT_KINDS = ['coral', 'macroalgae', 'turf', 'cca', 'other'] as const
export type PlotKind = (typeof PLOT_KINDS)[number]
export const PLOT_METRES = 10

const KIND_OF: Readonly<Record<string, PlotKind>> = { 'HARD CORALS': 'coral', MACROALGAE: 'macroalgae', 'TURF ALGAE': 'turf', CCA: 'cca' }

export interface ReefPlot {
  readonly cells: number
  /** Index into PLOT_KINDS per cell, row by row. */
  readonly kind: Uint8Array
  /** Metres above the base rock per cell. */
  readonly height: Float32Array
  /** 0 to 1 per cell, one value per colony, for a slight colour difference between colonies. */
  readonly tint: Float32Array
}

export function plotShares(groups: readonly GroupCover[]): number[] {
  const out = PLOT_KINDS.map(() => 0)
  for (const g of groups) out[PLOT_KINDS.indexOf(KIND_OF[g.group] ?? 'other')] += g.mean
  return out
}

/** Whole cells per share that add up to exactly `total` (largest remainder method). */
export function allocateCells(shares: readonly number[], total: number): number[] {
  const sum = shares.reduce((a, b) => a + b, 0)
  if (!(sum > 0) || shares.some((s) => !Number.isFinite(s) || s < 0)) throw new RangeError('shares must be zero or more and not all zero')
  const exact = shares.map((s) => (s / sum) * total)
  const out = exact.map(Math.floor)
  const order = exact.map((e, i) => [e - out[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let left = total - out.reduce((a, b) => a + b, 0), k = 0; left > 0; left--, k++) out[order[k][1]]++
  return out
}

/** Repeatable 0 to 1 value from integers, so the drawing never changes between visits or devices. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t)
  const fx = s(x - xi), fy = s(y - yi)
  const top = hash(xi, yi, seed) * (1 - fx) + hash(xi + 1, yi, seed) * fx
  const low = hash(xi, yi + 1, seed) * (1 - fx) + hash(xi + 1, yi + 1, seed) * fx
  return top * (1 - fy) + low * fy
}

export function buildReefPlot(shares: readonly number[], cells: number, seed = 7): ReefPlot {
  if (!Number.isInteger(cells) || cells < 8 || cells > 400) throw new RangeError('cells must be 8 to 400')
  if (shares.length !== PLOT_KINDS.length) throw new RangeError('one share per cover type is needed')
  const total = cells * cells
  const counts = allocateCells(shares, total)
  const kind = new Uint8Array(total), height = new Float32Array(total), tint = new Float32Array(total)
  const dome = new Float32Array(total).fill(-9)

  // One mound per 1.25 m square, jittered; each cell belongs to the mound that rises highest there.
  const squares = 8, pitch = PLOT_METRES / squares
  for (let i = 0; i < total; i++) {
    const x = (((i % cells) + 0.5) / cells) * PLOT_METRES, y = ((Math.floor(i / cells) + 0.5) / cells) * PLOT_METRES
    const gx = Math.floor(x / pitch), gy = Math.floor(y / pitch)
    for (let cy = gy - 1; cy <= gy + 1; cy++) for (let cx = gx - 1; cx <= gx + 1; cx++) {
      const px = (cx + 0.15 + 0.7 * hash(cx, cy, seed)) * pitch, py = (cy + 0.15 + 0.7 * hash(cx, cy, seed + 1)) * pitch
      const radius = pitch * (0.42 + 0.55 * hash(cx, cy, seed + 2))
      const wobble = 1 + 0.35 * (noise(x * 2.2, y * 2.2, seed + 3) - 0.5)
      const d = 1 - (Math.hypot(x - px, y - py) / (radius * wobble)) ** 2
      if (d > dome[i]) { dome[i] = d; tint[i] = hash(cx, cy, seed + 4) }
    }
  }

  // Coral takes the highest cells; the other types fill what is left in patches, each with its exact count.
  const byDome = Array.from({ length: total }, (_, i) => i).sort((a, b) => dome[b] - dome[a] || a - b)
  const rest = byDome.slice(counts[0])
  const patch = (i: number) => noise((i % cells) / cells * 9, Math.floor(i / cells) / cells * 9, seed + 5) + 0.12 * hash(i, 0, seed + 6)
  const order = rest.map((i) => [patch(i), i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let at = 0
  for (let k = 1; k < counts.length; k++) for (let c = 0; c < counts[k]; c++) kind[order[at++][1]] = k

  const edge = counts[0] > 0 ? dome[byDome[counts[0] - 1]] : Infinity
  for (let i = 0; i < total; i++) {
    const x = ((i % cells) / cells) * PLOT_METRES, y = (Math.floor(i / cells) / cells) * PLOT_METRES
    const rock = 0.28 * noise(x * 0.5, y * 0.5, seed + 7) + 0.05 * noise(x * 4, y * 4, seed + 8)
    const lift = kind[i] === 0 ? 0.08 + 0.55 * Math.sqrt(Math.max(0, (dome[i] - edge) / (1 - edge))) * (0.6 + 0.6 * tint[i]) + 0.05 * noise(x * 7, y * 7, seed + 9)
      : PLOT_KINDS[kind[i]] === 'macroalgae' ? 0.03 + 0.09 * hash(i, 1, seed) : 0
    height[i] = rock + lift
  }
  return { cells, kind, height, tint }
}

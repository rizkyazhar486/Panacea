// Deterministic virtual bronchoscopy kinematics, anatomical landmark progression,
// and Hagen-Poiseuille airway resistance calculation (R / R0 = (r0 / r)^4).
// Uses exact segmental bronchus bindings from IKATAN_BRONKUS (anatomy/visceral.glb).
// Educational visualization & physiological model only; never a diagnostic measurement.
import { IKATAN_BRONKUS } from '../anatomy/bronkusSegmental'

export interface BronchoscopyTarget {
  readonly segmentId: string
  readonly code: string
  readonly side: 'right' | 'left'
  readonly lobe: string
  readonly label: string
  readonly referenceLumenMm: number
}

export const BRONCHOSCOPY_TARGETS: readonly BronchoscopyTarget[] = [
  { segmentId: 'resp:segment:r-s1', code: 'RB1', side: 'right', lobe: 'Right Upper Lobe', label: 'RB1 · Apical', referenceLumenMm: 5.2 },
  { segmentId: 'resp:segment:r-s2', code: 'RB2', side: 'right', lobe: 'Right Upper Lobe', label: 'RB2 · Posterior', referenceLumenMm: 5.0 },
  { segmentId: 'resp:segment:r-s3', code: 'RB3', side: 'right', lobe: 'Right Upper Lobe', label: 'RB3 · Anterior', referenceLumenMm: 5.1 },
  { segmentId: 'resp:segment:r-s4', code: 'RB4', side: 'right', lobe: 'Right Middle Lobe', label: 'RB4 · Lateral', referenceLumenMm: 4.8 },
  { segmentId: 'resp:segment:r-s5', code: 'RB5', side: 'right', lobe: 'Right Middle Lobe', label: 'RB5 · Medial', referenceLumenMm: 4.6 },
  { segmentId: 'resp:segment:r-s6', code: 'RB6', side: 'right', lobe: 'Right Lower Lobe', label: 'RB6 · Superior', referenceLumenMm: 5.4 },
  { segmentId: 'resp:segment:r-s7', code: 'RB7', side: 'right', lobe: 'Right Lower Lobe', label: 'RB7 · Medial Basal', referenceLumenMm: 4.7 },
  { segmentId: 'resp:segment:r-s8', code: 'RB8', side: 'right', lobe: 'Right Lower Lobe', label: 'RB8 · Anterior Basal', referenceLumenMm: 5.0 },
  { segmentId: 'resp:segment:r-s9', code: 'RB9', side: 'right', lobe: 'Right Lower Lobe', label: 'RB9 · Lateral Basal', referenceLumenMm: 4.9 },
  { segmentId: 'resp:segment:r-s10', code: 'RB10', side: 'right', lobe: 'Right Lower Lobe', label: 'RB10 · Posterior Basal', referenceLumenMm: 5.1 },
  { segmentId: 'resp:segment:l-s1-2', code: 'LB1+2', side: 'left', lobe: 'Left Upper Lobe', label: 'LB1+2 · Apicoposterior', referenceLumenMm: 5.2 },
  { segmentId: 'resp:segment:l-s3', code: 'LB3', side: 'left', lobe: 'Left Upper Lobe', label: 'LB3 · Anterior', referenceLumenMm: 5.0 },
  { segmentId: 'resp:segment:l-s4', code: 'LB4', side: 'left', lobe: 'Lingula', label: 'LB4 · Superior Lingular', referenceLumenMm: 4.6 },
  { segmentId: 'resp:segment:l-s5', code: 'LB5', side: 'left', lobe: 'Lingula', label: 'LB5 · Inferior Lingular', referenceLumenMm: 4.5 },
  { segmentId: 'resp:segment:l-s6', code: 'LB6', side: 'left', lobe: 'Left Lower Lobe', label: 'LB6 · Superior', referenceLumenMm: 5.3 },
  { segmentId: 'resp:segment:l-s7-8', code: 'LB7+8', side: 'left', lobe: 'Left Lower Lobe', label: 'LB7+8 · Anteromedial Basal', referenceLumenMm: 5.1 },
  { segmentId: 'resp:segment:l-s9', code: 'LB9', side: 'left', lobe: 'Left Lower Lobe', label: 'LB9 · Lateral Basal', referenceLumenMm: 4.8 },
  { segmentId: 'resp:segment:l-s10', code: 'LB10', side: 'left', lobe: 'Left Lower Lobe', label: 'LB10 · Posterior Basal', referenceLumenMm: 5.0 },
]

export type BronchoscopyLandmarkId = 'trachea' | 'carina' | 'mainstem' | 'lobar' | 'segmental'

export interface BronchoscopyTelemetry {
  readonly target: BronchoscopyTarget
  readonly depth01: number
  readonly insertionCm: number
  readonly landmarkId: BronchoscopyLandmarkId
  readonly landmarkLabel: string
  readonly stenosisFraction01: number
  readonly effectiveLumenMm: number
  /** Hagen-Poiseuille laminar resistance multiplier (r0 / r)^4. */
  readonly poiseuilleResistanceRatio: number
  /** Relative laminar flow capacity at fixed pressure drop (r / r0)^4. */
  readonly relativeFlowPct: number
  readonly boundSourceMeshes: readonly string[]
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo
  return Math.max(lo, Math.min(hi, v))
}

export function evaluateBronchoscopyTelemetry(input: {
  readonly segmentId: string
  readonly depth01: number
  readonly stenosisFraction01: number
}): BronchoscopyTelemetry {
  const target = BRONCHOSCOPY_TARGETS.find((t) => t.segmentId === input.segmentId) ?? BRONCHOSCOPY_TARGETS[0]
  const depth01 = clamp(input.depth01, 0, 1)
  const stenosisFraction01 = clamp(input.stenosisFraction01, 0, 0.75)

  let landmarkId: BronchoscopyLandmarkId
  let landmarkLabel: string
  let baseDiameterMm: number
  if (depth01 < 0.25) {
    landmarkId = 'trachea'
    landmarkLabel = 'Mid-to-Distal Trachea (cartilaginous C-rings)'
    baseDiameterMm = 18.0
  } else if (depth01 < 0.42) {
    landmarkId = 'carina'
    landmarkLabel = 'Main Carina (tracheal bifurcation T4–T5)'
    baseDiameterMm = 15.5
  } else if (depth01 < 0.64) {
    landmarkId = 'mainstem'
    landmarkLabel = target.side === 'right' ? 'Right Mainstem Bronchus' : 'Left Mainstem Bronchus'
    baseDiameterMm = target.side === 'right' ? 14.0 : 12.2
  } else if (depth01 < 0.84) {
    landmarkId = 'lobar'
    landmarkLabel = `${target.lobe} Bronchial Orifice`
    baseDiameterMm = 8.2
  } else {
    landmarkId = 'segmental'
    landmarkLabel = `${target.label} Segmental Bronchus`
    baseDiameterMm = target.referenceLumenMm
  }

  const radiusRatio = Math.max(0.25, 1 - stenosisFraction01)
  const effectiveLumenMm = Number((baseDiameterMm * radiusRatio).toFixed(2))
  const poiseuilleResistanceRatio = Number((1 / Math.pow(radiusRatio, 4)).toFixed(2))
  const relativeFlowPct = Number((Math.pow(radiusRatio, 4) * 100).toFixed(1))
  const binding = IKATAN_BRONKUS.find((b) => b.segmen === target.segmentId)

  return {
    target,
    depth01,
    insertionCm: Number((12 + depth01 * 22).toFixed(1)),
    landmarkId,
    landmarkLabel,
    stenosisFraction01,
    effectiveLumenMm,
    poiseuilleResistanceRatio,
    relativeFlowPct,
    boundSourceMeshes: binding?.mesh ?? [],
  }
}

// Independent, CC BY 4.0-compatible anatomical surface-region classifier over BodyParts3D
// kulit.glb normalized coordinates (Y in [-1, 1], X in [-0.3855, +0.3855], Z in [-0.1688, +0.1688]).
//
// Zero Z-Anatomy coordinates, zero Blender node scraping, zero mirrored midline ".l/.r" duplicates.
// All zones inherit parent ontology term UBERON:0002097 ("skin of body", locked in ONTOLOGY_TERM_LEDGER.json);
// no unverified child UBERON IDs are hardcoded.
// Boundaries are proportional anthropometric TA2 zones derived from kulit.glb landmark extents
// (Hair of head y=0.76..1.00, Eyebrow y=0.86..0.88 z>0, Lip y=0.77..0.78 z>0, Pubic hair y=-0.02..+0.05 z>0).

export type SurfaceSide = 'midline' | 'left' | 'right'

export interface SurfaceRegionDefinition {
  readonly id: string
  readonly ta2Label: string
  readonly parentUberonId: 'UBERON:0002097'
  readonly side: SurfaceSide
  readonly regionGroup: 'head-neck' | 'anterior-trunk' | 'posterior-trunk' | 'upper-limb' | 'lower-limb'
  /** Normalized body coordinates (Y height -1..1, |X| lateral >=0, Z anterior >0 / posterior <0). */
  readonly yMin: number
  readonly yMax: number
  readonly absXMin: number
  readonly absXMax: number
  readonly zFace: 'anterior' | 'posterior' | 'any'
}

export const INTEGUMENTARY_SURFACE_SOURCE = {
  geometryAsset: 'public/atlas/kulit.glb',
  source: 'BodyParts3D 4.0, Database Center for Life Science (DBCLS)',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  parentUberonId: 'UBERON:0002097',
  classifierMethod: 'proportional-anthropometric-ta2-zones (zero Z-Anatomy geometry copied)',
  legacyArchiveAsset: 'public/anatomy/surface.glb',
  legacyArchiveDisclosure:
    'surface.glb (Z-Anatomy, 290 raw nodes / 129 unique TA2 bases / 18 mirrored midline duplicates / 2 Blender UI nodes) is retained archived in repo pending D8 counsel; exact hand-cut Blender boundaries are NOT replicated by these proportional anthropometric zones.',
} as const

const SKIN = 'UBERON:0002097' as const

// Midline regions are strictly declared once with side='midline' (never duplicated .l/.r).
export const INTEGUMENTARY_SURFACE_REGIONS: readonly SurfaceRegionDefinition[] = [
  // Head & Neck
  { id: 'cranial-vault', ta2Label: 'Regio cranialis (scalp)', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.90, yMax: 1.01, absXMin: 0, absXMax: 0.12, zFace: 'any' },
  { id: 'frontal-region', ta2Label: 'Regio frontalis', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.85, yMax: 0.90, absXMin: 0, absXMax: 0.10, zFace: 'anterior' },
  { id: 'facial-region', ta2Label: 'Regio facialis', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.74, yMax: 0.85, absXMin: 0, absXMax: 0.10, zFace: 'anterior' },
  { id: 'occipital-region', ta2Label: 'Regio occipitalis', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.74, yMax: 0.90, absXMin: 0, absXMax: 0.12, zFace: 'posterior' },
  { id: 'anterior-cervical', ta2Label: 'Regio cervicalis anterior', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.65, yMax: 0.74, absXMin: 0, absXMax: 0.09, zFace: 'anterior' },
  { id: 'posterior-cervical', ta2Label: 'Regio cervicalis posterior (nucha)', parentUberonId: SKIN, side: 'midline', regionGroup: 'head-neck', yMin: 0.65, yMax: 0.74, absXMin: 0, absXMax: 0.09, zFace: 'posterior' },

  // Anterior Trunk (strictly midline for unpaired TA2 zones)
  { id: 'sternal-region', ta2Label: 'Regio sternalis', parentUberonId: SKIN, side: 'midline', regionGroup: 'anterior-trunk', yMin: 0.42, yMax: 0.65, absXMin: 0, absXMax: 0.05, zFace: 'anterior' },
  { id: 'pectoral-left', ta2Label: 'Regio pectoralis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'anterior-trunk', yMin: 0.42, yMax: 0.65, absXMin: 0.05, absXMax: 0.17, zFace: 'anterior' },
  { id: 'pectoral-right', ta2Label: 'Regio pectoralis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'anterior-trunk', yMin: 0.42, yMax: 0.65, absXMin: 0.05, absXMax: 0.17, zFace: 'anterior' },
  { id: 'epigastric-region', ta2Label: 'Regio epigastrica', parentUberonId: SKIN, side: 'midline', regionGroup: 'anterior-trunk', yMin: 0.25, yMax: 0.42, absXMin: 0, absXMax: 0.06, zFace: 'anterior' },
  { id: 'hypochondriac-left', ta2Label: 'Regio hypochondriaca (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'anterior-trunk', yMin: 0.25, yMax: 0.42, absXMin: 0.06, absXMax: 0.17, zFace: 'anterior' },
  { id: 'hypochondriac-right', ta2Label: 'Regio hypochondriaca (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'anterior-trunk', yMin: 0.25, yMax: 0.42, absXMin: 0.06, absXMax: 0.17, zFace: 'anterior' },
  { id: 'umbilical-region', ta2Label: 'Regio umbilicalis', parentUberonId: SKIN, side: 'midline', regionGroup: 'anterior-trunk', yMin: 0.10, yMax: 0.25, absXMin: 0, absXMax: 0.06, zFace: 'anterior' },
  { id: 'lateral-abdominal-left', ta2Label: 'Regio lateralis abdominis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'anterior-trunk', yMin: 0.10, yMax: 0.25, absXMin: 0.06, absXMax: 0.17, zFace: 'anterior' },
  { id: 'lateral-abdominal-right', ta2Label: 'Regio lateralis abdominis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'anterior-trunk', yMin: 0.10, yMax: 0.25, absXMin: 0.06, absXMax: 0.17, zFace: 'anterior' },
  { id: 'pubic-region', ta2Label: 'Regio pubica (hypogastrica)', parentUberonId: SKIN, side: 'midline', regionGroup: 'anterior-trunk', yMin: -0.04, yMax: 0.10, absXMin: 0, absXMax: 0.07, zFace: 'anterior' },
  { id: 'inguinal-left', ta2Label: 'Regio inguinalis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'anterior-trunk', yMin: -0.04, yMax: 0.10, absXMin: 0.07, absXMax: 0.17, zFace: 'anterior' },
  { id: 'inguinal-right', ta2Label: 'Regio inguinalis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'anterior-trunk', yMin: -0.04, yMax: 0.10, absXMin: 0.07, absXMax: 0.17, zFace: 'anterior' },

  // Posterior Trunk
  { id: 'interscapular-region', ta2Label: 'Regio interscapularis', parentUberonId: SKIN, side: 'midline', regionGroup: 'posterior-trunk', yMin: 0.40, yMax: 0.65, absXMin: 0, absXMax: 0.06, zFace: 'posterior' },
  { id: 'scapular-left', ta2Label: 'Regio scapularis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'posterior-trunk', yMin: 0.40, yMax: 0.65, absXMin: 0.06, absXMax: 0.17, zFace: 'posterior' },
  { id: 'scapular-right', ta2Label: 'Regio scapularis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'posterior-trunk', yMin: 0.40, yMax: 0.65, absXMin: 0.06, absXMax: 0.17, zFace: 'posterior' },
  { id: 'lumbar-region', ta2Label: 'Regio lumbalis', parentUberonId: SKIN, side: 'midline', regionGroup: 'posterior-trunk', yMin: 0.14, yMax: 0.40, absXMin: 0, absXMax: 0.17, zFace: 'posterior' },
  { id: 'sacral-region', ta2Label: 'Regio sacralis', parentUberonId: SKIN, side: 'midline', regionGroup: 'posterior-trunk', yMin: 0.02, yMax: 0.14, absXMin: 0, absXMax: 0.06, zFace: 'posterior' },
  { id: 'gluteal-left', ta2Label: 'Regio glutealis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'posterior-trunk', yMin: -0.10, yMax: 0.14, absXMin: 0.05, absXMax: 0.18, zFace: 'posterior' },
  { id: 'gluteal-right', ta2Label: 'Regio glutealis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'posterior-trunk', yMin: -0.10, yMax: 0.14, absXMin: 0.05, absXMax: 0.18, zFace: 'posterior' },

  // Upper Limbs (lateral |x| > 0.17)
  { id: 'deltoid-left', ta2Label: 'Regio deltoidea (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'upper-limb', yMin: 0.50, yMax: 0.66, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'deltoid-right', ta2Label: 'Regio deltoidea (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'upper-limb', yMin: 0.50, yMax: 0.66, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'brachial-left', ta2Label: 'Regio brachii (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'upper-limb', yMin: 0.28, yMax: 0.50, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'brachial-right', ta2Label: 'Regio brachii (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'upper-limb', yMin: 0.28, yMax: 0.50, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'antebrachial-left', ta2Label: 'Regio antebrachii (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'upper-limb', yMin: 0.04, yMax: 0.28, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'antebrachial-right', ta2Label: 'Regio antebrachii (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'upper-limb', yMin: 0.04, yMax: 0.28, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'hand-left', ta2Label: 'Regio manus (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'upper-limb', yMin: -0.20, yMax: 0.04, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },
  { id: 'hand-right', ta2Label: 'Regio manus (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'upper-limb', yMin: -0.20, yMax: 0.04, absXMin: 0.17, absXMax: 0.40, zFace: 'any' },

  // Lower Limbs
  { id: 'femoral-left', ta2Label: 'Regio femoris (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'lower-limb', yMin: -0.45, yMax: -0.04, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'femoral-right', ta2Label: 'Regio femoris (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'lower-limb', yMin: -0.45, yMax: -0.04, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'knee-left', ta2Label: 'Regio genus (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'lower-limb', yMin: -0.58, yMax: -0.45, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'knee-right', ta2Label: 'Regio genus (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'lower-limb', yMin: -0.58, yMax: -0.45, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'crural-left', ta2Label: 'Regio cruris (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'lower-limb', yMin: -0.88, yMax: -0.58, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'crural-right', ta2Label: 'Regio cruris (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'lower-limb', yMin: -0.88, yMax: -0.58, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'foot-left', ta2Label: 'Regio pedis (left)', parentUberonId: SKIN, side: 'left', regionGroup: 'lower-limb', yMin: -1.01, yMax: -0.88, absXMin: 0, absXMax: 0.20, zFace: 'any' },
  { id: 'foot-right', ta2Label: 'Regio pedis (right)', parentUberonId: SKIN, side: 'right', regionGroup: 'lower-limb', yMin: -1.01, yMax: -0.88, absXMin: 0, absXMax: 0.20, zFace: 'any' },
]

/** Classifies a normalized kulit.glb surface hit point into an independent TA2 region under UBERON:0002097. */
export function classifyIntegumentarySurfacePoint(x: number, y: number, z: number): SurfaceRegionDefinition | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null
  const absX = Math.abs(x)
  const sideWanted: SurfaceSide = x >= 0 ? 'left' : 'right' // anatomical patient-left is +X in BodyParts3D anterior view
  const faceWanted = z >= 0 ? 'anterior' : 'posterior'
  for (const r of INTEGUMENTARY_SURFACE_REGIONS) {
    if (y < r.yMin || y > r.yMax) continue
    if (absX < r.absXMin || absX > r.absXMax) continue
    if (r.zFace !== 'any' && r.zFace !== faceWanted) continue
    if (r.side !== 'midline' && r.side !== sideWanted) continue
    return r
  }
  return null
}

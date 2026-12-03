/**
 * Pure Research-Only Biomedical CAPP / CAM (Manifold STL + Planar Z-Slicing) / CAI (RMSE/MAE/Dice + NCR Gate).
 * Strictly blocks uncertified clinical implants at the CAPP gate. Deterministic pure TypeScript (no DOM/clock/RNG/fetch).
 */

export interface CadCamProvenance {
  readonly truthClass: 'engineering_cad_cam_simulation'
  readonly clinicallyReviewed: false
  readonly regulatoryStatus: 'research_non_clinical_only'
}

const CAD_CAM_PROVENANCE: CadCamProvenance = {
  truthClass: 'engineering_cad_cam_simulation',
  clinicallyReviewed: false,
  regulatoryStatus: 'research_non_clinical_only',
}

export interface Vec3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface TriangleFacet {
  readonly a: Vec3
  readonly b: Vec3
  readonly c: Vec3
  readonly normal: Vec3
  readonly areaMm2: number
}

export interface CappProcessPlanInput {
  readonly partId: string
  readonly intendedUse: 'anatomical_education_model' | 'surgical_planning_phantom' | 'research_bench_fixture' | 'clinical_implant'
  readonly process: 'fdm_polymer' | 'sla_resin' | 'cnc_acetal'
  readonly material: string
  readonly nominalToleranceMm: number
}

export type CappProcessPlanResult =
  | (CadCamProvenance & {
      readonly status: 'APPROVED_FOR_RESEARCH_MANUFACTURING'
      readonly partId: string
      readonly process: CappProcessPlanInput['process']
      readonly material: string
      readonly nominalToleranceMm: number
      readonly operations: readonly { readonly step: number; readonly station: string; readonly requirement: string }[]
    })
  | (CadCamProvenance & {
      readonly status: 'BLOCKED_REGULATORY_GATE' | 'ABSTAINED'
      readonly reason: string
      readonly blockingRequirements: readonly string[]
    })

const COMPATIBLE_MATERIALS: Record<CappProcessPlanInput['process'], readonly string[]> = {
  fdm_polymer: ['pla', 'petg', 'tpu', 'abs'],
  sla_resin: ['biocompatible_research_resin', 'clear_photopolymer_resin', 'tough_resin'],
  cnc_acetal: ['pom_acetal', 'pmma', 'peek_research'],
}

export function createCappProcessPlan(input: CappProcessPlanInput): CappProcessPlanResult {
  if (input.intendedUse === 'clinical_implant') {
    return {
      ...CAD_CAM_PROVENANCE,
      status: 'BLOCKED_REGULATORY_GATE',
      reason: 'ISO_13485_MDR_KEMENKES_QMS_CERTIFICATION_REQUIRED_CLINICAL_IMPLANTS_BLOCKED',
      blockingRequirements: [
        'ISO 13485 certified Quality Management System',
        'Design History File (DHF) & biocompatibility ISO 10993 clearance',
        'Regulatory clearance (Kemenkes / FDA / MDR) for implantable patient-specific hardware',
      ],
    }
  }
  const partId = input.partId.trim()
  const mat = input.material.trim().toLowerCase()
  if (!partId || !mat || !Number.isFinite(input.nominalToleranceMm) || input.nominalToleranceMm <= 0 || input.nominalToleranceMm > 2.0) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_capp_specification', blockingRequirements: [] }
  }
  if (!COMPATIBLE_MATERIALS[input.process].includes(mat)) {
    return {
      ...CAD_CAM_PROVENANCE,
      status: 'ABSTAINED',
      reason: 'incompatible_process_material_pair',
      blockingRequirements: [`Allowed for ${input.process}: ${COMPATIBLE_MATERIALS[input.process].join(', ')}`],
    }
  }
  return {
    ...CAD_CAM_PROVENANCE,
    status: 'APPROVED_FOR_RESEARCH_MANUFACTURING',
    partId,
    process: input.process,
    material: mat,
    nominalToleranceMm: input.nominalToleranceMm,
    operations: [
      { step: 10, station: 'CAD_WATERTIGHT_VERIFY', requirement: '2-manifold closed shell & outward normals verified' },
      { step: 20, station: 'CAM_SLICING_AND_TOOLPATH', requirement: `Planar slice layer check for ${input.process} (${mat})` },
      { step: 30, station: 'FABRICATION_EXECUTION', requirement: 'Operator-supervised non-clinical research build' },
      { step: 40, station: 'DIMENSIONAL_CAI_GATE', requirement: `Full point-cloud metrology within ±${input.nominalToleranceMm} mm` },
    ],
  }
}

export interface CamGenerationInput {
  readonly solidName: string
  readonly geometry:
    | {
        readonly kind: 'stepped_phantom_cylinder'
        readonly outerRadiusMm: number
        readonly stepRadiusMm: number
        readonly lowerHeightMm: number
        readonly upperHeightMm: number
        readonly radialSegments?: number
      }
    | {
        readonly kind: 'calibrated_prism_block'
        readonly widthMm: number
        readonly depthMm: number
        readonly heightMm: number
      }
  readonly layerThicknessMm: number
  readonly overhangAngleDeg?: number
}

export interface SliceSegment2D {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

export interface CamSliceLayer {
  readonly layerIndex: number
  readonly zMm: number
  readonly segments: readonly SliceSegment2D[]
}

export type CamGenerationResult =
  | (CadCamProvenance & {
      readonly status: 'COMPUTED'
      readonly isManifold: boolean
      readonly boundaryEdgeCount: number
      readonly triangleCount: number
      readonly signedVolumeMm3: number
      readonly surfaceAreaMm2: number
      readonly overhangAreaRatio: number
      readonly slices: readonly CamSliceLayer[]
      readonly asciiStl: string
    })
  | (CadCamProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function buildMeshTriangles(vertices: readonly Vec3[], faces: readonly (readonly [number, number, number])[]) {
  const facets: TriangleFacet[] = []
  const directedEdges = new Set<string>()
  let manifold = true
  let signedVolume6 = 0
  let surfaceAreaMm2 = 0

  for (const [ia, ib, ic] of faces) {
    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]] as const) {
      const k = `${u}->${v}`
      if (directedEdges.has(k)) manifold = false
      directedEdges.add(k)
    }
    const a = vertices[ia]
    const b = vertices[ib]
    const c = vertices[ic]
    const cVec = cross(sub(b, a), sub(c, a))
    const mag = Math.hypot(cVec.x, cVec.y, cVec.z)
    const areaMm2 = 0.5 * mag
    surfaceAreaMm2 += areaMm2
    signedVolume6 += dot(a, cross(b, c))
    const normal = mag > 1e-12 ? { x: cVec.x / mag, y: cVec.y / mag, z: cVec.z / mag } : { x: 0, y: 0, z: 0 }
    facets.push({ a, b, c, normal, areaMm2 })
  }

  let boundaryEdgeCount = 0
  for (const edge of directedEdges) {
    const [u, v] = edge.split('->')
    if (!directedEdges.has(`${v}->${u}`)) boundaryEdgeCount++
  }
  return {
    facets,
    isManifold: manifold && boundaryEdgeCount === 0,
    boundaryEdgeCount,
    signedVolumeMm3: signedVolume6 / 6,
    surfaceAreaMm2,
  }
}

function buildSteppedCylinderMesh(
  outerRadiusMm: number,
  stepRadiusMm: number,
  lowerHeightMm: number,
  upperHeightMm: number,
  segments: number,
) {
  const vertices: Vec3[] = []
  const ring = (r: number, z: number) => {
    const start = vertices.length
    for (let i = 0; i < segments; i++) {
      const theta = (2 * Math.PI * i) / segments
      vertices.push({ x: r * Math.cos(theta), y: r * Math.sin(theta), z })
    }
    return start
  }
  const b0 = vertices.push({ x: 0, y: 0, z: 0 }) - 1
  const r0 = ring(outerRadiusMm, 0)
  const r1 = ring(outerRadiusMm, lowerHeightMm)
  const r2 = ring(stepRadiusMm, lowerHeightMm)
  const r3 = ring(stepRadiusMm, lowerHeightMm + upperHeightMm)
  const t0 = vertices.push({ x: 0, y: 0, z: lowerHeightMm + upperHeightMm }) - 1

  const faces: [number, number, number][] = []
  const addQuad = (aStart: number, bStart: number) => {
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments
      faces.push([aStart + i, aStart + next, bStart + next])
      faces.push([aStart + i, bStart + next, bStart + i])
    }
  }
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments
    faces.push([b0, r0 + next, r0 + i])
    faces.push([t0, r3 + i, r3 + next])
  }
  addQuad(r0, r1)
  addQuad(r1, r2)
  addQuad(r2, r3)
  return buildMeshTriangles(vertices, faces)
}

function buildPrismMesh(w: number, d: number, h: number) {
  const vertices: Vec3[] = [
    { x: 0, y: 0, z: 0 }, { x: w, y: 0, z: 0 }, { x: w, y: d, z: 0 }, { x: 0, y: d, z: 0 },
    { x: 0, y: 0, z: h }, { x: w, y: 0, z: h }, { x: w, y: d, z: h }, { x: 0, y: d, z: h },
  ]
  const faces: [number, number, number][] = [
    [0, 2, 1], [0, 3, 2],
    [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4],
    [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6],
    [3, 0, 4], [3, 4, 7],
  ]
  return buildMeshTriangles(vertices, faces)
}

function sliceFacetAtZ(f: TriangleFacet, z: number): SliceSegment2D | null {
  const pts: { x: number; y: number }[] = []
  const edges: readonly [Vec3, Vec3][] = [[f.a, f.b], [f.b, f.c], [f.c, f.a]]
  for (const [p, q] of edges) {
    if ((p.z < z && q.z >= z) || (q.z < z && p.z >= z)) {
      const denom = q.z - p.z
      if (Math.abs(denom) > 1e-12) {
        const t = (z - p.z) / denom
        pts.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) })
      }
    }
  }
  if (pts.length !== 2) return null
  const len = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
  return len > 1e-9 ? { x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y } : null
}

function serializeAsciiStl(solidName: string, facets: readonly TriangleFacet[]): string {
  const safeName = solidName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'panacea_research_part'
  const lines = [`solid ${safeName}`]
  for (const f of facets) {
    lines.push(`  facet normal ${f.normal.x.toFixed(6)} ${f.normal.y.toFixed(6)} ${f.normal.z.toFixed(6)}`)
    lines.push('    outer loop')
    for (const v of [f.a, f.b, f.c]) {
      lines.push(`      vertex ${v.x.toFixed(6)} ${v.y.toFixed(6)} ${v.z.toFixed(6)}`)
    }
    lines.push('    endloop')
    lines.push('  endfacet')
  }
  lines.push(`endsolid ${safeName}`)
  return lines.join('\n')
}

export function generateCamResearchArtifacts(input: CamGenerationInput): CamGenerationResult {
  if (!Number.isFinite(input.layerThicknessMm) || input.layerThicknessMm <= 0) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_layer_thickness' }
  }
  const overhangAngle = input.overhangAngleDeg ?? 45
  let mesh: ReturnType<typeof buildMeshTriangles>
  let totalHeight = 0

  if (input.geometry.kind === 'stepped_phantom_cylinder') {
    const g = input.geometry
    if (![g.outerRadiusMm, g.stepRadiusMm, g.lowerHeightMm, g.upperHeightMm].every((n) => Number.isFinite(n) && n > 0)) {
      return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_cylinder_dimensions' }
    }
    const segs = Math.max(12, Math.min(64, Math.floor(g.radialSegments ?? 24)))
    totalHeight = g.lowerHeightMm + g.upperHeightMm
    mesh = buildSteppedCylinderMesh(g.outerRadiusMm, g.stepRadiusMm, g.lowerHeightMm, g.upperHeightMm, segs)
  } else {
    const g = input.geometry
    if (![g.widthMm, g.depthMm, g.heightMm].every((n) => Number.isFinite(n) && n > 0)) {
      return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_prism_dimensions' }
    }
    totalHeight = g.heightMm
    mesh = buildPrismMesh(g.widthMm, g.depthMm, g.heightMm)
  }

  const maxSlices = Math.min(500, Math.floor(totalHeight / input.layerThicknessMm))
  const slices: CamSliceLayer[] = []
  for (let k = 0; k < maxSlices; k++) {
    const zMm = (k + 0.5) * input.layerThicknessMm
    const segments: SliceSegment2D[] = []
    for (const f of mesh.facets) {
      const seg = sliceFacetAtZ(f, zMm)
      if (seg) segments.push(seg)
    }
    slices.push({ layerIndex: k, zMm, segments })
  }

  const overhangThresholdZ = -Math.cos((overhangAngle * Math.PI) / 180)
  const overhangArea = mesh.facets
    .filter((f) => f.normal.z < overhangThresholdZ && Math.min(f.a.z, f.b.z, f.c.z) > 1e-6)
    .reduce((acc, f) => acc + f.areaMm2, 0)

  return {
    ...CAD_CAM_PROVENANCE,
    status: 'COMPUTED',
    isManifold: mesh.isManifold,
    boundaryEdgeCount: mesh.boundaryEdgeCount,
    triangleCount: mesh.facets.length,
    signedVolumeMm3: mesh.signedVolumeMm3,
    surfaceAreaMm2: mesh.surfaceAreaMm2,
    overhangAreaRatio: mesh.surfaceAreaMm2 > 0 ? overhangArea / mesh.surfaceAreaMm2 : 0,
    slices,
    asciiStl: serializeAsciiStl(input.solidName, mesh.facets),
  }
}

export interface CaiInspectionInput {
  readonly inspectionId: string
  readonly partId: string
  readonly toleranceMm: number
  readonly maxAllowedRmseMm?: number
  readonly minDiceRequired?: number
  readonly nominalPoints: readonly Vec3[]
  readonly measuredPoints: readonly Vec3[]
  readonly referenceMaskVoxels?: readonly string[]
  readonly measuredMaskVoxels?: readonly string[]
}

export interface NonConformanceReport {
  readonly ncrId: string
  readonly partId: string
  readonly quarantined: true
  readonly capaRequired: true
  readonly exceededMetrics: readonly string[]
}

export type CaiInspectionResult =
  | (CadCamProvenance & {
      readonly status: 'PASSED' | 'REJECTED_NCR_OPENED'
      readonly rmseMm: number
      readonly maeMm: number
      readonly maxDeviationMm: number
      readonly withinToleranceRatio: number
      readonly diceSimilarityCoefficient: number | null
      readonly ncr: NonConformanceReport | null
    })
  | (CadCamProvenance & {
      readonly status: 'ABSTAINED'
      readonly reason: string
    })

export function runCaiInspectionGate(input: CaiInspectionInput): CaiInspectionResult {
  if (!Number.isFinite(input.toleranceMm) || input.toleranceMm <= 0 ||
    input.nominalPoints.length === 0 || input.nominalPoints.length !== input.measuredPoints.length) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_cai_point_cloud_input' }
  }
  const maxAllowedRmse = input.maxAllowedRmseMm ?? input.toleranceMm * 0.75
  const minDice = input.minDiceRequired ?? 0.9
  if (!Number.isFinite(maxAllowedRmse) || maxAllowedRmse < 0 ||
    !Number.isFinite(minDice) || minDice < 0 || minDice > 1) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'invalid_cai_thresholds' }
  }
  const n = input.nominalPoints.length
  let sumSq = 0
  let sumAbs = 0
  let maxDev = 0
  let inTol = 0

  for (let i = 0; i < n; i++) {
    const a = input.nominalPoints[i]
    const b = input.measuredPoints[i]
    if (![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) {
      return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'non_finite_coordinate_in_point_cloud' }
    }
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    sumSq += d * d
    sumAbs += d
    if (d > maxDev) maxDev = d
    if (d <= input.toleranceMm) inTol++
  }

  if (!Number.isFinite(sumSq) || !Number.isFinite(sumAbs)) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'non_finite_cai_deviation' }
  }
  const rmseMm = Math.sqrt(sumSq / n)
  const maeMm = sumAbs / n
  const withinToleranceRatio = inTol / n

  let diceSimilarityCoefficient: number | null = null
  if (input.referenceMaskVoxels && input.measuredMaskVoxels && (input.referenceMaskVoxels.length > 0 || input.measuredMaskVoxels.length > 0)) {
    const ref = new Set(input.referenceMaskVoxels)
    const meas = new Set(input.measuredMaskVoxels)
    let inter = 0
    for (const v of ref) if (meas.has(v)) inter++
    diceSimilarityCoefficient = (2 * inter) / (ref.size + meas.size)
  }

  if (diceSimilarityCoefficient === null && input.minDiceRequired !== undefined) {
    return { ...CAD_CAM_PROVENANCE, status: 'ABSTAINED', reason: 'required_cai_masks_unavailable' }
  }

  const exceededMetrics: string[] = []
  if (rmseMm > maxAllowedRmse) exceededMetrics.push(`rmse_exceeded(${rmseMm.toFixed(4)}>${maxAllowedRmse.toFixed(4)})`)
  if (maxDev > input.toleranceMm) exceededMetrics.push(`max_deviation_exceeded(${maxDev.toFixed(4)}>${input.toleranceMm.toFixed(4)})`)
  if (diceSimilarityCoefficient !== null && diceSimilarityCoefficient < minDice) {
    exceededMetrics.push(`dice_below_threshold(${diceSimilarityCoefficient.toFixed(4)}<${minDice.toFixed(4)})`)
  }

  const failed = exceededMetrics.length > 0
  return {
    ...CAD_CAM_PROVENANCE,
    status: failed ? 'REJECTED_NCR_OPENED' : 'PASSED',
    rmseMm,
    maeMm,
    maxDeviationMm: maxDev,
    withinToleranceRatio,
    diceSimilarityCoefficient,
    ncr: failed
      ? {
          ncrId: `NCR-${input.inspectionId}`,
          partId: input.partId,
          quarantined: true,
          capaRequired: true,
          exceededMetrics,
        }
      : null,
  }
}

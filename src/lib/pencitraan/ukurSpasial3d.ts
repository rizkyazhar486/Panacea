/**
 * PanaceaMed OS — Calibrated 3D Patient-Space Medical Measurement Engine (Vertical Slice B).
 * Reuses canonical DICOM LPS & NIfTI sform/qform RAS->LPS transforms from ruangPasien.ts,
 * bidangIris.ts, irisMiring.ts, and sesiIrisan.ts.
 *
 * Pure deterministic math: zero DOM/window/Date.now/Math.random access.
 * Fails closed whenever voxel spacing is uncalibrated (ruang.mmSah === false): never invents mm.
 * Preserves Owner Phase Policy: clinicallyReviewed is ALWAYS false (C6 validation deferred).
 */
import type { BidangIris, PoseIris } from './bidangIris'
import { pikselKePasien, type HasilIris, type ModeSlab } from './irisMiring'
import { kurang, panjang, silang, titik, type RuangPasien, type V3 } from './ruangPasien'
import type { PengukuranIrisan } from './sesiIrisan'

export type JenisUkurSpasial =
  | 'linear'
  | 'orthogonal_diameter'
  | 'angle'
  | 'polyline'
  | 'polygon_area'
  | 'segmented_volume'
  | 'structure_distance'

export type SatuanUkurSpasial = 'mm' | 'deg' | 'mm2' | 'cm3'
export type StatusKalibrasiUkur = 'calibrated_mm' | 'uncalibrated'

export interface NilaiSekunderUkur {
  readonly minorDiameterMm?: number
  readonly orthogonalityDeg?: number
  readonly ellipticalAreaMm2?: number
  readonly perimeterMm?: number
  readonly surfaceAreaMm2?: number
  readonly sliceAreaMm2?: number
  readonly deltaLpsMm?: readonly [number, number, number]
}

export interface PengukuranSpasialKalibrasi {
  readonly id: string
  readonly kind: JenisUkurSpasial
  readonly label: string
  readonly controlPointsMm: readonly V3[]
  readonly value: number
  readonly unit: SatuanUkurSpasial
  readonly secondaryValues?: NilaiSekunderUkur
  readonly precisionDigits: number
  readonly calibrationStatus: StatusKalibrasiUkur
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly processingMethod: string
  readonly sourceVolumeKey: string | null
  readonly pose: PoseIris | null
  readonly slab: { readonly mode: ModeSlab; readonly tebalMm: number } | null
  readonly findingId?: string | null
  readonly encounterId?: string | null
  readonly authorId?: string | null
  readonly authorName?: string | null
  readonly createdAt: string
  readonly revision: number
  readonly clinicallyReviewed: false
}

export interface AnotasiSpasial {
  readonly id: string
  readonly label: string
  readonly note: string
  readonly patientCoordMm: V3
  readonly voxelCoord: readonly [number, number, number]
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly authorId?: string | null
  readonly authorName?: string | null
  readonly createdAt: string
  readonly clinicallyReviewed: false
}

export interface MetaUkurSpasial {
  readonly id: string
  readonly label?: string
  readonly createdAt: string
  readonly sourceVolumeKey?: string | null
  readonly pose?: PoseIris | null
  readonly slab?: { readonly mode: ModeSlab; readonly tebalMm: number } | null
  readonly findingId?: string | null
  readonly encounterId?: string | null
  readonly authorId?: string | null
  readonly authorName?: string | null
  readonly revision?: number
}

export type HasilUkurSpasial =
  | { readonly ok: true; readonly pengukuran: PengukuranSpasialKalibrasi }
  | { readonly ok: false; readonly alasan: string; readonly calibrationStatus: StatusKalibrasiUkur }

export type HasilBandingLongitudinal =
  | {
      readonly ok: true
      readonly priorValue: number
      readonly currentValue: number
      readonly delta: number
      readonly percentChange: number | null
      readonly unit: SatuanUkurSpasial
      readonly kind: JenisUkurSpasial
      readonly registrationStatus: 'same_study' | 'registered_external'
      readonly clinicallyReviewed: false
    }
  | { readonly ok: false; readonly alasan: string }

function roundTo(v: number, digits: number): number {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

function isFiniteV3(p: readonly number[] | undefined): p is V3 {
  return Boolean(
    p &&
      p.length === 3 &&
      typeof p[0] === 'number' && Number.isFinite(p[0]) &&
      typeof p[1] === 'number' && Number.isFinite(p[1]) &&
      typeof p[2] === 'number' && Number.isFinite(p[2]),
  )
}

function roundV3(p: V3, digits = 3): V3 {
  return [roundTo(p[0], digits), roundTo(p[1], digits), roundTo(p[2], digits)]
}

function frameOf(ruang: RuangPasien): 'dicom_lps' | 'voxel_local' {
  return ruang.orientasi === 'dicom' ? 'dicom_lps' : 'voxel_local'
}

function guardCalibrated(ruang: RuangPasien): HasilUkurSpasial | null {
  if (!ruang.mmSah) {
    return {
      ok: false,
      alasan: 'Source volume lacks calibrated voxel spacing; physical mm measurement is withheld.',
      calibrationStatus: 'uncalibrated',
    }
  }
  return null
}

function baseFields(
  ruang: RuangPasien,
  meta: MetaUkurSpasial,
  defaultLabel: string,
) {
  return {
    id: meta.id,
    label: (meta.label ?? '').trim() || defaultLabel,
    calibrationStatus: 'calibrated_mm' as const,
    coordinateFrame: frameOf(ruang),
    sourceVolumeKey: meta.sourceVolumeKey ?? null,
    pose: meta.pose ?? null,
    slab: meta.slab ?? null,
    findingId: meta.findingId ?? null,
    encounterId: meta.encounterId ?? null,
    authorId: meta.authorId ?? null,
    authorName: meta.authorName ?? null,
    createdAt: meta.createdAt,
    revision: typeof meta.revision === 'number' && Number.isInteger(meta.revision) && meta.revision > 0 ? meta.revision : 1,
    clinicallyReviewed: false as const,
  }
}

export function ukurJarakLinearMm(
  ruang: RuangPasien,
  aMm: V3,
  bMm: V3,
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (!isFiniteV3(aMm) || !isFiniteV3(bMm)) {
    return { ok: false, alasan: 'Endpoints must be finite 3D patient-space coordinates.', calibrationStatus: 'calibrated_mm' }
  }
  const dist = panjang(kurang(bMm, aMm))
  if (!Number.isFinite(dist) || dist <= 1e-4) {
    return { ok: false, alasan: 'Endpoints must be distinct (> 0.0001 mm).', calibrationStatus: 'calibrated_mm' }
  }
  const value = roundTo(dist, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `${value.toFixed(1)} mm`),
      kind: 'linear',
      controlPointsMm: [roundV3(aMm), roundV3(bMm)],
      value,
      unit: 'mm',
      precisionDigits: 2,
      processingMethod: 'euclidean_3d_patient_space_mm',
    },
  }
}

export function ukurDiameterOrtogonalMm(
  ruang: RuangPasien,
  majorA: V3,
  majorB: V3,
  minorA: V3,
  minorB: V3,
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (!isFiniteV3(majorA) || !isFiniteV3(majorB) || !isFiniteV3(minorA) || !isFiniteV3(minorB)) {
    return { ok: false, alasan: 'Orthogonal diameter requires four finite 3D endpoints.', calibrationStatus: 'calibrated_mm' }
  }
  const vMajor = kurang(majorB, majorA)
  const vMinor = kurang(minorB, minorA)
  const d1 = panjang(vMajor)
  const d2 = panjang(vMinor)
  if (!Number.isFinite(d1) || !Number.isFinite(d2) || d1 <= 1e-4 || d2 <= 1e-4) {
    return { ok: false, alasan: 'Both diameter axes must have non-zero length.', calibrationStatus: 'calibrated_mm' }
  }
  const major = Math.max(d1, d2)
  const minor = Math.min(d1, d2)
  const cosTheta = Math.max(-1, Math.min(1, Math.abs(titik(vMajor, vMinor)) / (d1 * d2)))
  const angleDeg = roundTo((Math.acos(cosTheta) * 180) / Math.PI, 1)
  const areaMm2 = roundTo((Math.PI / 4) * major * minor, 2)
  const majorR = roundTo(major, 2)
  const minorR = roundTo(minor, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `${majorR.toFixed(1)} × ${minorR.toFixed(1)} mm`),
      kind: 'orthogonal_diameter',
      controlPointsMm: [roundV3(majorA), roundV3(majorB), roundV3(minorA), roundV3(minorB)],
      value: majorR,
      unit: 'mm',
      secondaryValues: {
        minorDiameterMm: minorR,
        orthogonalityDeg: angleDeg,
        ellipticalAreaMm2: areaMm2,
      },
      precisionDigits: 2,
      processingMethod: 'bidirectional_orthogonal_diameter_mm',
    },
  }
}

export function ukurSudut3dDerajat(
  ruang: RuangPasien,
  p1Mm: V3,
  vertexMm: V3,
  p2Mm: V3,
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (!isFiniteV3(p1Mm) || !isFiniteV3(vertexMm) || !isFiniteV3(p2Mm)) {
    return { ok: false, alasan: 'Angle measurement requires three finite 3D points.', calibrationStatus: 'calibrated_mm' }
  }
  const u = kurang(p1Mm, vertexMm)
  const v = kurang(p2Mm, vertexMm)
  const lu = panjang(u)
  const lv = panjang(v)
  if (lu <= 1e-4 || lv <= 1e-4) {
    return { ok: false, alasan: 'Angle rays must have non-zero length.', calibrationStatus: 'calibrated_mm' }
  }
  const cos = Math.max(-1, Math.min(1, titik(u, v) / (lu * lv)))
  const deg = roundTo((Math.acos(cos) * 180) / Math.PI, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `${deg.toFixed(1)}°`),
      kind: 'angle',
      controlPointsMm: [roundV3(p1Mm), roundV3(vertexMm), roundV3(p2Mm)],
      value: deg,
      unit: 'deg',
      precisionDigits: 2,
      processingMethod: 'vector_dot_product_3d_deg',
    },
  }
}

export function ukurPolylineMm(
  ruang: RuangPasien,
  pointsMm: readonly V3[],
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (pointsMm.length < 2 || pointsMm.length > 128 || !pointsMm.every(isFiniteV3)) {
    return { ok: false, alasan: 'Polyline requires between 2 and 128 finite 3D points.', calibrationStatus: 'calibrated_mm' }
  }
  let total = 0
  for (let i = 1; i < pointsMm.length; i++) {
    total += panjang(kurang(pointsMm[i]!, pointsMm[i - 1]!))
  }
  if (!Number.isFinite(total) || total <= 1e-4) {
    return { ok: false, alasan: 'Polyline length must be positive.', calibrationStatus: 'calibrated_mm' }
  }
  const value = roundTo(total, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `Polyline ${value.toFixed(1)} mm`),
      kind: 'polyline',
      controlPointsMm: pointsMm.map((p) => roundV3(p)),
      value,
      unit: 'mm',
      precisionDigits: 2,
      processingMethod: 'cumulative_euclidean_polyline_3d_mm',
    },
  }
}

export function ukurLuasPoligonMm2(
  ruang: RuangPasien,
  pointsMm: readonly V3[],
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (pointsMm.length < 3 || pointsMm.length > 128 || !pointsMm.every(isFiniteV3)) {
    return { ok: false, alasan: 'Cross-sectional polygon requires between 3 and 128 finite 3D points.', calibrationStatus: 'calibrated_mm' }
  }
  const origin = pointsMm[0]!
  let sx = 0
  let sy = 0
  let sz = 0
  let perim = 0
  for (let i = 0; i < pointsMm.length; i++) {
    const a = pointsMm[i]!
    const b = pointsMm[(i + 1) % pointsMm.length]!
    perim += panjang(kurang(b, a))
    if (i >= 1 && i < pointsMm.length - 1) {
      const c = silang(kurang(pointsMm[i]!, origin), kurang(pointsMm[i + 1]!, origin))
      sx += c[0]
      sy += c[1]
      sz += c[2]
    }
  }
  const area = 0.5 * Math.hypot(sx, sy, sz)
  if (!Number.isFinite(area) || area <= 1e-4) {
    return { ok: false, alasan: 'Polygon vertices must enclose a non-zero area.', calibrationStatus: 'calibrated_mm' }
  }
  const value = roundTo(area, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `Area ${value.toFixed(1)} mm²`),
      kind: 'polygon_area',
      controlPointsMm: pointsMm.map((p) => roundV3(p)),
      value,
      unit: 'mm2',
      secondaryValues: { perimeterMm: roundTo(perim, 2) },
      precisionDigits: 2,
      processingMethod: 'planar_3d_cross_product_area_mm2',
    },
  }
}

export function ukurJarakAntarStrukturMm(
  ruang: RuangPasien,
  aMm: V3,
  bMm: V3,
  labelA: string,
  labelB: string,
  meta: MetaUkurSpasial,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (!isFiniteV3(aMm) || !isFiniteV3(bMm)) {
    return { ok: false, alasan: 'Structure landmarks must be finite 3D coordinates.', calibrationStatus: 'calibrated_mm' }
  }
  const d = kurang(bMm, aMm)
  const dist = panjang(d)
  if (!Number.isFinite(dist) || dist <= 1e-4) {
    return { ok: false, alasan: 'Selected anatomical landmarks coincide.', calibrationStatus: 'calibrated_mm' }
  }
  const value = roundTo(dist, 2)
  return {
    ok: true,
    pengukuran: {
      ...baseFields(ruang, meta, `${labelA.trim() || 'Structure A'} ↔ ${labelB.trim() || 'Structure B'}`),
      kind: 'structure_distance',
      controlPointsMm: [roundV3(aMm), roundV3(bMm)],
      value,
      unit: 'mm',
      secondaryValues: { deltaLpsMm: roundV3(d, 2) },
      precisionDigits: 2,
      processingMethod: 'landmark_to_landmark_3d_lps_mm',
    },
  }
}

export function buatPengukuranDariPikselIrisan(
  kind: 'linear' | 'orthogonal_diameter' | 'angle' | 'polyline' | 'polygon_area',
  ruang: RuangPasien,
  bidang: BidangIris,
  hasil: Pick<HasilIris, 'lebar' | 'tinggi' | 'mmPerPiksel'>,
  pixels: readonly (readonly [number, number])[],
  pose: PoseIris,
  slab: { readonly mode: ModeSlab; readonly tebalMm: number },
  meta: Omit<MetaUkurSpasial, 'pose' | 'slab'>,
): HasilUkurSpasial {
  const err = guardCalibrated(ruang)
  if (err) return err
  if (!pixels.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
    return { ok: false, alasan: 'Pixel coordinates must be finite.', calibrationStatus: 'calibrated_mm' }
  }
  const ptsMm: V3[] = pixels.map((p) => pikselKePasien(bidang, hasil, p[0], p[1]))
  const fullMeta: MetaUkurSpasial = { ...meta, pose, slab }
  if (kind === 'linear') {
    if (ptsMm.length !== 2) return { ok: false, alasan: 'Linear distance needs exactly 2 points.', calibrationStatus: 'calibrated_mm' }
    return ukurJarakLinearMm(ruang, ptsMm[0]!, ptsMm[1]!, fullMeta)
  }
  if (kind === 'orthogonal_diameter') {
    if (ptsMm.length !== 4) return { ok: false, alasan: 'Orthogonal diameter needs exactly 4 points (2 axes).', calibrationStatus: 'calibrated_mm' }
    return ukurDiameterOrtogonalMm(ruang, ptsMm[0]!, ptsMm[1]!, ptsMm[2]!, ptsMm[3]!, fullMeta)
  }
  if (kind === 'angle') {
    if (ptsMm.length !== 3) return { ok: false, alasan: 'Angle needs exactly 3 points (ray A, vertex, ray B).', calibrationStatus: 'calibrated_mm' }
    return ukurSudut3dDerajat(ruang, ptsMm[0]!, ptsMm[1]!, ptsMm[2]!, fullMeta)
  }
  if (kind === 'polyline') return ukurPolylineMm(ruang, ptsMm, fullMeta)
  return ukurLuasPoligonMm2(ruang, ptsMm, fullMeta)
}

export function bandingkanPengukuranLongitudinal(
  prior: Pick<PengukuranSpasialKalibrasi, 'kind' | 'unit' | 'value' | 'calibrationStatus' | 'coordinateFrame' | 'sourceVolumeKey'>,
  current: Pick<PengukuranSpasialKalibrasi, 'kind' | 'unit' | 'value' | 'calibrationStatus' | 'coordinateFrame' | 'sourceVolumeKey'>,
  opsi: { readonly registeredExternal?: boolean } = {},
): HasilBandingLongitudinal {
  if (prior.calibrationStatus !== 'calibrated_mm' || current.calibrationStatus !== 'calibrated_mm') {
    return { ok: false, alasan: 'Uncalibrated measurements cannot be compared longitudinally.' }
  }
  if (prior.kind !== current.kind || prior.unit !== current.unit) {
    return { ok: false, alasan: 'Measurement kind and physical unit must match for longitudinal comparison.' }
  }
  if (prior.coordinateFrame !== current.coordinateFrame) {
    return { ok: false, alasan: 'Incompatible coordinate frames cannot be compared without validated registration.' }
  }
  const sameStudy = Boolean(prior.sourceVolumeKey && current.sourceVolumeKey && prior.sourceVolumeKey === current.sourceVolumeKey)
  if (!sameStudy && !opsi.registeredExternal) {
    return { ok: false, alasan: 'Different imaging studies require explicit validated spatial registration before comparison.' }
  }
  if (!Number.isFinite(prior.value) || !Number.isFinite(current.value)) {
    return { ok: false, alasan: 'Measurement values must be finite.' }
  }
  const delta = roundTo(current.value - prior.value, 2)
  const percentChange = Math.abs(prior.value) > 1e-6 ? roundTo((delta / prior.value) * 100, 1) : null
  return {
    ok: true,
    priorValue: prior.value,
    currentValue: current.value,
    delta,
    percentChange,
    unit: current.unit,
    kind: current.kind,
    registrationStatus: sameStudy ? 'same_study' : 'registered_external',
    clinicallyReviewed: false,
  }
}

export function konversiPengukuranIrisanKeSpasial(
  m: PengukuranIrisan,
  sourceVolumeKey: string | null = null,
): PengukuranSpasialKalibrasi {
  return {
    id: m.id,
    kind: 'linear',
    label: m.label,
    controlPointsMm: [m.titikAMm, m.titikBMm],
    value: m.jarakMm,
    unit: 'mm',
    precisionDigits: 2,
    calibrationStatus: 'calibrated_mm',
    coordinateFrame: m.coordinateFrame,
    processingMethod: 'euclidean_3d_patient_space_mm',
    sourceVolumeKey,
    pose: m.pose,
    slab: m.slab,
    createdAt: m.createdAt,
    revision: 1,
    clinicallyReviewed: false,
  }
}

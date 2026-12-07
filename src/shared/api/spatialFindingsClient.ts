// Lazy typed client for bidirectional Body <-> AI-EMR server-persisted 3D spatial findings.
// Supports idempotent create, single-item authorized fetch, version-aware PATCH with 409 conflict
// reporting, and fail-closed numeric normalization (zero missing->0 coercions).
import { API_BASE, backendEnabled } from '../../lib/api'
import type {
  SpatialImagingAnnotationItem,
  SpatialImagingClinicalFinding,
  SpatialImagingMeasurementItem,
  SpatialImagingPoseSnapshot,
  SpatialImagingSlabSnapshot,
} from '../../domains/body-exposure/engine/bodyDigitalTwinEmrBus'

export type SpatialApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | {
      readonly ok: false
      readonly status: number
      readonly error: string
      readonly currentVersion?: number
      readonly currentFinding?: SpatialImagingClinicalFinding
    }

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  try {
    const token = localStorage.getItem('pmd-token')
    if (token) headers.authorization = `Bearer ${token}`
  } catch {
    /* ignore restricted storage */
  }
  return headers
}

async function callSpatialApi<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH',
  body?: unknown,
  signal?: AbortSignal,
): Promise<SpatialApiResult<T>> {
  if (!backendEnabled || !API_BASE) {
    return { ok: false, status: 503, error: 'backend_not_configured' }
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15_000)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(),
      credentials: 'include',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: ctrl.signal,
    })
    const payload = await res.json().catch(() => null) as Record<string, unknown> | null
    if (res.ok && payload) {
      return { ok: true, status: res.status, data: payload as T }
    }
    const conflictFinding =
      res.status === 409 && payload?.finding && typeof payload.finding === 'object'
        ? normalizeServerFinding(payload.finding as Record<string, unknown>) ?? undefined
        : undefined
    return {
      ok: false,
      status: res.status,
      error: typeof payload?.error === 'string' ? payload.error : `http_${res.status}`,
      currentVersion: typeof payload?.currentVersion === 'number' ? payload.currentVersion : undefined,
      currentFinding: conflictFinding,
    }
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : 'network_error' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function parseFiniteTriple(raw: unknown): [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null
  const [a, b, c] = raw
  if (
    typeof a !== 'number' || !Number.isFinite(a) ||
    typeof b !== 'number' || !Number.isFinite(b) ||
    typeof c !== 'number' || !Number.isFinite(c)
  ) return null
  return [a, b, c]
}

function normalizePose(raw: unknown): SpatialImagingPoseSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (o.dasar !== 'aksial' && o.dasar !== 'koronal' && o.dasar !== 'sagital') return null
  const sudut = parseFiniteTriple(o.sudut)
  const geserMm = parseFiniteTriple(o.geserMm)
  if (!sudut || !geserMm) return null
  return { dasar: o.dasar, sudut, geserMm }
}

function normalizeSlab(raw: unknown): SpatialImagingSlabSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (o.mode !== 'tunggal' && o.mode !== 'mip' && o.mode !== 'minip' && o.mode !== 'rata') return null
  if (typeof o.tebalMm !== 'number' || !Number.isFinite(o.tebalMm) || o.tebalMm < 0) return null
  return { mode: o.mode, tebalMm: o.tebalMm }
}

function normalizeMeasurement(raw: unknown): SpatialImagingMeasurementItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const m = raw as Record<string, unknown>
  const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : null
  const label = typeof m.label === 'string' && m.label.trim() ? m.label.trim() : null
  const kind = m.kind
  const unit = m.unit
  if (
    !id || !label ||
    (kind !== 'linear' && kind !== 'orthogonal_diameter' && kind !== 'angle' && kind !== 'polyline' && kind !== 'polygon_area' && kind !== 'segmented_volume' && kind !== 'structure_distance') ||
    (unit !== 'mm' && unit !== 'deg' && unit !== 'mm2' && unit !== 'cm3') ||
    typeof m.value !== 'number' || !Number.isFinite(m.value) ||
    !Array.isArray(m.controlPointsMm)
  ) return null
  const pts: [number, number, number][] = []
  for (const pt of m.controlPointsMm) {
    const parsed = parseFiniteTriple(pt)
    if (!parsed) return null
    pts.push(parsed)
  }
  return {
    id,
    kind,
    label,
    controlPointsMm: pts,
    value: m.value,
    unit,
    secondaryValues: m.secondaryValues && typeof m.secondaryValues === 'object' && !Array.isArray(m.secondaryValues)
      ? (m.secondaryValues as SpatialImagingMeasurementItem['secondaryValues'])
      : undefined,
    precisionDigits: typeof m.precisionDigits === 'number' && Number.isInteger(m.precisionDigits) ? m.precisionDigits : 2,
    calibrationStatus: m.calibrationStatus === 'calibrated_mm' ? 'calibrated_mm' : 'uncalibrated',
    coordinateFrame: m.coordinateFrame === 'dicom_lps' ? 'dicom_lps' : 'voxel_local',
    processingMethod: typeof m.processingMethod === 'string' ? m.processingMethod : 'euclidean_3d_patient_space_mm',
    sourceVolumeKey: typeof m.sourceVolumeKey === 'string' ? m.sourceVolumeKey : null,
    pose: normalizePose(m.pose),
    slab: normalizeSlab(m.slab),
    authorId: typeof m.authorId === 'string' ? m.authorId : null,
    authorName: typeof m.authorName === 'string' ? m.authorName : null,
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
    revision: typeof m.revision === 'number' && Number.isInteger(m.revision) && m.revision > 0 ? m.revision : 1,
    clinicallyReviewed: false,
  }
}

function normalizeAnnotation(raw: unknown): SpatialImagingAnnotationItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const a = raw as Record<string, unknown>
  const id = typeof a.id === 'string' && a.id.trim() ? a.id.trim() : null
  const label = typeof a.label === 'string' && a.label.trim() ? a.label.trim() : null
  const note = typeof a.note === 'string' && a.note.trim() ? a.note.trim() : null
  const patientCoordMm = parseFiniteTriple(a.patientCoordMm)
  const voxelCoord = parseFiniteTriple(a.voxelCoord)
  if (!id || !label || !note || !patientCoordMm || !voxelCoord) return null
  return {
    id,
    label,
    note,
    patientCoordMm,
    voxelCoord,
    coordinateFrame: a.coordinateFrame === 'dicom_lps' ? 'dicom_lps' : 'voxel_local',
    authorId: typeof a.authorId === 'string' ? a.authorId : null,
    authorName: typeof a.authorName === 'string' ? a.authorName : null,
    createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
    clinicallyReviewed: false,
  }
}

function normalizeServerFinding(raw: Record<string, unknown>): SpatialImagingClinicalFinding | null {
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null
  const voxelCoord = parseFiniteTriple(raw.voxelCoord)
  const patientCoordMm = parseFiniteTriple(raw.patientCoordMm)
  const voxelCount = typeof raw.voxelCount === 'number' && Number.isFinite(raw.voxelCount) && raw.voxelCount > 0
    ? raw.voxelCount
    : null
  const meanIntensity = typeof raw.meanIntensity === 'number' && Number.isFinite(raw.meanIntensity)
    ? raw.meanIntensity
    : null
  if (!id || !voxelCoord || !patientCoordMm || voxelCount === null || meanIntensity === null) {
    return null
  }
  const rev = raw.review && typeof raw.review === 'object' ? (raw.review as Record<string, unknown>) : undefined
  const measurements = Array.isArray(raw.measurements)
    ? raw.measurements.map(normalizeMeasurement).filter((x): x is SpatialImagingMeasurementItem => x !== null)
    : []
  const annotations = Array.isArray(raw.annotations)
    ? raw.annotations.map(normalizeAnnotation).filter((x): x is SpatialImagingAnnotationItem => x !== null)
    : []
  return {
    id,
    patientId: typeof raw.patientId === 'string' ? raw.patientId : undefined,
    persistedOnServer: true,
    version: typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1,
    encounterId: typeof raw.encounterId === 'string' ? raw.encounterId : null,
    studyUid: typeof raw.studyUid === 'string' ? raw.studyUid : null,
    frameOfReferenceUid: typeof raw.frameOfReferenceUid === 'string' ? raw.frameOfReferenceUid : null,
    volumeKey: typeof raw.volumeKey === 'string' ? raw.volumeKey : null,
    anatomicalEntity: typeof raw.anatomicalEntity === 'string' ? raw.anatomicalEntity : null,
    poseIris: normalizePose(raw.poseIris),
    slab: normalizeSlab(raw.slab),
    waktuIdx: typeof raw.waktuIdx === 'number' && Number.isInteger(raw.waktuIdx) && raw.waktuIdx >= 0 ? raw.waktuIdx : undefined,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    origin: 'body-spatial-volume-engine',
    clinicallyReviewed: Boolean(raw.clinicallyReviewed),
    requiresClinicianVerification: true,
    modality: String(raw.modality ?? 'CT'),
    seriesUid: typeof raw.seriesUid === 'string' ? raw.seriesUid : null,
    volumeSha256Prefix: typeof raw.volumeSha256Prefix === 'string' ? raw.volumeSha256Prefix : null,
    coordinateFrame: raw.coordinateFrame === 'dicom_lps' ? 'dicom_lps' : 'voxel_local',
    voxelCoord,
    patientCoordMm,
    slicePlaneSummary: String(raw.slicePlaneSummary ?? ''),
    labelNama: String(raw.labelNama ?? ''),
    voxelCount,
    volumeCm3: typeof raw.volumeCm3 === 'number' && Number.isFinite(raw.volumeCm3) ? raw.volumeCm3 : null,
    crossSectionalAreaMm2: typeof raw.crossSectionalAreaMm2 === 'number' && Number.isFinite(raw.crossSectionalAreaMm2) ? raw.crossSectionalAreaMm2 : null,
    surfaceAreaMm2: typeof raw.surfaceAreaMm2 === 'number' && Number.isFinite(raw.surfaceAreaMm2) ? raw.surfaceAreaMm2 : null,
    meanIntensity,
    measurements,
    annotations,
    review: rev ? {
      reviewedAt: String(rev.reviewedAt ?? ''),
      reviewerUserId: typeof rev.reviewerUserId === 'string' ? rev.reviewerUserId : undefined,
      reviewerName: String(rev.reviewerName ?? 'Verified Clinician'),
      verdict: rev.verdict === 'amended' || rev.verdict === 'rejected' ? rev.verdict : 'verified',
      clinicianNote: String(rev.clinicianNote ?? ''),
      clinicalValidationPhase: rev.clinicalValidationPhase === 'C6_DEFERRED' ? 'C6_DEFERRED' : undefined,
    } : undefined,
  }
}

export async function saveSpatialFindingToServer(
  patientId: string,
  finding: SpatialImagingClinicalFinding,
  signal?: AbortSignal,
  idempotencyKey?: string,
): Promise<SpatialApiResult<SpatialImagingClinicalFinding>> {
  const res = await callSpatialApi<{ finding: Record<string, unknown> }>(
    '/api/clinical/spatial-findings',
    'POST',
    { ...finding, patientId, ...(idempotencyKey ? { idempotencyKey } : {}) },
    signal,
  )
  if (!res.ok) return res
  const parsed = normalizeServerFinding(res.data.finding)
  if (!parsed) return { ok: false, status: res.status, error: 'malformed_server_finding' }
  return { ok: true, status: res.status, data: parsed }
}

export async function fetchSpatialFindingById(
  findingId: string,
  signal?: AbortSignal,
): Promise<SpatialApiResult<SpatialImagingClinicalFinding>> {
  const res = await callSpatialApi<{ finding: Record<string, unknown> }>(
    `/api/clinical/spatial-findings/item/${encodeURIComponent(findingId)}`,
    'GET',
    undefined,
    signal,
  )
  if (!res.ok) return res
  const parsed = normalizeServerFinding(res.data.finding)
  if (!parsed) return { ok: false, status: res.status, error: 'malformed_server_finding' }
  return { ok: true, status: res.status, data: parsed }
}

export async function fetchSpatialFindingsFromServer(
  patientId: string,
  signal?: AbortSignal,
): Promise<SpatialApiResult<readonly SpatialImagingClinicalFinding[]>> {
  const res = await callSpatialApi<{ findings: Record<string, unknown>[] }>(
    `/api/clinical/spatial-findings/${encodeURIComponent(patientId)}`,
    'GET',
    undefined,
    signal,
  )
  if (!res.ok) return res
  const list = Array.isArray(res.data.findings)
    ? res.data.findings
        .map((item) => (item && typeof item === 'object' ? normalizeServerFinding(item) : null))
        .filter((x): x is SpatialImagingClinicalFinding => x !== null)
    : []
  return { ok: true, status: res.status, data: list }
}

export interface SpatialFindingUpdatePatch {
  readonly expectedVersion?: number
  readonly encounterId?: string | null
  readonly studyUid?: string | null
  readonly seriesUid?: string | null
  readonly frameOfReferenceUid?: string | null
  readonly volumeKey?: string | null
  readonly anatomicalEntity?: string | null
  readonly poseIris?: SpatialImagingPoseSnapshot | null
  readonly slab?: SpatialImagingSlabSnapshot | null
  readonly waktuIdx?: number
  readonly voxelCoord?: readonly [number, number, number]
  readonly patientCoordMm?: readonly [number, number, number]
  readonly slicePlaneSummary?: string
  readonly labelNama?: string
  readonly measurements?: readonly SpatialImagingMeasurementItem[]
  readonly annotations?: readonly SpatialImagingAnnotationItem[]
  readonly changeSummary?: string
}

export async function updateSpatialFindingOnServer(
  findingId: string,
  patch: SpatialFindingUpdatePatch,
  signal?: AbortSignal,
): Promise<SpatialApiResult<SpatialImagingClinicalFinding>> {
  const res = await callSpatialApi<{ finding: Record<string, unknown> }>(
    `/api/clinical/spatial-findings/${encodeURIComponent(findingId)}`,
    'PATCH',
    patch,
    signal,
  )
  if (!res.ok) return res
  const parsed = normalizeServerFinding(res.data.finding)
  if (!parsed) return { ok: false, status: res.status, error: 'malformed_server_finding' }
  return { ok: true, status: res.status, data: parsed }
}

export async function reviewSpatialFindingOnServer(
  findingId: string,
  verdict: 'verified' | 'amended' | 'rejected',
  clinicianNote: string,
  signal?: AbortSignal,
): Promise<SpatialApiResult<SpatialImagingClinicalFinding>> {
  const res = await callSpatialApi<{ finding: Record<string, unknown> }>(
    `/api/clinical/spatial-findings/${encodeURIComponent(findingId)}/review`,
    'PATCH',
    { verdict, clinicianNote },
    signal,
  )
  if (!res.ok) return res
  const parsed = normalizeServerFinding(res.data.finding)
  if (!parsed) return { ok: false, status: res.status, error: 'malformed_server_finding' }
  return { ok: true, status: res.status, data: parsed }
}

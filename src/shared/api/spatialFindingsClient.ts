// Lazy typed client for server-persisted Body -> AI-EMR 3D spatial findings.
// Placed in src/shared/api/ (outside flat src/lib/) with 0 B shared boot impact.
// Fails closed on malformed/missing numeric server fields rather than coercing missing values to zero.
import { API_BASE, backendEnabled } from '../../lib/api'
import type { SpatialImagingClinicalFinding } from '../../domains/body-exposure/engine/bodyDigitalTwinEmrBus'

export type SpatialApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: string }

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
    return {
      ok: false,
      status: res.status,
      error: typeof payload?.error === 'string' ? payload.error : `http_${res.status}`,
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
  return {
    id,
    patientId: typeof raw.patientId === 'string' ? raw.patientId : undefined,
    persistedOnServer: true,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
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
    review: rev ? {
      reviewedAt: String(rev.reviewedAt ?? ''),
      reviewerUserId: typeof rev.reviewerUserId === 'string' ? rev.reviewerUserId : undefined,
      reviewerName: String(rev.reviewerName ?? 'Verified Clinician'),
      verdict: rev.verdict === 'amended' || rev.verdict === 'rejected' ? rev.verdict : 'verified',
      clinicianNote: String(rev.clinicianNote ?? ''),
    } : undefined,
  }
}

export async function saveSpatialFindingToServer(
  patientId: string,
  finding: SpatialImagingClinicalFinding,
  signal?: AbortSignal,
): Promise<SpatialApiResult<SpatialImagingClinicalFinding>> {
  const res = await callSpatialApi<{ finding: Record<string, unknown> }>(
    '/api/clinical/spatial-findings',
    'POST',
    { ...finding, patientId },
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

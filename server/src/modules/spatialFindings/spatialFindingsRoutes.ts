/**
 * PanaceaMed OS — Persistent Clinical Spatial Findings API (Body -> AI-EMR continuity).
 * Persists volumetric 3D/MPR segmentation findings across browser reloads and server restarts
 * with strict patient isolation (anti-IDOR), server-forced unverified initial state,
 * verified-doctor-only clinical sign-off, and sanitized audit logging.
 */
import { randomUUID } from 'node:crypto'
import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { bolehAksesPasien, idPasienDicadangkan, tertautKe } from '../../domains/clinical-records/aksesKlinis.js'
import {
  addAudit,
  addSpatialFinding,
  findSpatialFindingById,
  findUserBySelfPatientId,
  getSettings,
  getTautan,
  listSpatialFindings,
  reviewSpatialFinding,
  type ServerSpatialFindingRecord,
  type User,
} from '../../store.js'

type AuthedReq = Request & { user: User }

const ALLOWED_VERDICTS = new Set(['verified', 'amended', 'rejected'])
const MAX_VOXEL_COUNT = 100_000_000

function isOwnerUser(u: User): boolean {
  return Boolean(config.ownerEmail && u.email.toLowerCase() === config.ownerEmail.toLowerCase())
}

function canAccessPatient(u: User, patientId: string): boolean {
  return bolehAksesPasien(
    u,
    patientId,
    isOwnerUser(u),
    findUserBySelfPatientId,
    (pid) => tertautKe(u, pid, getTautan()),
  )
}

function isVerifiedDoctor(u: User): boolean {
  return u.role === 'dokter' && getSettings(u.id)?.strStatus === 'verified'
}

function parseTriple(raw: unknown, integerOnly: boolean): [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null
  const out: number[] = []
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item)) return null
    if (integerOnly && (!Number.isInteger(item) || item < 0 || item > 16_384)) return null
    if (!integerOnly && Math.abs(item) > 100_000) return null
    out.push(integerOnly ? item : Number(item.toFixed(2)))
  }
  return [out[0]!, out[1]!, out[2]!]
}

function parseOptionalMetric(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 10_000_000) return { ok: false }
  return { ok: true, value: Number(raw.toFixed(3)) }
}

function cleanShortText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > maxLen) return null
  return trimmed
}

export function mountSpatialFindingRoutes(app: Express): void {
  app.post('/api/clinical/spatial-findings', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    const patientId = cleanShortText(body.patientId, 128)
    if (!patientId || idPasienDicadangkan(patientId)) {
      return res.status(400).json({ error: 'invalid_patient_id' })
    }
    if (!canAccessPatient(u, patientId)) {
      return res.status(403).json({ error: 'no_access_to_patient_record' })
    }

    const modality = cleanShortText(body.modality, 32)
    const labelNama = cleanShortText(body.labelNama, 120)
    const slicePlaneSummary = cleanShortText(body.slicePlaneSummary, 240)
    const coordinateFrame = body.coordinateFrame === 'dicom_lps' || body.coordinateFrame === 'voxel_local'
      ? body.coordinateFrame
      : null
    const voxelCoord = parseTriple(body.voxelCoord, true)
    const patientCoordMm = parseTriple(body.patientCoordMm, false)
    const voxelCount = typeof body.voxelCount === 'number' ? body.voxelCount : Number.NaN
    const meanIntensity = typeof body.meanIntensity === 'number' ? body.meanIntensity : Number.NaN
    const volumeCm3 = parseOptionalMetric(body.volumeCm3)
    const crossSectionalAreaMm2 = parseOptionalMetric(body.crossSectionalAreaMm2)
    const surfaceAreaMm2 = parseOptionalMetric(body.surfaceAreaMm2)

    if (
      !modality ||
      !labelNama ||
      !slicePlaneSummary ||
      !coordinateFrame ||
      !voxelCoord ||
      !patientCoordMm ||
      !Number.isInteger(voxelCount) ||
      voxelCount <= 0 ||
      voxelCount > MAX_VOXEL_COUNT ||
      !Number.isFinite(meanIntensity) ||
      Math.abs(meanIntensity) > 1_000_000 ||
      !volumeCm3.ok ||
      !crossSectionalAreaMm2.ok ||
      !surfaceAreaMm2.ok
    ) {
      return res.status(400).json({ error: 'invalid_spatial_finding_payload' })
    }

    const seriesUid = typeof body.seriesUid === 'string' && body.seriesUid.trim()
      ? body.seriesUid.trim().slice(0, 128)
      : null
    const volumeSha256Prefix = typeof body.volumeSha256Prefix === 'string' && body.volumeSha256Prefix.trim()
      ? body.volumeSha256Prefix.trim().slice(0, 64)
      : null

    // Initial state is ALWAYS unverified regardless of client payload.
    const record: ServerSpatialFindingRecord = {
      id: `spf_${randomUUID()}`,
      patientId,
      createdAt: new Date().toISOString(),
      createdByUserId: u.id,
      createdByRole: u.role,
      origin: 'body-spatial-volume-engine',
      clinicallyReviewed: false,
      requiresClinicianVerification: true,
      modality,
      seriesUid,
      volumeSha256Prefix,
      coordinateFrame,
      voxelCoord,
      patientCoordMm,
      slicePlaneSummary,
      labelNama,
      voxelCount,
      volumeCm3: volumeCm3.value,
      crossSectionalAreaMm2: crossSectionalAreaMm2.value,
      surfaceAreaMm2: surfaceAreaMm2.value,
      meanIntensity: Number(meanIntensity.toFixed(2)),
    }

    const saved = addSpatialFinding(record)
    addAudit(u, 'clinical.spatial_finding.create', saved.id)
    return res.status(201).json({ finding: saved })
  })

  app.get('/api/clinical/spatial-findings/:patientId', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const patientId = cleanShortText(req.params.patientId, 128)
    if (!patientId || idPasienDicadangkan(patientId)) {
      return res.status(400).json({ error: 'invalid_patient_id' })
    }
    if (!canAccessPatient(u, patientId)) {
      return res.status(403).json({ error: 'no_access_to_patient_record' })
    }
    const findings = listSpatialFindings(patientId)
    addAudit(u, 'clinical.spatial_finding.read', patientId)
    return res.json({ patientId, findings })
  })

  app.patch('/api/clinical/spatial-findings/:id/review', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!isVerifiedDoctor(u)) {
      return res.status(403).json({ error: 'verified_doctor_required' })
    }
    const id = cleanShortText(req.params.id, 128)
    if (!id) return res.status(400).json({ error: 'invalid_finding_id' })

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    const verdictRaw = typeof body.verdict === 'string' ? body.verdict.trim() : ''
    if (!ALLOWED_VERDICTS.has(verdictRaw)) {
      return res.status(400).json({ error: 'invalid_review_verdict' })
    }
    const clinicianNote = typeof body.clinicianNote === 'string' ? body.clinicianNote.trim().slice(0, 600) : ''
    if (verdictRaw === 'amended' && !clinicianNote) {
      return res.status(400).json({ error: 'amendment_note_required' })
    }

    const existing = findSpatialFindingById(id)
    if (!existing) return res.status(404).json({ error: 'spatial_finding_not_found' })

    const updated = reviewSpatialFinding(id, {
      reviewedAt: new Date().toISOString(),
      reviewerUserId: u.id,
      reviewerName: u.name,
      reviewerEmail: u.email,
      verdict: verdictRaw as 'verified' | 'amended' | 'rejected',
      clinicianNote,
    })
    if (!updated) return res.status(404).json({ error: 'spatial_finding_not_found' })

    addAudit(u, 'clinical.spatial_finding.review', updated.id)
    return res.json({ finding: updated })
  })
}

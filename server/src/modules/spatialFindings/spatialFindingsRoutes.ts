/**
 * PanaceaMed OS — Persistent Clinical Spatial Findings API (Bidirectional Body <-> AI-EMR).
 * Supports idempotent creation, patient-scoped authorized single-item retrieval, version-aware
 * optimistic-locking updates (409 conflict on stale version), calibrated measurement & annotation
 * attachment, verified-doctor provenance review, and sanitized audit logging.
 * Preserves Owner Phase Policy: clinicallyReviewed remains false (C6 validation deferred).
 */
import { randomUUID } from 'node:crypto'
import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { bolehAksesPasien, idPasienDicadangkan, tertautKe } from '../../domains/clinical-records/aksesKlinis.js'
import { temuanBolehDilihatPasien } from '../../domains/clinical-records/drafUntukPasien.js'
import {
  addAudit,
  addSpatialFinding,
  dalamTimPerawatan,
  findSpatialFindingById,
  findSpatialFindingByIdempotencyKey,
  findUserBySelfPatientId,
  getSettings,
  getTautan,
  listSpatialFindings,
  reviewSpatialFinding,
  updateSpatialFinding,
  type ServerSpatialAnnotationRecord,
  type ServerSpatialFindingRecord,
  type ServerSpatialMeasurementRecord,
  type ServerSpatialPoseIris,
  type ServerSpatialSlab,
  type User,
} from '../../store.js'

type AuthedReq = Request & { user: User }

const ALLOWED_VERDICTS = new Set(['verified', 'amended', 'rejected'])
const ALLOWED_BASES = new Set(['aksial', 'koronal', 'sagital'])
const ALLOWED_SLAB_MODES = new Set(['tunggal', 'mip', 'minip', 'rata'])
const ALLOWED_MEAS_KINDS = new Set([
  'linear', 'orthogonal_diameter', 'angle', 'polyline', 'polygon_area', 'segmented_volume', 'structure_distance',
])
const ALLOWED_UNITS = new Set(['mm', 'deg', 'mm2', 'cm3'])
const MAX_VOXEL_COUNT = 100_000_000
const MAX_MEASUREMENTS = 64
const MAX_ANNOTATIONS = 64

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
    (pid) => dalamTimPerawatan(pid, u.id),
  )
}

/** Pembaca lewat rekam diri/tautan hanya melihat temuannya sendiri atau yang sudah ditinjau klinisi. */
function canSeeFinding(u: User, f: ServerSpatialFindingRecord): boolean {
  const asClinician = isOwnerUser(u) || u.role === 'owner' || (u.role === 'dokter' && dalamTimPerawatan(f.patientId, u.id))
  return asClinician || temuanBolehDilihatPasien(f, u.id)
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
    out.push(integerOnly ? item : Number(item.toFixed(3)))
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

function cleanOptionalText(raw: unknown, maxLen: number): string | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed ? trimmed.slice(0, maxLen) : null
}

function parsePoseIris(raw: unknown): { ok: true; value: ServerSpatialPoseIris | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false }
  const o = raw as Record<string, unknown>
  if (typeof o.dasar !== 'string' || !ALLOWED_BASES.has(o.dasar)) return { ok: false }
  const sudut = parseTriple(o.sudut, false)
  const geserMm = parseTriple(o.geserMm, false)
  if (!sudut || !geserMm) return { ok: false }
  return { ok: true, value: { dasar: o.dasar as ServerSpatialPoseIris['dasar'], sudut, geserMm } }
}

function parseSlab(raw: unknown): { ok: true; value: ServerSpatialSlab | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false }
  const o = raw as Record<string, unknown>
  if (typeof o.mode !== 'string' || !ALLOWED_SLAB_MODES.has(o.mode)) return { ok: false }
  if (typeof o.tebalMm !== 'number' || !Number.isFinite(o.tebalMm) || o.tebalMm < 0 || o.tebalMm > 200) return { ok: false }
  return { ok: true, value: { mode: o.mode as ServerSpatialSlab['mode'], tebalMm: Number(o.tebalMm.toFixed(2)) } }
}

function parseMeasurements(
  raw: unknown,
  actor: User,
): { ok: true; value: ServerSpatialMeasurementRecord[] } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: [] }
  if (!Array.isArray(raw) || raw.length > MAX_MEASUREMENTS) return { ok: false }
  const out: ServerSpatialMeasurementRecord[] = []
  const seenIds = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false }
    const m = item as Record<string, unknown>
    const id = cleanShortText(m.id, 96)
    const kind = typeof m.kind === 'string' && ALLOWED_MEAS_KINDS.has(m.kind) ? m.kind : null
    const label = cleanShortText(m.label, 120)
    const unit = typeof m.unit === 'string' && ALLOWED_UNITS.has(m.unit) ? m.unit : null
    const frame = m.coordinateFrame === 'dicom_lps' || m.coordinateFrame === 'voxel_local' ? m.coordinateFrame : null
    const cal = m.calibrationStatus === 'calibrated_mm' || m.calibrationStatus === 'uncalibrated' ? m.calibrationStatus : null
    const method = cleanShortText(m.processingMethod, 96)
    if (!id || seenIds.has(id) || !kind || !label || !unit || !frame || !cal || !method) return { ok: false }
    if (typeof m.value !== 'number' || !Number.isFinite(m.value) || m.value < 0 || m.value > 10_000_000) return { ok: false }
    if (!Array.isArray(m.controlPointsMm) || m.controlPointsMm.length < 1 || m.controlPointsMm.length > 128) return { ok: false }
    const pts: [number, number, number][] = []
    for (const pt of m.controlPointsMm) {
      const parsed = parseTriple(pt, false)
      if (!parsed) return { ok: false }
      pts.push(parsed)
    }
    const pose = parsePoseIris(m.pose)
    const slab = parseSlab(m.slab)
    if (!pose.ok || !slab.ok) return { ok: false }
    seenIds.add(id)
    out.push({
      id,
      kind: kind as ServerSpatialMeasurementRecord['kind'],
      label,
      controlPointsMm: pts,
      value: Number(m.value.toFixed(3)),
      unit: unit as ServerSpatialMeasurementRecord['unit'],
      secondaryValues: m.secondaryValues && typeof m.secondaryValues === 'object' && !Array.isArray(m.secondaryValues)
        ? (m.secondaryValues as Record<string, unknown>)
        : undefined,
      precisionDigits: typeof m.precisionDigits === 'number' && Number.isInteger(m.precisionDigits) && m.precisionDigits >= 0 && m.precisionDigits <= 4 ? m.precisionDigits : 2,
      calibrationStatus: cal,
      coordinateFrame: frame,
      processingMethod: method,
      sourceVolumeKey: cleanOptionalText(m.sourceVolumeKey, 128),
      pose: pose.value,
      slab: slab.value,
      authorId: cleanOptionalText(m.authorId, 96) ?? actor.id,
      authorName: cleanOptionalText(m.authorName, 120) ?? actor.name,
      createdAt: cleanShortText(m.createdAt, 64) ?? new Date().toISOString(),
      revision: typeof m.revision === 'number' && Number.isInteger(m.revision) && m.revision > 0 ? m.revision : 1,
      clinicallyReviewed: false,
    })
  }
  return { ok: true, value: out }
}

function parseAnnotations(
  raw: unknown,
  actor: User,
): { ok: true; value: ServerSpatialAnnotationRecord[] } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: [] }
  if (!Array.isArray(raw) || raw.length > MAX_ANNOTATIONS) return { ok: false }
  const out: ServerSpatialAnnotationRecord[] = []
  const seenIds = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false }
    const a = item as Record<string, unknown>
    const id = cleanShortText(a.id, 96)
    const label = cleanShortText(a.label, 120)
    const note = cleanShortText(a.note, 500)
    const frame = a.coordinateFrame === 'dicom_lps' || a.coordinateFrame === 'voxel_local' ? a.coordinateFrame : null
    const patientCoordMm = parseTriple(a.patientCoordMm, false)
    const voxelCoord = parseTriple(a.voxelCoord, true)
    if (!id || seenIds.has(id) || !label || !note || !frame || !patientCoordMm || !voxelCoord) return { ok: false }
    seenIds.add(id)
    out.push({
      id,
      label,
      note,
      patientCoordMm,
      voxelCoord,
      coordinateFrame: frame,
      authorId: cleanOptionalText(a.authorId, 96) ?? actor.id,
      authorName: cleanOptionalText(a.authorName, 120) ?? actor.name,
      createdAt: cleanShortText(a.createdAt, 64) ?? new Date().toISOString(),
      clinicallyReviewed: false,
    })
  }
  return { ok: true, value: out }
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

    const idempotencyKey = cleanOptionalText(body.idempotencyKey, 128)
    if (idempotencyKey) {
      const replay = findSpatialFindingByIdempotencyKey(patientId, idempotencyKey)
      if (replay && canSeeFinding(u, replay)) {
        return res.status(200).json({ finding: replay, idempotentReplay: true })
      }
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
    const poseIris = parsePoseIris(body.poseIris)
    const slab = parseSlab(body.slab)
    const measurements = parseMeasurements(body.measurements, u)
    const annotations = parseAnnotations(body.annotations, u)
    const waktuIdx = body.waktuIdx === undefined || body.waktuIdx === null
      ? 0
      : (typeof body.waktuIdx === 'number' && Number.isInteger(body.waktuIdx) && body.waktuIdx >= 0 && body.waktuIdx <= 128 ? body.waktuIdx : -1)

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
      !surfaceAreaMm2.ok ||
      !poseIris.ok ||
      !slab.ok ||
      !measurements.ok ||
      !annotations.ok ||
      waktuIdx < 0
    ) {
      return res.status(400).json({ error: 'invalid_spatial_finding_payload' })
    }

    const nowIso = new Date().toISOString()
    const record: ServerSpatialFindingRecord = {
      id: `spf_${randomUUID()}`,
      patientId,
      version: 1,
      idempotencyKey,
      encounterId: cleanOptionalText(body.encounterId, 128),
      studyUid: cleanOptionalText(body.studyUid, 128),
      frameOfReferenceUid: cleanOptionalText(body.frameOfReferenceUid, 128),
      volumeKey: cleanOptionalText(body.volumeKey, 128),
      anatomicalEntity: cleanOptionalText(body.anatomicalEntity, 120),
      poseIris: poseIris.value,
      slab: slab.value,
      waktuIdx,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdByUserId: u.id,
      createdByRole: u.role,
      origin: 'body-spatial-volume-engine',
      clinicallyReviewed: false,
      requiresClinicianVerification: true,
      modality,
      seriesUid: cleanOptionalText(body.seriesUid, 128),
      volumeSha256Prefix: cleanOptionalText(body.volumeSha256Prefix, 64),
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
      measurements: measurements.value,
      annotations: annotations.value,
      revisionHistory: [{
        version: 1,
        updatedAt: nowIso,
        authorUserId: u.id,
        authorName: u.name,
        authorRole: u.role,
        summary: 'initial_spatial_finding',
      }],
    }

    const saved = addSpatialFinding(record)
    addAudit(u, 'clinical.spatial_finding.create', saved.id)
    return res.status(201).json({ finding: saved })
  })

  // Must be registered before /:patientId so /item/:id matches unambiguously.
  app.get('/api/clinical/spatial-findings/item/:id', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const id = cleanShortText(req.params.id, 128)
    if (!id) return res.status(400).json({ error: 'invalid_finding_id' })
    const existing = findSpatialFindingById(id)
    if (!existing) return res.status(404).json({ error: 'spatial_finding_not_found' })
    if (!canAccessPatient(u, existing.patientId)) {
      return res.status(403).json({ error: 'no_access_to_patient_record' })
    }
    if (!canSeeFinding(u, existing)) return res.status(404).json({ error: 'spatial_finding_not_found' })
    addAudit(u, 'clinical.spatial_finding.read_item', existing.id)
    return res.json({ finding: existing })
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
    const all = listSpatialFindings(patientId)
    const findings = all.filter((f) => canSeeFinding(u, f))
    addAudit(u, 'clinical.spatial_finding.read', patientId)
    return res.json({ patientId, findings, ...(findings.length < all.length ? { awaitingClinicianReview: all.length - findings.length } : {}) })
  })

  app.patch('/api/clinical/spatial-findings/:id', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const id = cleanShortText(req.params.id, 128)
    if (!id) return res.status(400).json({ error: 'invalid_finding_id' })
    const existing = findSpatialFindingById(id)
    if (!existing) return res.status(404).json({ error: 'spatial_finding_not_found' })
    if (!canAccessPatient(u, existing.patientId)) {
      return res.status(403).json({ error: 'no_access_to_patient_record' })
    }
    if (!canSeeFinding(u, existing)) return res.status(404).json({ error: 'spatial_finding_not_found' })

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    let expectedVersion: number | null = null
    if (body.expectedVersion !== undefined && body.expectedVersion !== null) {
      if (typeof body.expectedVersion !== 'number' || !Number.isInteger(body.expectedVersion) || body.expectedVersion <= 0) {
        return res.status(400).json({ error: 'invalid_expected_version' })
      }
      expectedVersion = body.expectedVersion
    }

    const poseIris = body.poseIris !== undefined ? parsePoseIris(body.poseIris) : { ok: true as const, value: existing.poseIris ?? null }
    const slab = body.slab !== undefined ? parseSlab(body.slab) : { ok: true as const, value: existing.slab ?? null }
    const voxelCoord = body.voxelCoord !== undefined ? parseTriple(body.voxelCoord, true) : existing.voxelCoord
    const patientCoordMm = body.patientCoordMm !== undefined ? parseTriple(body.patientCoordMm, false) : existing.patientCoordMm
    const measurements = body.measurements !== undefined
      ? parseMeasurements(body.measurements, u)
      : { ok: true as const, value: existing.measurements ?? [] }
    const annotations = body.annotations !== undefined
      ? parseAnnotations(body.annotations, u)
      : { ok: true as const, value: existing.annotations ?? [] }
    const waktuIdx = body.waktuIdx === undefined
      ? (existing.waktuIdx ?? 0)
      : (typeof body.waktuIdx === 'number' && Number.isInteger(body.waktuIdx) && body.waktuIdx >= 0 && body.waktuIdx <= 128 ? body.waktuIdx : -1)

    if (!poseIris.ok || !slab.ok || !voxelCoord || !patientCoordMm || !measurements.ok || !annotations.ok || waktuIdx < 0) {
      return res.status(400).json({ error: 'invalid_spatial_finding_update' })
    }

    const nextSliceSummary = body.slicePlaneSummary !== undefined
      ? cleanShortText(body.slicePlaneSummary, 240)
      : existing.slicePlaneSummary
    const nextLabel = body.labelNama !== undefined
      ? cleanShortText(body.labelNama, 120)
      : existing.labelNama
    if (!nextSliceSummary || !nextLabel) {
      return res.status(400).json({ error: 'invalid_spatial_finding_update' })
    }

    const nowIso = new Date().toISOString()
    const result = updateSpatialFinding(
      id,
      expectedVersion,
      (cur) => ({
        ...cur,
        encounterId: body.encounterId !== undefined ? cleanOptionalText(body.encounterId, 128) : (cur.encounterId ?? null),
        studyUid: body.studyUid !== undefined ? cleanOptionalText(body.studyUid, 128) : (cur.studyUid ?? null),
        seriesUid: body.seriesUid !== undefined ? cleanOptionalText(body.seriesUid, 128) : cur.seriesUid,
        frameOfReferenceUid: body.frameOfReferenceUid !== undefined ? cleanOptionalText(body.frameOfReferenceUid, 128) : (cur.frameOfReferenceUid ?? null),
        volumeKey: body.volumeKey !== undefined ? cleanOptionalText(body.volumeKey, 128) : (cur.volumeKey ?? null),
        anatomicalEntity: body.anatomicalEntity !== undefined ? cleanOptionalText(body.anatomicalEntity, 120) : (cur.anatomicalEntity ?? null),
        poseIris: poseIris.value,
        slab: slab.value,
        waktuIdx,
        voxelCoord,
        patientCoordMm,
        slicePlaneSummary: nextSliceSummary,
        labelNama: nextLabel,
        measurements: measurements.value,
        annotations: annotations.value,
      }),
      {
        updatedAt: nowIso,
        authorUserId: u.id,
        authorName: u.name,
        authorRole: u.role,
        summary: cleanOptionalText(body.changeSummary, 96) ?? 'spatial_context_and_measurements_updated',
      },
    )

    if (!result.ok) {
      if (result.reason === 'version_conflict') {
        return res.status(409).json({
          error: 'version_conflict',
          currentVersion: result.current.version ?? 1,
          finding: result.current,
        })
      }
      return res.status(404).json({ error: 'spatial_finding_not_found' })
    }

    addAudit(u, 'clinical.spatial_finding.update', result.finding.id)
    return res.json({ finding: result.finding })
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
    if (!canAccessPatient(u, existing.patientId)) {
      return res.status(403).json({ error: 'no_access_to_patient_record' })
    }

    const updated = reviewSpatialFinding(id, {
      reviewedAt: new Date().toISOString(),
      reviewerUserId: u.id,
      reviewerName: u.name,
      reviewerEmail: u.email,
      verdict: verdictRaw as 'verified' | 'amended' | 'rejected',
      clinicianNote,
      clinicalValidationPhase: 'C6_DEFERRED',
    })
    if (!updated) return res.status(404).json({ error: 'spatial_finding_not_found' })

    addAudit(u, 'clinical.spatial_finding.review', updated.id)
    return res.json({ finding: updated })
  })
}

import { randomUUID } from 'node:crypto'
import type { Express, Request, Response } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import {
  aksesDaruratBerlaku,
  aksesSeluruhPasien,
  bolehAksesPasien,
  idPasienDicadangkan,
  idPasienDiri,
  tertautKe,
} from '../../domains/clinical-records/aksesKlinis.js'
import { isConfiguredOwner } from '../../domains/identity/accessControl.js'
import {
  addAudit,
  CARE_TEAM_ROLES,
  dalamTimPerawatan,
  findUserBySelfPatientId,
  getClinical,
  getOrchestrationSnapshot,
  getSettings,
  getTautan,
  riwayatAksesDarurat,
  saveOrchestrationSnapshot,
  type User,
} from '../../store.js'
import { decideSurgery } from '../clinicalSafety/domain/actionPolicy.js'
import type { ActionDecision, SurgeryFacts } from '../clinicalSafety/domain/actionPolicy.js'
import { authorityStatus, createGrant } from '../clinicalSafety/domain/clinicalAuthority.js'
import type { AuthorityKind, AuthorityStatus } from '../clinicalSafety/domain/clinicalAuthority.js'
import {
  AtomicBookingManager,
  DepartmentQueueManager,
  type AppointmentState,
  type AtomicBookingSnapshot,
  type DepartmentQueueSnapshot,
  type QueueDepartment,
  type ServiceCategory,
} from './bookingQueueEngine.js'
import { cleanAllergies, parseAllergyStatement } from './medicationAllergyCheck.js'
import {
  InterdepartmentalWorkflowManager,
  PublishingVerifierManager,
  SurgerySchedulerManager,
  type ClinicalDepartment,
  type HandoverState,
  type InterdepartmentalWorkflowSnapshot,
  type ManuscriptRecord,
  type OrderStep,
  type OrderType,
  type PublishingVerifierSnapshot,
  type SurgerySchedulerSnapshot,
  type WhoChecklistStage,
} from './workflowSurgeryPublishingEngine.js'

type AuthedReq = Request & { user: User }

// Note: 'admin' is intentionally excluded from clinical staff roles to prevent privilege escalation.
const CLINICAL_STAFF_ROLES = new Set(['dokter', 'perawat', 'lab'])
const VERIFIER_ROLES = new Set(['verifikator', 'dokter'])

interface OrchestrationSnapshotEnvelope {
  booking?: Partial<AtomicBookingSnapshot>
  queues?: Partial<DepartmentQueueSnapshot>
  workflow?: Partial<InterdepartmentalWorkflowSnapshot>
  surgery?: Partial<SurgerySchedulerSnapshot>
  publishing?: Partial<PublishingVerifierSnapshot>
}

function isOwnerUser(u: User): boolean {
  return isConfiguredOwner(u, config.ownerEmail) || u.role === 'owner'
}

function careTeamCandidateIds(patientId: string): string[] {
  const canonicalUid = patientId.startsWith('self-u-') ? patientId.slice('self-u-'.length).trim() : patientId
  const candidates = new Set<string>([patientId, idPasienDiri(patientId)])
  if (canonicalUid) candidates.add(canonicalUid)
  const tautan = getTautan()
  if (Object.prototype.hasOwnProperty.call(tautan, patientId)) {
    const linkedUid = tautan[patientId]?.userId?.trim()
    if (linkedUid) {
      candidates.add(linkedUid)
      candidates.add(idPasienDiri(linkedUid))
    }
  }
  for (const [practicePid, row] of Object.entries(tautan)) {
    if (practicePid && (row?.userId === patientId || (canonicalUid && row?.userId === canonicalUid))) {
      candidates.add(practicePid)
    }
  }
  return [...candidates].filter((id) => Boolean(id) && !idPasienDicadangkan(id))
}

/**
 * Canonical care-team authorization helper for orchestration and visit routes.
 * Reuses aksesKlinis + store care-team assignments; fails closed on unknown/reserved IDs.
 */
export function canAccessCareTeamPatient(u: User, rawPatientId: string, now: Date = new Date()): boolean {
  const patientId = rawPatientId.trim()
  if (!patientId || idPasienDicadangkan(patientId)) return false
  if (aksesSeluruhPasien(u, isOwnerUser(u))) return true
  if (patientId === u.id) return true
  if (bolehAksesPasien(u, patientId, false, findUserBySelfPatientId, (pid) => tertautKe(u, pid, getTautan()))) {
    return true
  }
  if (!CARE_TEAM_ROLES.includes(u.role)) return false
  const candidates = careTeamCandidateIds(patientId)
  if (candidates.some((candidateId) => dalamTimPerawatan(candidateId, u.id))) return true
  if (u.role !== 'dokter') return false
  const grants = riwayatAksesDarurat()
  return candidates.some((candidateId) => aksesDaruratBerlaku(grants, candidateId, u.id, now))
}

/** Allergies on every record this patient has here (own account and linked practice record). */
function recordedAllergies(patientId: string): string[] {
  const ids = new Set(careTeamCandidateIds(patientId))
  return cleanAllergies(
    getClinical().patients.flatMap((p) => (ids.has(String(p?.id ?? '')) ? cleanAllergies(p.allergies) : [])),
  )
}

function denyCareTeam(u: User, res: Response, action: string) {
  // Never pass request identifiers or clinical payloads into the denial audit detail.
  addAudit(u, action)
  return res.status(403).json({ error: 'no access to this patient record' })
}

function isVerifiedStrProfessional(u: User): boolean {
  return (u.role === 'dokter' || u.role === 'verifikator') && getSettings(u.id)?.strStatus === 'verified'
}

export function createOrchestrationRuntime() {
  return {
    booking: new AtomicBookingManager(),
    queues: new DepartmentQueueManager(),
    workflow: new InterdepartmentalWorkflowManager(),
    surgery: new SurgerySchedulerManager(),
    publishing: new PublishingVerifierManager(),
  }
}

export interface OrchestrationDeps {
  /** Mencatat kejadian keselamatan atas nama klinisi `u`; null bila klinisi itu tidak merawat pasiennya. */
  recordAuthorityOverride: (u: User, patientIds: string[], m: { procedure: string; reasons: readonly string[]; rationale: string }) => { eventId: string } | null
}

/** CLINICAL_PRIVILEGE_ENFORCEMENT=off mengubah penolakan menjadi laporan; yang belum terverifikasi tetap tertulis. */
const enforceAuthority = () => process.env.CLINICAL_PRIVILEGE_ENFORCEMENT !== 'off'

export function mountOrchestrationRoutes(app: Express, deps: OrchestrationDeps) {
  const rt = createOrchestrationRuntime()
  let hydrated = false

  // initStore() runs after route mounting in index.ts, so hydrate lazily on first request.
  const ensureRt = () => {
    if (!hydrated) {
      const snap = getOrchestrationSnapshot() as OrchestrationSnapshotEnvelope | undefined
      if (snap) {
        rt.booking.hydrateSnapshot(snap.booking)
        rt.queues.hydrateSnapshot(snap.queues)
        rt.workflow.hydrateSnapshot(snap.workflow)
        rt.surgery.hydrateSnapshot(snap.surgery)
        rt.publishing.hydrateSnapshot(snap.publishing)
      }
      hydrated = true
    }
    return rt
  }

  const persistRt = () => {
    saveOrchestrationSnapshot({
      booking: rt.booking.exportSnapshot(),
      queues: rt.queues.exportSnapshot(),
      workflow: rt.workflow.exportSnapshot(),
      surgery: rt.surgery.exportSnapshot(),
      publishing: rt.publishing.exportSnapshot(),
    })
  }

  app.get('/api/orchestration/providers', requireAuth, (req, res) => {
    const r = ensureRt()
    const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
    const verifiedOnly = req.query.verifiedOnly === 'true'
    res.json({ providers: r.booking.listProviders({ organizationId: orgId, verifiedOnly }) })
  })

  app.post('/api/orchestration/providers', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!isOwnerUser(u)) return res.status(403).json({ error: 'owner_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const providerId = String(b.providerId ?? '').trim()
    const name = String(b.name ?? '').trim()
    const specialty = String(b.specialty ?? '').trim()
    if (!providerId || !name || !specialty) return res.status(400).json({ error: 'provider_fields_required' })
    const verified = b.verificationStatus === 'str_sip_verified'
    const profile = {
      providerId,
      organizationId: String(b.organizationId ?? 'default'),
      name,
      specialty,
      subspecialty: typeof b.subspecialty === 'string' ? b.subspecialty : undefined,
      verificationStatus: verified ? ('str_sip_verified' as const) : ('unverified_directory' as const),
      strVerified: verified && Boolean(b.strVerified),
      sipActiveAtFacility: verified && Boolean(b.sipActiveAtFacility),
      modalities: Array.isArray(b.modalities)
        ? b.modalities.filter((m): m is 'in_person' | 'teleconsultation' => m === 'in_person' || m === 'teleconsultation')
        : (['in_person'] as const),
      authorizedFeeIdr: typeof b.authorizedFeeIdr === 'number' && Number.isFinite(b.authorizedFeeIdr) ? b.authorizedFeeIdr : null,
      feeAuthorized: Boolean(b.feeAuthorized),
    }
    ensureRt().booking.registerProvider(profile)
    persistRt()
    addAudit(u, 'orchestration.provider_registered', providerId)
    return res.status(201).json({ provider: profile })
  })

  app.get('/api/orchestration/slots', requireAuth, (req, res) => {
    const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
    res.json({ slots: ensureRt().booking.listSlots(orgId) })
  })

  app.post('/api/orchestration/slots', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role) && !isOwnerUser(u)) {
      return res.status(403).json({ error: 'clinical_staff_required' })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const slotId = String(b.slotId ?? '').trim()
    const providerId = String(b.providerId ?? '').trim()
    if (!slotId || !providerId) return res.status(400).json({ error: 'slot_fields_required' })
    const slot = {
      slotId,
      organizationId: String(b.organizationId ?? 'default'),
      providerId,
      serviceCategory: String(b.serviceCategory ?? 'gp_consultation') as ServiceCategory,
      startsAtIso: String(b.startsAtIso ?? ''),
      endsAtIso: String(b.endsAtIso ?? ''),
      capacity: typeof b.capacity === 'number' && Number.isFinite(b.capacity) ? Math.max(1, Math.floor(b.capacity)) : 1,
    }
    ensureRt().booking.registerSlot(slot)
    persistRt()
    addAudit(u, 'orchestration.slot_registered', slotId)
    return res.status(201).json({ slot })
  })

  app.post('/api/orchestration/slots/reserve', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const body = (req.body ?? {}) as { slotId?: string; idempotencyKey?: string; isEmergency?: boolean }
    const r = ensureRt().booking.reserveSlotAtomically({
      slotId: String(body.slotId ?? ''),
      patientUserId: u.id,
      idempotencyKey: String(body.idempotencyKey ?? ''),
      isEmergency: Boolean(body.isEmergency),
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.slot_reserved', r.data.appointmentId)
    return res.status(r.idempotentReplay ? 200 : 201).json({ appointment: r.data, idempotentReplay: Boolean(r.idempotentReplay) })
  })

  app.post('/api/orchestration/appointments/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    const appt = runtime.booking.getAppointment(req.params.id)
    if (!appt) return res.status(404).json({ error: 'appointment_not_found' })
    const isStaff = CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)
    if (appt.patientUserId !== u.id && !isStaff) {
      return res.status(403).json({ error: 'appointment_access_denied' })
    }
    if (isStaff && !canAccessCareTeamPatient(u, appt.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.appointment_care_team_denied')
    }
    const nextState = String(req.body?.nextState ?? '') as AppointmentState
    if ((nextState === 'IN_SERVICE' || nextState === 'COMPLETED') && !isStaff) {
      return res.status(403).json({ error: 'clinical_staff_required' })
    }
    const r = runtime.booking.transitionAppointment({
      appointmentId: appt.appointmentId,
      nextState,
      actorUserId: u.id,
      nowMs: Date.now(),
      paymentVerified: isStaff && typeof req.body?.paymentVerified === 'boolean' ? req.body.paymentVerified : undefined,
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.appointment_${nextState}`, appt.appointmentId)
    return res.json({ appointment: r.data })
  })

  app.get('/api/orchestration/queues/:department', requireAuth, (req, res) => {
    const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : 'default'
    const dept = req.params.department as QueueDepartment
    res.json({ board: ensureRt().queues.getPublicDisplay(orgId, dept, Date.now()) })
  })

  app.post('/api/orchestration/queues/:department/checkin', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const isStaff = CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)
    const b = (req.body ?? {}) as Record<string, unknown>
    const targetPatientId = isStaff && typeof b.patientUserId === 'string' && b.patientUserId.trim()
      ? b.patientUserId.trim()
      : u.id
    if (targetPatientId !== u.id && !canAccessCareTeamPatient(u, targetPatientId)) {
      return denyCareTeam(u, res, 'orchestration.queue_checkin_care_team_denied')
    }
    const esiRaw = Number(b.esiLevel)
    const esiLevel: 1 | 2 | 3 | 4 | 5 = isStaff && [1, 2, 3, 4, 5].includes(esiRaw) ? (esiRaw as 1 | 2 | 3 | 4 | 5) : 4
    const ticket = ensureRt().queues.enqueue({
      organizationId: String(b.organizationId ?? 'default'),
      department: req.params.department as QueueDepartment,
      patientUserId: targetPatientId,
      appointmentId: typeof b.appointmentId === 'string' ? b.appointmentId : undefined,
      esiLevel,
      nowMs: Date.now(),
    })
    persistRt()
    addAudit(u, 'orchestration.queue_checkin', ticket.ticketCode)
    return res.status(201).json({ ticket })
  })

  app.post('/api/orchestration/queues/:department/staff-action', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const body = (req.body ?? {}) as Record<string, unknown>
    const rawAction = String(body.action ?? 'call_next')
    const normalizedAction = (rawAction === 'complete' ? 'complete_service' : rawAction) as Parameters<DepartmentQueueManager['staffAction']>[0]['action']
    const r = ensureRt().queues.staffAction({
      organizationId: String(body.organizationId ?? 'default'),
      department: req.params.department as QueueDepartment,
      action: normalizedAction,
      ticketId: typeof body.ticketId === 'string' ? body.ticketId : undefined,
      targetDepartment: typeof body.targetDepartment === 'string' ? (body.targetDepartment as QueueDepartment) : undefined,
      counterLabel: typeof body.counterLabel === 'string' ? body.counterLabel : undefined,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.queue_${String(body.action ?? 'action')}`, r.data.ticketCode)
    return res.json({ ticket: r.data })
  })

  app.get('/api/orchestration/orders', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)) {
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId.trim() : ''
      if (patientId) {
        if (!canAccessCareTeamPatient(u, patientId)) {
          return denyCareTeam(u, res, 'orchestration.orders_read_care_team_denied')
        }
        return res.json({ orders: runtime.workflow.listPatientTasks(patientId) })
      }
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : 'default'
      // Without a department the list covers all of them: a prescription must not vanish because it went to the pharmacy.
      const dept = typeof req.query.department === 'string' ? (req.query.department as ClinicalDepartment) : undefined
      return res.json({
        orders: runtime.workflow.listDepartmentWorklist(orgId, dept).filter((t) => canAccessCareTeamPatient(u, t.patientUserId)),
      })
    }
    return res.json({ orders: runtime.workflow.listPatientTasks(u.id) })
  })

  app.post('/api/orchestration/orders', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter') return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const patientUserId = String(b.patientUserId ?? '').trim()
    if (!patientUserId) return res.status(400).json({ error: 'patient_user_id_required' })
    if (!canAccessCareTeamPatient(u, patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.order_care_team_denied')
    }
    // The request can add an allergy the patient just mentioned. It can never take a recorded one away.
    const patientAllergies = cleanAllergies([...recordedAllergies(patientUserId), ...cleanAllergies(b.patientAllergies)])
    const r = ensureRt().workflow.authorizeOrder({
      idempotencyKey: String(b.idempotencyKey ?? ''),
      organizationId: String(b.organizationId ?? 'default'),
      episodeId: String(b.episodeId ?? ''),
      encounterId: String(b.encounterId ?? ''),
      patientUserId,
      // The order screen calls a prescription "pharmacy".
      orderType: (b.orderType === 'pharmacy' ? 'prescription' : String(b.orderType ?? 'lab')) as OrderType,
      sourceDepartment: String(b.sourceDepartment ?? 'outpatient') as ClinicalDepartment,
      destinationDepartment: String(b.destinationDepartment ?? 'laboratory') as ClinicalDepartment,
      description: String(b.description ?? ''),
      medicationGeneric: typeof b.medicationGeneric === 'string' ? b.medicationGeneric : undefined,
      patientAllergies,
      allergyStatement: parseAllergyStatement(b.allergyStatement),
      allergyNote: typeof b.allergyNote === 'string' ? b.allergyNote : undefined,
      repeatReviewed: b.repeatReviewed === true,
      proposedByAi: Boolean(b.proposedByAi),
      clinicianAuthorized: true,
      clinicianUserId: u.id,
      nowMs: Date.now(),
    })
    if (!r.ok) {
      // The doctor needs to see what is on record to decide, so the refusal carries it.
      const aboutAllergy = /allergy|emergency_reason/.test(r.error)
      return res.status(r.status).json(aboutAllergy ? { error: r.error, knownAllergies: patientAllergies } : { error: r.error })
    }
    persistRt()
    const stated = r.data.allergyCheck?.statement
    addAudit(u, stated ? `orchestration.order_authorized:allergy_${stated}` : 'orchestration.order_authorized', r.data.taskId)
    return res.status(r.idempotentReplay ? 200 : 201).json({ task: r.data })
  })

  app.post('/api/orchestration/orders/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const nextState = String(b.nextState ?? '') as OrderStep
    if (nextState === 'PHYSICIAN_ACKNOWLEDGED' && u.role !== 'dokter') {
      return res.status(403).json({ error: 'physician_acknowledgment_required' })
    }
    const runtime = ensureRt()
    const existingTask = runtime.workflow.getTask(req.params.id)
    if (!existingTask) return res.status(404).json({ error: 'task_not_found' })
    if (!canAccessCareTeamPatient(u, existingTask.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.order_transition_care_team_denied')
    }
    const r = runtime.workflow.completeLabOrPharmacyTask({
      taskId: req.params.id,
      actorUserId: u.id,
      nextState,
      resultSummary: typeof b.resultSummary === 'string' ? b.resultSummary : undefined,
      criticalValue: typeof b.criticalValue === 'boolean' ? b.criticalValue : undefined,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.order_${nextState}`, r.data.taskId)
    return res.json({ task: r.data })
  })

  app.get('/api/orchestration/handovers', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)) {
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId.trim() : ''
      if (patientId && !canAccessCareTeamPatient(u, patientId)) {
        return denyCareTeam(u, res, 'orchestration.handovers_read_care_team_denied')
      }
      const handovers = runtime.workflow
        .listHandovers({ organizationId: orgId, patientUserId: patientId || undefined })
        .filter((h) => canAccessCareTeamPatient(u, h.patientUserId))
      return res.json({ handovers })
    }
    return res.json({ handovers: runtime.workflow.listHandovers({ patientUserId: u.id }) })
  })

  app.post('/api/orchestration/handovers', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const patientUserId = String(b.patientUserId ?? '').trim()
    if (!patientUserId) return res.status(400).json({ error: 'patient_user_id_required' })
    if (!canAccessCareTeamPatient(u, patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.handover_care_team_denied')
    }
    const handover = ensureRt().workflow.createHandover({
      organizationId: String(b.organizationId ?? 'default'),
      episodeId: String(b.episodeId ?? ''),
      encounterId: String(b.encounterId ?? ''),
      patientUserId,
      fromDepartment: String(b.fromDepartment ?? 'outpatient') as ClinicalDepartment,
      toDepartment: String(b.toDepartment ?? 'ward') as ClinicalDepartment,
      sbarSummary: String(b.sbarSummary ?? ''),
      sentByUserId: u.id,
      nowMs: Date.now(),
    })
    persistRt()
    addAudit(u, 'orchestration.handover_created', handover.handoverId)
    return res.status(201).json({ handover })
  })

  app.post('/api/orchestration/handovers/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const runtime = ensureRt()
    const existingHandover = runtime.workflow.getHandover(req.params.id)
    if (!existingHandover) return res.status(404).json({ error: 'handover_not_found' })
    if (!canAccessCareTeamPatient(u, existingHandover.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.handover_transition_care_team_denied')
    }
    const nextState = String(req.body?.nextState ?? '') as HandoverState
    const r = runtime.workflow.transitionHandover(req.params.id, nextState, Date.now())
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.handover_${nextState}`, r.data.handoverId)
    return res.json({ handover: r.data })
  })

  app.get('/api/orchestration/surgeries', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)) {
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId.trim() : ''
      if (patientId && !canAccessCareTeamPatient(u, patientId)) {
        return denyCareTeam(u, res, 'orchestration.surgeries_read_care_team_denied')
      }
      const cases = runtime.surgery
        .listCases({ organizationId: orgId, patientUserId: patientId || undefined })
        .filter((c) => canAccessCareTeamPatient(u, c.patientUserId))
      const proposals = runtime.surgery
        .listProposals(orgId)
        .filter(
          (p) =>
            (!patientId || p.emergencyCaseInput.patientUserId === patientId) &&
            canAccessCareTeamPatient(u, p.emergencyCaseInput.patientUserId),
        )
      return res.json({ cases, proposals })
    }
    return res.json({ cases: runtime.surgery.listCases({ patientUserId: u.id }), proposals: [] })
  })

  type SurgeryPlan = { organizationId: string; procedureName: string; surgeonUserId: string; anesthesiologistUserId: string; startMs: number; endMs: number }
  /** Wewenang dibaca dari catatan server. Registrasi (STR) yang tidak lagi terverifikasi membatalkan wewenangnya. */
  const decide = (p: SurgeryPlan, f: Pick<SurgeryFacts, 'priority' | 'proposedByAiOnly' | 'resources' | 'emergencyReason'>, resourcesEnforced: boolean): ActionDecision => {
    const grants = ensureRt().surgery.listAuthorities(p.organizationId)
    const status = (kind: AuthorityKind, subjectId: string): AuthorityStatus => {
      if (kind !== 'surgical-facility' && getSettings(subjectId)?.strStatus !== 'verified') return 'not-recorded'
      return authorityStatus(grants, { organizationId: p.organizationId, kind, subjectId, procedure: p.procedureName, startMs: p.startMs, endMs: p.endMs })
    }
    return decideSurgery(
      { ...f, surgeon: status('surgeon', p.surgeonUserId), anesthesiologist: status('anesthesiologist', p.anesthesiologistUserId), facility: status('surgical-facility', p.organizationId) },
      { authority: enforceAuthority(), resources: resourcesEnforced },
    )
  }
  const emergencyReason = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 1000) : '')
  const override = (u: User, patientId: string, procedure: string, d: ActionDecision, rationale: string) => () =>
    deps.recordAuthorityOverride(u, careTeamCandidateIds(patientId), { procedure, reasons: d.reasons, rationale })

  app.get('/api/orchestration/authorities', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    return res.json({ enforced: enforceAuthority(), authorities: ensureRt().surgery.listAuthorities(typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined) })
  })

  // Hanya pemilik yang mencatat keputusan institusi, dan tidak untuk dirinya sendiri. Ini catatan, bukan pemeriksaan keaslian dokumen.
  app.post('/api/orchestration/authorities', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!isOwnerUser(u)) return res.status(403).json({ error: 'owner_required' })
    const g = createGrant((req.body ?? {}) as Record<string, unknown>, u.id, new Date(), `auth-${randomUUID()}`)
    if (!g.ok) return 'error' in g ? res.status(403).json({ error: g.error }) : res.status(400).json({ error: 'evidence_required', missing: g.missing })
    if (g.value.kind !== 'surgical-facility' && getSettings(g.value.subjectId)?.strStatus !== 'verified') return res.status(422).json({ error: 'registration_not_verified' })
    ensureRt().surgery.putAuthority(g.value)
    persistRt()
    addAudit(u, 'orchestration.authority_recorded', g.value.id)
    return res.status(201).json({ authority: g.value })
  })

  app.post('/api/orchestration/authorities/:id/revoke', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!isOwnerUser(u)) return res.status(403).json({ error: 'owner_required' })
    const reason = emergencyReason((req.body as Record<string, unknown> | undefined)?.reason)
    if (!reason) return res.status(400).json({ error: 'evidence_required', missing: ['reason'] })
    const r = ensureRt().surgery.revokeAuthority(String(req.params.id), { at: new Date().toISOString(), by: u.id, reason })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.authority_revoked', r.data.id)
    return res.json({ authority: r.data })
  })

  app.post('/api/orchestration/surgeries', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const patientUserId = String(b.patientUserId ?? '').trim()
    if (!patientUserId) return res.status(400).json({ error: 'patient_user_id_required' })
    if (!canAccessCareTeamPatient(u, patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.surgery_care_team_denied')
    }
    const plan = {
      organizationId: String(b.organizationId ?? 'default'),
      procedureName: String(b.procedureName ?? ''),
      surgeonUserId: String(b.surgeonUserId ?? ''),
      anesthesiologistUserId: String(b.anesthesiologistUserId ?? ''),
      startMs: Number(b.startMs ?? 0),
      endMs: Number(b.endMs ?? 0),
    }
    const priority = b.priority === 'urgent' || b.priority === 'emergency' ? b.priority : 'elective'
    const reason = emergencyReason(b.emergencyReason)
    // surgeonPrivileged dan anesthesiologistPrivileged dari klien sengaja diabaikan.
    const authorization = decide(plan, {
      priority, proposedByAiOnly: Boolean(b.proposedByAiOnly), emergencyReason: reason,
      resources: { equipment: b.equipmentAvailable, sterileInstruments: b.sterileInstrumentsReady, postOpBed: b.postOpBedAvailable },
    }, true)
    const r = ensureRt().surgery.scheduleCase({
      ...plan,
      patientUserId,
      operatingRoomId: String(b.operatingRoomId ?? ''),
      nurseUserIds: Array.isArray(b.nurseUserIds) ? b.nurseUserIds.map(String) : [],
      priority,
      authorization,
      recordOverride: override(u, patientUserId, plan.procedureName, authorization, reason),
      confirmedByCoordinatorId: u.id,
    })
    if (!r.ok) {
      addAudit(u, `orchestration.surgery_refused:${r.error}`)
      return res.status(r.status).json({ error: r.error, authorization })
    }
    persistRt()
    addAudit(u, 'orchestration.surgery_scheduled', r.data.caseId)
    return res.status(201).json({ surgicalCase: r.data })
  })

  app.post('/api/orchestration/surgeries/emergency-proposals', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const patientUserId = String(b.patientUserId ?? '').trim()
    if (!patientUserId) return res.status(400).json({ error: 'patient_user_id_required' })
    if (!canAccessCareTeamPatient(u, patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.emergency_proposal_care_team_denied')
    }
    const proposal = ensureRt().surgery.proposeEmergencyInsertion({
      organizationId: String(b.organizationId ?? 'default'),
      patientUserId,
      procedureName: String(b.procedureName ?? ''),
      operatingRoomId: String(b.operatingRoomId ?? ''),
      surgeonUserId: String(b.surgeonUserId ?? ''),
      anesthesiologistUserId: String(b.anesthesiologistUserId ?? ''),
      nurseUserIds: Array.isArray(b.nurseUserIds) ? b.nurseUserIds.map(String) : [],
      startMs: Number(b.startMs ?? 0),
      endMs: Number(b.endMs ?? 0),
    })
    persistRt()
    addAudit(u, 'orchestration.emergency_proposal_created', proposal.proposalId)
    return res.status(201).json({ proposal })
  })

  app.post('/api/orchestration/surgeries/emergency-proposals/:id/confirm', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    const runtime = ensureRt()
    const proposal = runtime.surgery.getProposal(req.params.id)
    if (!proposal) return res.status(404).json({ error: 'proposal_not_found' })
    if (!canAccessCareTeamPatient(u, proposal.emergencyCaseInput.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.emergency_confirm_care_team_denied')
    }
    const b = (req.body ?? {}) as Record<string, unknown>, plan = proposal.emergencyCaseInput, reason = emergencyReason(b.emergencyReason)
    const authorization = decide(plan, {
      priority: 'emergency', proposedByAiOnly: false, emergencyReason: reason,
      resources: { equipment: b.equipmentAvailable, sterileInstruments: b.sterileInstrumentsReady, postOpBed: b.postOpBedAvailable },
    }, enforceAuthority())
    const r = runtime.surgery.confirmEmergencyProposal(req.params.id, u.id, authorization, override(u, plan.patientUserId, plan.procedureName, authorization, reason))
    if (!r.ok) {
      addAudit(u, `orchestration.emergency_confirm_refused:${r.error}`)
      return res.status(r.status).json({ error: r.error, authorization })
    }
    persistRt()
    addAudit(u, 'orchestration.emergency_proposal_confirmed', r.data.caseId)
    return res.json({ surgicalCase: r.data })
  })

  app.post('/api/orchestration/surgeries/:id/readiness', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const runtime = ensureRt()
    const surgicalCase = runtime.surgery.getCase(req.params.id)
    if (!surgicalCase) return res.status(404).json({ error: 'surgical_case_not_found' })
    if (!canAccessCareTeamPatient(u, surgicalCase.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.surgery_readiness_care_team_denied')
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = runtime.surgery.markReadiness(req.params.id, {
      preopWorkupComplete: Boolean(b.preopWorkupComplete),
      anesthesiaCleared: Boolean(b.anesthesiaCleared),
      informedConsentSigned: Boolean(b.informedConsentSigned),
    }, { userId: u.id, atMs: Date.now() })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.surgery_readiness_verified', r.data.caseId)
    return res.json({ surgicalCase: r.data })
  })

  app.post('/api/orchestration/surgeries/:id/who-checklist', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const stageRaw = String(b.stage ?? '')
    if (stageRaw !== 'sign_in' && stageRaw !== 'time_out' && stageRaw !== 'sign_out') {
      return res.status(400).json({ error: 'invalid_who_checklist_stage' })
    }
    const runtime = ensureRt()
    const surgicalCase = runtime.surgery.getCase(req.params.id)
    if (!surgicalCase) return res.status(404).json({ error: 'surgical_case_not_found' })
    if (!canAccessCareTeamPatient(u, surgicalCase.patientUserId)) {
      return denyCareTeam(u, res, 'orchestration.surgery_who_care_team_denied')
    }
    const verifiedItems = Array.isArray(b.verifiedItems) ? b.verifiedItems.map(String) : []
    const r = runtime.surgery.recordWhoStage({
      caseId: req.params.id,
      stage: stageRaw as WhoChecklistStage,
      verifiedItems,
      actorUserId: u.id,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.surgery_who_${stageRaw}`, r.data.caseId)
    return res.json({ surgicalCase: r.data })
  })

  app.get('/api/orchestration/manuscripts', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    res.json({ manuscripts: ensureRt().publishing.listManuscripts(u.id, VERIFIER_ROLES.has(u.role)) })
  })

  app.post('/api/orchestration/manuscripts', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = ensureRt().publishing.submitManuscript({
      authorUserId: u.id,
      title: String(b.title ?? ''),
      licenseType: String(b.licenseType ?? 'CC-BY-4.0') as ManuscriptRecord['licenseType'],
      distributionRightsAuthorized: Boolean(b.distributionRightsAuthorized),
      priceIdr: typeof b.priceIdr === 'number' && Number.isFinite(b.priceIdr) ? Math.max(0, b.priceIdr) : 0,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'publishing.manuscript_submitted', r.data.manuscriptId)
    return res.status(201).json({ manuscript: r.data })
  })

  app.post('/api/orchestration/manuscripts/:id/reviews', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!VERIFIER_ROLES.has(u.role)) return res.status(403).json({ error: 'verifier_role_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = ensureRt().publishing.recordIndependentReview({
      manuscriptId: req.params.id,
      reviewerUserId: u.id,
      reviewerRole: b.reviewerRole === 'methodological_reviewer' ? 'methodological_reviewer' : 'medical_verifier',
      // Never trust client strSipVerified flags; derive strictly from server verification state.
      strSipVerified: isVerifiedStrProfessional(u),
      coiDeclared: Boolean(b.coiDeclared),
      authoredBy: b.authoredBy === 'ai_assistant' ? 'ai_assistant' : 'human_reviewer',
      recommendation: String(b.recommendation ?? 'minor_revision') as 'accept' | 'minor_revision' | 'major_revision' | 'reject',
      notes: String(b.notes ?? ''),
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'publishing.review_recorded', req.params.id)
    return res.json({ manuscript: r.data })
  })

  app.post('/api/orchestration/manuscripts/:id/decision', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!VERIFIER_ROLES.has(u.role) && !isOwnerUser(u)) return res.status(403).json({ error: 'editorial_role_required' })
    const decision = String(req.body?.decision ?? '')
    if (decision !== 'PUBLISHED' && decision !== 'REVISION' && decision !== 'REJECTED') {
      return res.status(400).json({ error: 'invalid_editorial_decision' })
    }
    const r = ensureRt().publishing.recordEditorialDecision({
      manuscriptId: req.params.id,
      editorUserId: u.id,
      decision,
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `publishing.decision_${decision}`, r.data.manuscriptId)
    return res.json({ manuscript: r.data })
  })

  app.get('/api/orchestration/my-services', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const r = ensureRt()
    res.json({
      appointments: r.booking.listAppointmentsForPatient(u.id),
      queueTickets: r.queues.listTicketsForPatient(u.id),
      careTasks: r.workflow.listPatientTasks(u.id),
      handovers: r.workflow.listHandovers({ patientUserId: u.id }),
      surgicalCases: r.surgery.listCases({ patientUserId: u.id }),
    })
  })
}

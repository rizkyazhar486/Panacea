import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { isConfiguredOwner } from '../../domains/identity/accessControl.js'
import {
  addAudit,
  getOrchestrationSnapshot,
  getSettings,
  saveOrchestrationSnapshot,
  type User,
} from '../../store.js'
import {
  AtomicBookingManager,
  DepartmentQueueManager,
  type AppointmentState,
  type AtomicBookingSnapshot,
  type DepartmentQueueSnapshot,
  type QueueDepartment,
  type ServiceCategory,
} from './bookingQueueEngine.js'
import {
  InterdepartmentalWorkflowManager,
  PublishingVerifierManager,
  SurgerySchedulerManager,
  type ClinicalDepartment,
  type HandoverState,
  type InterdepartmentalWorkflowSnapshot,
  type ManuscriptRecord,
  type OrderType,
  type PublishingVerifierSnapshot,
  type SurgerySchedulerSnapshot,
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

export function mountOrchestrationRoutes(app: Express) {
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
    return res.status(r.idempotentReplay ? 200 : 201).json({ appointment: { ...r.data, status: r.data.state }, idempotentReplay: Boolean(r.idempotentReplay) })
  })

  app.post('/api/orchestration/locks', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as { slotId?: string; providerId?: string; idempotencyKey?: string; isEmergency?: boolean }
    const slotId = String(b.slotId ?? '').trim()
    const providerId = String(b.providerId ?? '').trim()
    const runtime = ensureRt()
    if (providerId) {
      const slot = runtime.booking.listSlots().find((s) => s.slotId === slotId)
      if (slot && slot.providerId !== providerId) {
        return res.status(409).json({ error: 'provider_slot_mismatch' })
      }
    }
    const nowMs = Date.now()
    const r = runtime.booking.reserveSlotAtomically({
      slotId,
      patientUserId: u.id,
      idempotencyKey: String(b.idempotencyKey ?? ''),
      isEmergency: Boolean(b.isEmergency),
      nowMs,
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.slot_locked', r.data.appointmentId)
    return res.status(r.idempotentReplay ? 200 : 201).json({
      lock: {
        lockId: r.data.appointmentId,
        expiresAtMs: r.data.holdExpiresAtMs ?? nowMs + 10 * 60_000,
      },
      appointment: { ...r.data, status: r.data.state },
      idempotentReplay: Boolean(r.idempotentReplay),
    })
  })

  app.post('/api/orchestration/appointments', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as { lockId?: string; slotId?: string; paymentVerified?: boolean }
    const lockId = String(b.lockId ?? '').trim()
    if (!lockId) return res.status(400).json({ error: 'lock_id_required' })
    const runtime = ensureRt()
    const appt = runtime.booking.getAppointment(lockId)
    if (!appt) return res.status(404).json({ error: 'lock_not_found' })
    const isStaff = CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)
    if (appt.patientUserId !== u.id && !isStaff) {
      return res.status(403).json({ error: 'appointment_access_denied' })
    }
    if (b.slotId && String(b.slotId).trim() !== appt.slotId) {
      return res.status(409).json({ error: 'slot_lock_mismatch' })
    }
    if (appt.state === 'CONFIRMED') {
      return res.status(200).json({ appointment: { ...appt, status: appt.state }, idempotentReplay: true })
    }
    const r = runtime.booking.transitionAppointment({
      appointmentId: appt.appointmentId,
      nextState: 'CONFIRMED',
      actorUserId: u.id,
      nowMs: Date.now(),
      paymentVerified: isStaff && typeof b.paymentVerified === 'boolean' ? b.paymentVerified : undefined,
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.appointment_confirmed', r.data.appointmentId)
    return res.status(200).json({ appointment: { ...r.data, status: r.data.state } })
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
    const isStaff = CLINICAL_STAFF_ROLES.has(u.role)
    const b = (req.body ?? {}) as Record<string, unknown>
    const esiRaw = Number(b.esiLevel)
    const esiLevel: 1 | 2 | 3 | 4 | 5 = isStaff && [1, 2, 3, 4, 5].includes(esiRaw) ? (esiRaw as 1 | 2 | 3 | 4 | 5) : 4
    const ticket = ensureRt().queues.enqueue({
      organizationId: String(b.organizationId ?? 'default'),
      department: req.params.department as QueueDepartment,
      patientUserId: isStaff && typeof b.patientUserId === 'string' && b.patientUserId.trim() ? b.patientUserId.trim() : u.id,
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
    const action = (rawAction === 'complete' ? 'complete_service' : rawAction) as Parameters<DepartmentQueueManager['staffAction']>[0]['action']
    const r = ensureRt().queues.staffAction({
      organizationId: String(body.organizationId ?? 'default'),
      department: req.params.department as QueueDepartment,
      action,
      ticketId: typeof body.ticketId === 'string' ? body.ticketId : undefined,
      targetDepartment: typeof body.targetDepartment === 'string' ? (body.targetDepartment as QueueDepartment) : undefined,
      counterLabel: typeof body.counterLabel === 'string' ? body.counterLabel : undefined,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, `orchestration.queue_${action}`, r.data.ticketCode)
    return res.json({ ticket: r.data })
  })

  app.get('/api/orchestration/orders', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role)) {
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId : undefined
      if (patientId) return res.json({ orders: runtime.workflow.listPatientTasks(patientId) })
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : 'default'
      const dept = (typeof req.query.department === 'string' ? req.query.department : 'laboratory') as ClinicalDepartment
      return res.json({ orders: runtime.workflow.listDepartmentWorklist(orgId, dept) })
    }
    return res.json({ orders: runtime.workflow.listPatientTasks(u.id) })
  })

  app.post('/api/orchestration/orders', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter') return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = ensureRt().workflow.authorizeOrder({
      idempotencyKey: String(b.idempotencyKey ?? ''),
      organizationId: String(b.organizationId ?? 'default'),
      episodeId: String(b.episodeId ?? ''),
      encounterId: String(b.encounterId ?? ''),
      patientUserId: String(b.patientUserId ?? ''),
      orderType: String(b.orderType ?? 'lab') as OrderType,
      sourceDepartment: String(b.sourceDepartment ?? 'outpatient') as ClinicalDepartment,
      destinationDepartment: String(b.destinationDepartment ?? 'laboratory') as ClinicalDepartment,
      description: String(b.description ?? ''),
      medicationGeneric: typeof b.medicationGeneric === 'string' ? b.medicationGeneric : undefined,
      patientAllergies: Array.isArray(b.patientAllergies) ? b.patientAllergies.map(String) : undefined,
      proposedByAi: Boolean(b.proposedByAi),
      clinicianAuthorized: true,
      clinicianUserId: u.id,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.order_authorized', r.data.taskId)
    return res.status(r.idempotentReplay ? 200 : 201).json({ task: { ...r.data, status: r.data.state } })
  })

  app.post('/api/orchestration/orders/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const nextState = String(b.nextState ?? '') as 'RESULT_VERIFIED' | 'PHYSICIAN_ACKNOWLEDGED' | 'DISPENSED' | 'COMPLETED'
    if (nextState === 'PHYSICIAN_ACKNOWLEDGED' && u.role !== 'dokter') {
      return res.status(403).json({ error: 'physician_acknowledgment_required' })
    }
    const r = ensureRt().workflow.completeLabOrPharmacyTask({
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
    return res.json({ task: { ...r.data, status: r.data.state } })
  })

  app.get('/api/orchestration/handovers', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role)) {
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId : undefined
      return res.json({ handovers: runtime.workflow.listHandovers({ organizationId: orgId, patientUserId: patientId }) })
    }
    return res.json({ handovers: runtime.workflow.listHandovers({ patientUserId: u.id }) })
  })

  app.post('/api/orchestration/handovers', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const handover = ensureRt().workflow.createHandover({
      organizationId: String(b.organizationId ?? 'default'),
      episodeId: String(b.episodeId ?? ''),
      encounterId: String(b.encounterId ?? ''),
      patientUserId: String(b.patientUserId ?? ''),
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
    const nextState = String(req.body?.nextState ?? '') as HandoverState
    const r = ensureRt().workflow.transitionHandover(req.params.id, nextState, Date.now())
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    return res.json({ handover: r.data })
  })

  app.get('/api/orchestration/surgeries', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const runtime = ensureRt()
    if (CLINICAL_STAFF_ROLES.has(u.role) || isOwnerUser(u)) {
      const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
      const patientId = typeof req.query.patientUserId === 'string' ? req.query.patientUserId : undefined
      return res.json({
        cases: runtime.surgery.listCases({ organizationId: orgId, patientUserId: patientId }),
        proposals: runtime.surgery.listProposals(orgId),
      })
    }
    return res.json({ cases: runtime.surgery.listCases({ patientUserId: u.id }), proposals: [] })
  })

  app.post('/api/orchestration/surgeries', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = ensureRt().surgery.scheduleCase({
      organizationId: String(b.organizationId ?? 'default'),
      patientUserId: String(b.patientUserId ?? ''),
      procedureName: String(b.procedureName ?? ''),
      operatingRoomId: String(b.operatingRoomId ?? ''),
      surgeonUserId: String(b.surgeonUserId ?? ''),
      anesthesiologistUserId: String(b.anesthesiologistUserId ?? ''),
      nurseUserIds: Array.isArray(b.nurseUserIds) ? b.nurseUserIds.map(String) : [],
      startMs: Number(b.startMs ?? 0),
      endMs: Number(b.endMs ?? 0),
      priority: b.priority === 'urgent' || b.priority === 'emergency' ? b.priority : 'elective',
      surgeonPrivileged: Boolean(b.surgeonPrivileged),
      anesthesiologistPrivileged: Boolean(b.anesthesiologistPrivileged),
      equipmentAvailable: Boolean(b.equipmentAvailable),
      sterileInstrumentsReady: Boolean(b.sterileInstrumentsReady),
      postOpBedAvailable: Boolean(b.postOpBedAvailable),
      proposedByAiOnly: Boolean(b.proposedByAiOnly),
      confirmedByCoordinatorId: u.id,
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.surgery_scheduled', r.data.caseId)
    return res.status(201).json({ surgicalCase: r.data })
  })

  app.post('/api/orchestration/surgeries/emergency-proposals', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter' && !isOwnerUser(u)) return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const proposal = ensureRt().surgery.proposeEmergencyInsertion({
      organizationId: String(b.organizationId ?? 'default'),
      patientUserId: String(b.patientUserId ?? ''),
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
    const r = ensureRt().surgery.confirmEmergencyProposal(req.params.id, u.id)
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.emergency_proposal_confirmed', r.data.caseId)
    return res.json({ surgicalCase: r.data })
  })

  app.post('/api/orchestration/surgeries/:id/readiness', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_STAFF_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = ensureRt().surgery.markReadiness(req.params.id, {
      preopWorkupComplete: Boolean(b.preopWorkupComplete),
      anesthesiaCleared: Boolean(b.anesthesiaCleared),
      informedConsentSigned: Boolean(b.informedConsentSigned),
      whoSignInComplete: Boolean(b.whoSignInComplete),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    persistRt()
    addAudit(u, 'orchestration.surgery_readiness_verified', r.data.caseId)
    return res.json({ surgicalCase: r.data })
  })

  app.get('/api/orchestration/manuscripts', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    res.json({ manuscripts: ensureRt().publishing.listManuscripts(u.id) })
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

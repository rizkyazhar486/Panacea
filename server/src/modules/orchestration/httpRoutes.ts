import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { addAudit, type User } from '../../store.js'
import {
  AtomicBookingManager,
  DepartmentQueueManager,
  type AppointmentState,
  type QueueDepartment,
} from './bookingQueueEngine.js'
import {
  InterdepartmentalWorkflowManager,
  PublishingVerifierManager,
  SurgerySchedulerManager,
  type ClinicalDepartment,
  type HandoverState,
  type OrderType,
} from './workflowSurgeryPublishingEngine.js'

type AuthedReq = Request & { user: User }

const CLINICAL_ROLES = new Set(['dokter', 'admin'])
const VERIFIER_ROLES = new Set(['verifikator', 'dokter'])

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

  app.get('/api/orchestration/providers', requireAuth, (req, res) => {
    const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined
    const verifiedOnly = req.query.verifiedOnly === 'true'
    res.json({ providers: rt.booking.listProviders({ organizationId: orgId, verifiedOnly }) })
  })

  app.post('/api/orchestration/slots/reserve', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const body = (req.body ?? {}) as { slotId?: string; idempotencyKey?: string; isEmergency?: boolean }
    const r = rt.booking.reserveSlotAtomically({
      slotId: String(body.slotId ?? ''),
      patientUserId: u.id,
      idempotencyKey: String(body.idempotencyKey ?? ''),
      isEmergency: Boolean(body.isEmergency),
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    addAudit(u, 'orchestration.slot_reserved', r.data.appointmentId)
    return res.status(r.idempotentReplay ? 200 : 201).json({ appointment: r.data, idempotentReplay: Boolean(r.idempotentReplay) })
  })

  app.post('/api/orchestration/appointments/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const appt = rt.booking.getAppointment(req.params.id)
    if (!appt) return res.status(404).json({ error: 'appointment_not_found' })
    // Enforce patient-self or authorized clinician boundary (Acceptance Test I)
    if (appt.patientUserId !== u.id && !CLINICAL_ROLES.has(u.role)) {
      return res.status(403).json({ error: 'appointment_access_denied' })
    }
    const nextState = String(req.body?.nextState ?? '') as AppointmentState
    const r = rt.booking.transitionAppointment({
      appointmentId: appt.appointmentId,
      nextState,
      actorUserId: u.id,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    addAudit(u, `orchestration.appointment_${nextState}`, appt.appointmentId)
    return res.json({ appointment: r.data })
  })

  app.get('/api/orchestration/queues/:department', requireAuth, (req, res) => {
    const orgId = typeof req.query.organizationId === 'string' ? req.query.organizationId : 'default'
    const dept = req.params.department as QueueDepartment
    res.json({ board: rt.queues.getPublicDisplay(orgId, dept, Date.now()) })
  })

  app.post('/api/orchestration/queues/:department/staff-action', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const body = (req.body ?? {}) as Record<string, unknown>
    const r = rt.queues.staffAction({
      organizationId: String(body.organizationId ?? 'default'),
      department: req.params.department as QueueDepartment,
      action: String(body.action ?? 'call_next') as Parameters<DepartmentQueueManager['staffAction']>[0]['action'],
      ticketId: typeof body.ticketId === 'string' ? body.ticketId : undefined,
      targetDepartment: typeof body.targetDepartment === 'string' ? (body.targetDepartment as QueueDepartment) : undefined,
      counterLabel: typeof body.counterLabel === 'string' ? body.counterLabel : undefined,
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    addAudit(u, `orchestration.queue_${String(body.action ?? 'action')}`, r.data.ticketCode)
    return res.json({ ticket: r.data })
  })

  app.post('/api/orchestration/orders', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (u.role !== 'dokter') return res.status(403).json({ error: 'clinician_authorization_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = rt.workflow.authorizeOrder({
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
    addAudit(u, 'orchestration.order_authorized', r.data.taskId)
    return res.status(r.idempotentReplay ? 200 : 201).json({ task: r.data })
  })

  app.post('/api/orchestration/handovers/:id/transition', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) return res.status(403).json({ error: 'clinical_staff_required' })
    const nextState = String(req.body?.nextState ?? '') as HandoverState
    const r = rt.workflow.transitionHandover(req.params.id, nextState, Date.now())
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    return res.json({ handover: r.data })
  })

  app.post('/api/orchestration/manuscripts/:id/reviews', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!VERIFIER_ROLES.has(u.role)) return res.status(403).json({ error: 'verifier_role_required' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = rt.publishing.recordIndependentReview({
      manuscriptId: req.params.id,
      reviewerUserId: u.id,
      reviewerRole: b.reviewerRole === 'methodological_reviewer' ? 'methodological_reviewer' : 'medical_verifier',
      strSipVerified: Boolean(b.strSipVerified),
      coiDeclared: Boolean(b.coiDeclared),
      authoredBy: b.authoredBy === 'ai_assistant' ? 'ai_assistant' : 'human_reviewer',
      recommendation: String(b.recommendation ?? 'minor_revision') as 'accept' | 'minor_revision' | 'major_revision' | 'reject',
      notes: String(b.notes ?? ''),
      nowMs: Date.now(),
    })
    if (!r.ok) return res.status(r.status).json({ error: r.error })
    addAudit(u, 'publishing.review_recorded', req.params.id)
    return res.json({ manuscript: r.data })
  })

  app.get('/api/orchestration/my-services', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    res.json({
      appointments: rt.booking.listAppointmentsForPatient(u.id),
      queueTickets: rt.queues.listTicketsForPatient(u.id),
      careTasks: rt.workflow.listPatientTasks(u.id),
    })
  })
}

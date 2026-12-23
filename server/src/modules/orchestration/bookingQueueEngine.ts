/**
 * PanaceaMed OS — Transactional Universal Appointment Booking & Intelligent Digital Queue Engine.
 *
 * Canonical Invariants:
 * - Atomic exclusive slot locking with idempotency keys and TTL lease expiry.
 * - Emergency care NEVER blocked by payment status and emergency queues strictly sort by ESI acuity (never subscription/payment).
 * - Public queue boards emit non-identifying ticket codes only (zero PHI/names).
 * - Wait-time ETAs are computed from measured service durations with explicit uncertainty bounds; fail-closed when <2 samples.
 */

export type ServiceCategory =
  | 'gp_consultation'
  | 'specialist_consultation'
  | 'subspecialist_consultation'
  | 'teleconsultation'
  | 'dental'
  | 'laboratory'
  | 'radiology'
  | 'rehabilitation'
  | 'medical_checkup'
  | 'vaccination'
  | 'follow_up'
  | 'elective_procedure'
  | 'surgery_request'
  | 'research_consultation'
  | 'emergency_igd'

export type AppointmentState =
  | 'REQUESTED'
  | 'SLOT_HELD'
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'IN_SERVICE'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'RESCHEDULED'
  | 'NO_SHOW'

export type QueueDepartment =
  | 'registration'
  | 'gp_clinic'
  | 'specialist_clinic'
  | 'laboratory'
  | 'radiology'
  | 'pharmacy'
  | 'payment'
  | 'procedures'
  | 'rehabilitation'
  | 'discharge'
  | 'emergency_igd'

export interface VerifiedProviderProfile {
  readonly providerId: string
  readonly organizationId: string
  readonly name: string
  readonly specialty: string
  readonly subspecialty?: string
  readonly verificationStatus: 'str_sip_verified' | 'unverified_directory'
  readonly strVerified: boolean
  readonly sipActiveAtFacility: boolean
  readonly modalities: readonly ('in_person' | 'teleconsultation')[]
  readonly authorizedFeeIdr: number | null
  readonly feeAuthorized: boolean
}

export interface ExclusiveSlot {
  readonly slotId: string
  readonly organizationId: string
  readonly providerId: string
  readonly serviceCategory: ServiceCategory
  readonly startsAtIso: string
  readonly endsAtIso: string
  readonly capacity: number
}

export interface AppointmentRecord {
  readonly appointmentId: string
  readonly slotId: string
  readonly organizationId: string
  readonly providerId: string
  readonly patientUserId: string
  readonly serviceCategory: ServiceCategory
  readonly state: AppointmentState
  readonly idempotencyKey: string
  readonly paymentRequired: boolean
  readonly paymentVerified: boolean
  readonly holdExpiresAtMs: number | null
  readonly createdAtMs: number
  readonly updatedAtMs: number
  readonly fhirResourceType: 'Appointment'
  readonly auditTrail: readonly { readonly atMs: number; readonly actorUserId: string; readonly event: string }[]
}

export interface ReserveSlotInput {
  readonly slotId: string
  readonly patientUserId: string
  readonly idempotencyKey: string
  readonly nowMs: number
  readonly leaseTtlMs?: number
  readonly isEmergency?: boolean
}

export type OrchestrationResult<T> =
  | { readonly ok: true; readonly data: T; readonly idempotentReplay?: boolean }
  | { readonly ok: false; readonly status: 400 | 403 | 404 | 409; readonly error: string }

const ACTIVE_LOCK_STATES: ReadonlySet<AppointmentState> = new Set([
  'SLOT_HELD',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_SERVICE',
])

const ALLOWED_TRANSITIONS: Readonly<Record<AppointmentState, readonly AppointmentState[]>> = {
  REQUESTED: ['SLOT_HELD', 'CANCELLED'],
  SLOT_HELD: ['PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED', 'EXPIRED'],
  PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['CHECKED_IN', 'RESCHEDULED', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_SERVICE', 'CANCELLED', 'NO_SHOW'],
  IN_SERVICE: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
  RESCHEDULED: [],
  NO_SHOW: [],
}

export interface AtomicBookingSnapshot {
  readonly providers: VerifiedProviderProfile[]
  readonly slots: ExclusiveSlot[]
  readonly appointments: AppointmentRecord[]
  readonly seq: number
}

export class AtomicBookingManager {
  private readonly providers = new Map<string, VerifiedProviderProfile>()
  private readonly slots = new Map<string, ExclusiveSlot>()
  private readonly appointments = new Map<string, AppointmentRecord>()
  private readonly idempotencyIndex = new Map<string, string>()
  private seq = 0

  exportSnapshot(): AtomicBookingSnapshot {
    return {
      providers: [...this.providers.values()],
      slots: [...this.slots.values()],
      appointments: [...this.appointments.values()],
      seq: this.seq,
    }
  }

  hydrateSnapshot(snap: Partial<AtomicBookingSnapshot> | undefined): void {
    if (!snap) return
    this.providers.clear()
    this.slots.clear()
    this.appointments.clear()
    this.idempotencyIndex.clear()
    for (const p of snap.providers ?? []) this.providers.set(p.providerId, p)
    for (const s of snap.slots ?? []) this.slots.set(s.slotId, s)
    let maxSeq = typeof snap.seq === 'number' && Number.isFinite(snap.seq) ? snap.seq : 0
    for (const a of snap.appointments ?? []) {
      this.appointments.set(a.appointmentId, a)
      this.idempotencyIndex.set(`${a.patientUserId}::${a.idempotencyKey}`, a.appointmentId)
      const n = Number(a.appointmentId.replace(/^appt_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    this.seq = maxSeq
  }

  registerProvider(provider: VerifiedProviderProfile): void {
    this.providers.set(provider.providerId, provider)
  }

  listProviders(opts?: { organizationId?: string; verifiedOnly?: boolean }): VerifiedProviderProfile[] {
    return [...this.providers.values()].filter((p) => {
      if (opts?.organizationId && p.organizationId !== opts.organizationId) return false
      if (opts?.verifiedOnly && p.verificationStatus !== 'str_sip_verified') return false
      return true
    })
  }

  registerSlot(slot: ExclusiveSlot): void {
    this.slots.set(slot.slotId, slot)
  }

  listSlots(organizationId?: string): ExclusiveSlot[] {
    return [...this.slots.values()].filter((s) => !organizationId || s.organizationId === organizationId)
  }

  expireStaleHolds(nowMs: number): number {
    let expired = 0
    for (const [id, appt] of this.appointments) {
      if (appt.state === 'SLOT_HELD' && appt.holdExpiresAtMs !== null && appt.holdExpiresAtMs <= nowMs) {
        this.appointments.set(id, {
          ...appt,
          state: 'EXPIRED',
          updatedAtMs: nowMs,
          auditTrail: [...appt.auditTrail, { atMs: nowMs, actorUserId: 'system', event: 'hold_expired' }],
        })
        expired++
      }
    }
    return expired
  }

  /**
   * Atomic exclusive slot reservation.
   * Guarantees that two simultaneous booking requests for the same exclusive slot (capacity=1)
   * can NEVER both succeed; idempotent retries by the same patient return the existing record.
   */
  reserveSlotAtomically(input: ReserveSlotInput): OrchestrationResult<AppointmentRecord> {
    const key = input.idempotencyKey.trim()
    if (!key) return { ok: false, status: 400, error: 'idempotency_key_required' }

    const existingId = this.idempotencyIndex.get(`${input.patientUserId}::${key}`)
    if (existingId) {
      const existing = this.appointments.get(existingId)
      if (existing) return { ok: true, data: existing, idempotentReplay: true }
    }

    const slot = this.slots.get(input.slotId)
    if (!slot) return { ok: false, status: 404, error: 'slot_not_found' }

    this.expireStaleHolds(input.nowMs)

    const activeCount = [...this.appointments.values()].filter(
      (a) => a.slotId === slot.slotId && ACTIVE_LOCK_STATES.has(a.state),
    ).length
    if (activeCount >= Math.max(1, slot.capacity)) {
      return { ok: false, status: 409, error: 'slot_already_reserved_or_booked' }
    }

    const isEmergency = Boolean(input.isEmergency || slot.serviceCategory === 'emergency_igd')
    const leaseTtlMs = Math.max(30_000, Math.min(30 * 60_000, input.leaseTtlMs ?? 10 * 60_000))
    const appointmentId = `appt_${++this.seq}`
    const record: AppointmentRecord = {
      appointmentId,
      slotId: slot.slotId,
      organizationId: slot.organizationId,
      providerId: slot.providerId,
      patientUserId: input.patientUserId,
      serviceCategory: slot.serviceCategory,
      state: isEmergency ? 'CONFIRMED' : 'SLOT_HELD',
      idempotencyKey: key,
      paymentRequired: !isEmergency,
      paymentVerified: false,
      holdExpiresAtMs: isEmergency ? null : input.nowMs + leaseTtlMs,
      createdAtMs: input.nowMs,
      updatedAtMs: input.nowMs,
      fhirResourceType: 'Appointment',
      auditTrail: [{ atMs: input.nowMs, actorUserId: input.patientUserId, event: isEmergency ? 'emergency_confirmed_no_payment_gate' : 'slot_held' }],
    }
    this.appointments.set(appointmentId, record)
    this.idempotencyIndex.set(`${input.patientUserId}::${key}`, appointmentId)
    return { ok: true, data: record }
  }

  transitionAppointment(input: {
    readonly appointmentId: string
    readonly nextState: AppointmentState
    readonly actorUserId: string
    readonly nowMs: number
    readonly paymentVerified?: boolean
  }): OrchestrationResult<AppointmentRecord> {
    this.expireStaleHolds(input.nowMs)
    const cur = this.appointments.get(input.appointmentId)
    if (!cur) return { ok: false, status: 404, error: 'appointment_not_found' }

    const allowed = Object.hasOwn(ALLOWED_TRANSITIONS, cur.state) ? ALLOWED_TRANSITIONS[cur.state] : []
    if (!allowed.includes(input.nextState)) {
      return { ok: false, status: 409, error: `invalid_transition_${cur.state}_to_${input.nextState}` }
    }

    const updated: AppointmentRecord = {
      ...cur,
      state: input.nextState,
      paymentVerified: input.paymentVerified ?? cur.paymentVerified,
      holdExpiresAtMs: input.nextState === 'CONFIRMED' ? null : cur.holdExpiresAtMs,
      updatedAtMs: input.nowMs,
      auditTrail: [...cur.auditTrail, { atMs: input.nowMs, actorUserId: input.actorUserId, event: `state_${input.nextState}` }],
    }
    this.appointments.set(cur.appointmentId, updated)
    return { ok: true, data: updated }
  }

  getAppointment(appointmentId: string): AppointmentRecord | undefined {
    return this.appointments.get(appointmentId)
  }

  listAppointmentsForPatient(patientUserId: string): AppointmentRecord[] {
    return [...this.appointments.values()].filter((a) => a.patientUserId === patientUserId)
  }
}

export type QueueTicketStatus = 'WAITING' | 'CALLED' | 'IN_SERVICE' | 'HELD' | 'COMPLETED' | 'ABSENT' | 'TRANSFERRED'

export interface QueueTicket {
  readonly ticketId: string
  readonly ticketCode: string
  readonly organizationId: string
  readonly department: QueueDepartment
  readonly patientUserId: string
  readonly appointmentId?: string
  readonly status: QueueTicketStatus
  /** Emergency clinical acuity (1=resuscitation .. 5=non-urgent). Ignored for commercial/subscription tier. */
  readonly esiLevel: 1 | 2 | 3 | 4 | 5
  readonly counterLabel?: string
  readonly createdAtMs: number
  readonly calledAtMs?: number
  readonly serviceStartedAtMs?: number
  readonly completedAtMs?: number
}

export interface PublicQueueBoard {
  readonly organizationId: string
  readonly department: QueueDepartment
  readonly currentServingTicketId: string | null
  readonly currentServingTicketCode: string | null
  readonly waitingTicketCodes: readonly string[]
  readonly waitingCount: number
  readonly etaStatus: 'measured' | 'insufficient_samples'
  readonly etaMinMinutes: number | null
  readonly etaMaxMinutes: number | null
  readonly measuredSampleCount: number
  readonly lastUpdatedAtIso: string
}

const DEPT_PREFIX: Record<QueueDepartment, string> = {
  registration: 'REG',
  gp_clinic: 'GP',
  specialist_clinic: 'SP',
  laboratory: 'LAB',
  radiology: 'RAD',
  pharmacy: 'PHR',
  payment: 'PAY',
  procedures: 'PRC',
  rehabilitation: 'REH',
  discharge: 'DIS',
  emergency_igd: 'IGD',
}

export interface DepartmentQueueSnapshot {
  readonly tickets: QueueTicket[]
  readonly deptCounters: Record<string, number>
  readonly serviceDurationsMin: Record<string, number[]>
  readonly lastUpdatedMs: number
}

export class DepartmentQueueManager {
  private readonly tickets = new Map<string, QueueTicket>()
  private readonly deptCounters = new Map<string, number>()
  private readonly serviceDurationsMin = new Map<string, number[]>()
  private lastUpdatedMs = 0

  exportSnapshot(): DepartmentQueueSnapshot {
    return {
      tickets: [...this.tickets.values()],
      deptCounters: Object.fromEntries(this.deptCounters.entries()),
      serviceDurationsMin: Object.fromEntries(this.serviceDurationsMin.entries()),
      lastUpdatedMs: this.lastUpdatedMs,
    }
  }

  hydrateSnapshot(snap: Partial<DepartmentQueueSnapshot> | undefined): void {
    if (!snap) return
    this.tickets.clear()
    this.deptCounters.clear()
    this.serviceDurationsMin.clear()
    for (const t of snap.tickets ?? []) this.tickets.set(t.ticketId, t)
    for (const [k, v] of Object.entries(snap.deptCounters ?? {})) {
      if (typeof v === 'number' && Number.isFinite(v)) this.deptCounters.set(k, v)
    }
    for (const [k, arr] of Object.entries(snap.serviceDurationsMin ?? {})) {
      if (Array.isArray(arr)) this.serviceDurationsMin.set(k, arr.filter((n) => typeof n === 'number' && Number.isFinite(n)))
    }
    this.lastUpdatedMs = typeof snap.lastUpdatedMs === 'number' && Number.isFinite(snap.lastUpdatedMs) ? snap.lastUpdatedMs : 0
  }

  getTicket(ticketId: string): QueueTicket | undefined {
    return this.tickets.get(ticketId)
  }

  enqueue(input: {
    readonly organizationId: string
    readonly department: QueueDepartment
    readonly patientUserId: string
    readonly appointmentId?: string
    readonly esiLevel?: 1 | 2 | 3 | 4 | 5
    readonly nowMs: number
  }): QueueTicket {
    const key = `${input.organizationId}::${input.department}`
    const num = (this.deptCounters.get(key) ?? 0) + 1
    this.deptCounters.set(key, num)
    const ticketCode = `${DEPT_PREFIX[input.department]}-${String(num).padStart(3, '0')}`
    const ticketId = `q_${input.department}_${num}_${input.nowMs}`
    const ticket: QueueTicket = {
      ticketId,
      ticketCode,
      organizationId: input.organizationId,
      department: input.department,
      patientUserId: input.patientUserId,
      appointmentId: input.appointmentId,
      status: 'WAITING',
      esiLevel: input.esiLevel ?? 4,
      createdAtMs: input.nowMs,
    }
    this.tickets.set(ticketId, ticket)
    this.lastUpdatedMs = Math.max(this.lastUpdatedMs, input.nowMs)
    return ticket
  }

  private sortWaiting(organizationId: string, department: QueueDepartment): QueueTicket[] {
    const list = [...this.tickets.values()].filter(
      (t) => t.organizationId === organizationId && t.department === department && t.status === 'WAITING',
    )
    if (department === 'emergency_igd') {
      // Clinical triage acuity (ESI 1 -> 5) strictly governs emergency queue order; never subscription/payment.
      return list.sort((a, b) => a.esiLevel - b.esiLevel || a.createdAtMs - b.createdAtMs)
    }
    return list.sort((a, b) => a.createdAtMs - b.createdAtMs)
  }

  staffAction(input: {
    readonly organizationId: string
    readonly department: QueueDepartment
    readonly action: 'call_next' | 'recall' | 'mark_absent' | 'hold' | 'transfer' | 'escalate_priority' | 'start_service' | 'complete_service'
    readonly ticketId?: string
    readonly targetDepartment?: QueueDepartment
    readonly counterLabel?: string
    readonly esiLevel?: 1 | 2 | 3 | 4 | 5
    readonly nowMs: number
  }): OrchestrationResult<QueueTicket> {
    this.lastUpdatedMs = Math.max(this.lastUpdatedMs, input.nowMs)
    if (input.action === 'call_next') {
      const next = this.sortWaiting(input.organizationId, input.department)[0]
      if (!next) return { ok: false, status: 404, error: 'queue_empty' }
      const updated: QueueTicket = { ...next, status: 'CALLED', calledAtMs: input.nowMs, counterLabel: input.counterLabel }
      this.tickets.set(next.ticketId, updated)
      return { ok: true, data: updated }
    }

    const cur = input.ticketId
      ? this.tickets.get(input.ticketId)
      : [...this.tickets.values()].find(
          (t) =>
            t.organizationId === input.organizationId &&
            t.department === input.department &&
            (t.status === 'IN_SERVICE' || t.status === 'CALLED'),
        )
    if (!cur || cur.organizationId !== input.organizationId) {
      return { ok: false, status: 404, error: 'ticket_not_found' }
    }

    if (input.action === 'recall') {
      const updated: QueueTicket = { ...cur, status: 'CALLED', calledAtMs: input.nowMs }
      this.tickets.set(cur.ticketId, updated)
      return { ok: true, data: updated }
    }
    if (input.action === 'mark_absent') {
      const updated: QueueTicket = { ...cur, status: 'ABSENT' }
      this.tickets.set(cur.ticketId, updated)
      return { ok: true, data: updated }
    }
    if (input.action === 'hold') {
      const updated: QueueTicket = { ...cur, status: 'HELD' }
      this.tickets.set(cur.ticketId, updated)
      return { ok: true, data: updated }
    }
    if (input.action === 'escalate_priority') {
      const updated: QueueTicket = { ...cur, esiLevel: input.esiLevel ?? 1 }
      this.tickets.set(cur.ticketId, updated)
      return { ok: true, data: updated }
    }
    if (input.action === 'transfer') {
      if (!input.targetDepartment) return { ok: false, status: 400, error: 'target_department_required' }
      const updated: QueueTicket = { ...cur, status: 'TRANSFERRED' }
      this.tickets.set(cur.ticketId, updated)
      const transferred = this.enqueue({
        organizationId: cur.organizationId,
        department: input.targetDepartment,
        patientUserId: cur.patientUserId,
        appointmentId: cur.appointmentId,
        esiLevel: cur.esiLevel,
        nowMs: input.nowMs,
      })
      return { ok: true, data: transferred }
    }
    if (input.action === 'start_service') {
      const updated: QueueTicket = { ...cur, status: 'IN_SERVICE', serviceStartedAtMs: input.nowMs }
      this.tickets.set(cur.ticketId, updated)
      return { ok: true, data: updated }
    }

    // complete_service — record measured duration for real ETA calibration
    const updated: QueueTicket = { ...cur, status: 'COMPLETED', completedAtMs: input.nowMs }
    this.tickets.set(cur.ticketId, updated)
    if (cur.serviceStartedAtMs && input.nowMs > cur.serviceStartedAtMs) {
      const key = `${cur.organizationId}::${cur.department}`
      const mins = Math.max(1, (input.nowMs - cur.serviceStartedAtMs) / 60_000)
      const arr = this.serviceDurationsMin.get(key) ?? []
      arr.push(mins)
      this.serviceDurationsMin.set(key, arr.slice(-50))
    }
    return { ok: true, data: updated }
  }

  getPublicDisplay(organizationId: string, department: QueueDepartment, nowMs: number): PublicQueueBoard {
    const waiting = this.sortWaiting(organizationId, department)
    const serving = [...this.tickets.values()].find(
      (t) => t.organizationId === organizationId && t.department === department && (t.status === 'IN_SERVICE' || t.status === 'CALLED'),
    )
    const samples = this.serviceDurationsMin.get(`${organizationId}::${department}`) ?? []
    let etaMinMinutes: number | null = null
    let etaMaxMinutes: number | null = null
    let etaStatus: 'measured' | 'insufficient_samples' = 'insufficient_samples'
    if (samples.length >= 2) {
      const mean = samples.reduce((a, b) => a + b, 0) / samples.length
      const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length
      const sd = Math.sqrt(variance)
      const ahead = Math.max(1, waiting.length)
      etaStatus = 'measured'
      etaMinMinutes = Math.max(1, Math.round(ahead * Math.max(1, mean - sd)))
      etaMaxMinutes = Math.max(etaMinMinutes, Math.round(ahead * (mean + sd)))
    }
    return {
      organizationId,
      department,
      currentServingTicketId: serving?.ticketId ?? null,
      currentServingTicketCode: serving?.ticketCode ?? null,
      waitingTicketCodes: waiting.map((t) => t.ticketCode),
      waitingCount: waiting.length,
      etaStatus,
      etaMinMinutes,
      etaMaxMinutes,
      measuredSampleCount: samples.length,
      lastUpdatedAtIso: new Date(Math.max(this.lastUpdatedMs, nowMs)).toISOString(),
    }
  }

  listTicketsForPatient(patientUserId: string): QueueTicket[] {
    return [...this.tickets.values()].filter((t) => t.patientUserId === patientUserId)
  }
}

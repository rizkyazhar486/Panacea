/**
 * PanaceaMed OS — Interdepartmental Clinical Workflow, Constraint-Based Surgery Scheduler,
 * and Scientific Publishing / Independent Verifier / Rights-Gated Journal Marketplace Engine.
 *
 * Enforces mandatory safety, anti-duplication, clinical authorization, and scientific integrity invariants.
 */

import type { OrchestrationResult } from './bookingQueueEngine.js'
import { checkMedicationAllergy, type AllergyCheck, type AllergyStatement } from './medicationAllergyCheck.js'

import { isPermitted } from '../clinicalSafety/domain/actionPolicy.js'
import type { ActionDecision } from '../clinicalSafety/domain/actionPolicy.js'
import type { AuthorityGrant } from '../clinicalSafety/domain/clinicalAuthority.js'

export type ClinicalDepartment =
  | 'outpatient'
  | 'igd'
  | 'laboratory'
  | 'radiology'
  | 'pharmacy'
  | 'ward'
  | 'icu'
  | 'operating_room'
  | 'billing'

export type OrderType = 'lab' | 'radiology' | 'prescription' | 'admission' | 'surgery_request' | 'icu_transfer' | 'discharge'
export type TaskState = 'PENDING' | 'IN_PROGRESS' | 'RESULT_VERIFIED' | 'PHYSICIAN_ACKNOWLEDGED' | 'DISPENSED' | 'COMPLETED' | 'CANCELLED'
export type HandoverState = 'SENT' | 'RECEIVED' | 'ACKNOWLEDGED' | 'ACCEPTED' | 'ACTIONED'

export interface InterdepartmentalTask {
  readonly taskId: string
  readonly idempotencyKey: string
  readonly organizationId: string
  readonly episodeId: string
  readonly encounterId: string
  readonly patientUserId: string
  readonly orderType: OrderType
  readonly sourceDepartment: ClinicalDepartment
  readonly destinationDepartment: ClinicalDepartment
  readonly description: string
  readonly medicationGeneric?: string
  /** Only on medication orders: what was known about allergies when the order was written. */
  readonly allergyCheck?: AllergyCheck
  readonly authorizedByClinicianId: string
  readonly proposedByAi: boolean
  readonly priority: 'routine' | 'urgent' | 'critical'
  readonly state: TaskState
  readonly createdAtMs: number
  readonly updatedAtMs: number
  readonly resultSummary?: string
  readonly criticalValue?: boolean
  readonly acknowledgedByClinicianId?: string
  readonly billedChargeId?: string
}

export interface DepartmentHandover {
  readonly handoverId: string
  readonly organizationId: string
  readonly episodeId: string
  readonly encounterId: string
  readonly patientUserId: string
  readonly fromDepartment: ClinicalDepartment
  readonly toDepartment: ClinicalDepartment
  readonly sbarSummary: string
  readonly sentByUserId: string
  readonly state: HandoverState
  readonly updatedAtMs: number
}

const HANDOVER_NEXT: Record<HandoverState, readonly HandoverState[]> = {
  SENT: ['RECEIVED'],
  RECEIVED: ['ACKNOWLEDGED'],
  ACKNOWLEDGED: ['ACCEPTED'],
  ACCEPTED: ['ACTIONED'],
  ACTIONED: [],
}

const ORDER_STEPS = ['RESULT_VERIFIED', 'PHYSICIAN_ACKNOWLEDGED', 'DISPENSED', 'COMPLETED'] as const
export type OrderStep = (typeof ORDER_STEPS)[number]

/** Orders that give a result (lab, radiology) or are simply carried out (admission, discharge). */
const RESULT_NEXT: Record<TaskState, readonly OrderStep[]> = {
  PENDING: ['RESULT_VERIFIED', 'COMPLETED'],
  IN_PROGRESS: ['RESULT_VERIFIED', 'COMPLETED'],
  RESULT_VERIFIED: ['PHYSICIAN_ACKNOWLEDGED', 'COMPLETED'],
  PHYSICIAN_ACKNOWLEDGED: ['COMPLETED'],
  DISPENSED: [],
  COMPLETED: [],
  CANCELLED: [],
}
const MEDICATION_NEXT: Record<TaskState, readonly OrderStep[]> = {
  PENDING: ['DISPENSED'],
  IN_PROGRESS: ['DISPENSED'],
  RESULT_VERIFIED: ['DISPENSED'],
  PHYSICIAN_ACKNOWLEDGED: ['DISPENSED'],
  DISPENSED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
}

type OrderContent = Pick<InterdepartmentalTask, 'patientUserId' | 'encounterId' | 'orderType' | 'destinationDepartment' | 'description' | 'medicationGeneric'>

/** An order that goes to the pharmacy is a medication order, whatever type the caller gave it. */
const isMedicationOrder = (o: Pick<OrderContent, 'orderType' | 'destinationDepartment' | 'medicationGeneric'>): boolean =>
  o.orderType === 'prescription' || o.destinationDepartment === 'pharmacy' || Boolean(o.medicationGeneric?.trim())

const isSameOrder = (task: InterdepartmentalTask, input: OrderContent & { readonly clinicianUserId: string }): boolean =>
  task.authorizedByClinicianId === input.clinicianUserId &&
  task.patientUserId === input.patientUserId &&
  task.encounterId === input.encounterId &&
  task.orderType === input.orderType &&
  task.destinationDepartment === input.destinationDepartment &&
  task.description === input.description &&
  (task.medicationGeneric ?? '') === (input.medicationGeneric?.trim() ?? '')

export interface InterdepartmentalWorkflowSnapshot {
  readonly tasks: InterdepartmentalTask[]
  readonly handovers: DepartmentHandover[]
  readonly seq: number
}

export class InterdepartmentalWorkflowManager {
  private readonly tasks = new Map<string, InterdepartmentalTask>()
  private readonly idemIndex = new Map<string, string>()
  private readonly handovers = new Map<string, DepartmentHandover>()
  private seq = 0

  exportSnapshot(): InterdepartmentalWorkflowSnapshot {
    return {
      tasks: [...this.tasks.values()],
      handovers: [...this.handovers.values()],
      seq: this.seq,
    }
  }

  hydrateSnapshot(snap: Partial<InterdepartmentalWorkflowSnapshot> | undefined): void {
    if (!snap) return
    this.tasks.clear()
    this.idemIndex.clear()
    this.handovers.clear()
    let maxSeq = typeof snap.seq === 'number' && Number.isFinite(snap.seq) ? snap.seq : 0
    for (const t of snap.tasks ?? []) {
      this.tasks.set(t.taskId, t)
      this.idemIndex.set(`${t.organizationId}::${t.idempotencyKey}`, t.taskId)
      const n = Number(t.taskId.replace(/^task_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    for (const h of snap.handovers ?? []) {
      this.handovers.set(h.handoverId, h)
      const n = Number(h.handoverId.replace(/^ho_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    this.seq = maxSeq
  }

  getTask(taskId: string): InterdepartmentalTask | undefined {
    return this.tasks.get(taskId)
  }

  getHandover(handoverId: string): DepartmentHandover | undefined {
    return this.handovers.get(handoverId)
  }

  listHandovers(opts?: { organizationId?: string; patientUserId?: string }): DepartmentHandover[] {
    return [...this.handovers.values()].filter((h) => {
      if (opts?.organizationId && h.organizationId !== opts.organizationId) return false
      if (opts?.patientUserId && h.patientUserId !== opts.patientUserId) return false
      return true
    })
  }

  /**
   * Authorizes a clinical order and dispatches it to the destination department worklist.
   * - Rejects unreviewed AI suggestions (proposedByAi && !clinicianAuthorized).
   * - Enforces idempotency so duplicate lab orders, prescriptions, or charges cannot be created.
   * - Medication orders need a medicine name and pass the allergy and duplicate checks below.
   */
  authorizeOrder(input: {
    readonly idempotencyKey: string
    readonly organizationId: string
    readonly episodeId: string
    readonly encounterId: string
    readonly patientUserId: string
    readonly orderType: OrderType
    readonly sourceDepartment: ClinicalDepartment
    readonly destinationDepartment: ClinicalDepartment
    readonly description: string
    readonly medicationGeneric?: string
    /** Allergies on the patient's record, plus any the doctor just heard from the patient. */
    readonly patientAllergies?: readonly string[]
    readonly allergyStatement?: AllergyStatement
    readonly allergyNote?: string
    /** The doctor saw that this medicine was already dispensed in this visit and wants it again. */
    readonly repeatReviewed?: boolean
    readonly proposedByAi?: boolean
    readonly clinicianAuthorized: boolean
    readonly clinicianUserId: string
    readonly priority?: 'routine' | 'urgent' | 'critical'
    readonly nowMs: number
  }): OrchestrationResult<InterdepartmentalTask> {
    if (!input.clinicianAuthorized || !input.clinicianUserId.trim()) {
      return { ok: false, status: 403, error: 'clinician_authorization_required' }
    }
    const key = input.idempotencyKey.trim()
    if (!key) return { ok: false, status: 400, error: 'idempotency_key_required' }

    const existingId = this.idemIndex.get(`${input.organizationId}::${key}`)
    if (existingId) {
      const existing = this.tasks.get(existingId)
      // A replay is the same order again. The same key on another patient or another content is refused:
      // answering with the first order would tell the doctor that this patient's order was placed.
      if (existing) return isSameOrder(existing, input) ? { ok: true, data: existing, idempotentReplay: true } : { ok: false, status: 409, error: 'idempotency_key_reused' }
    }

    const isMedication = isMedicationOrder(input)
    let allergyCheck: AllergyCheck | undefined
    if (isMedication) {
      const med = input.medicationGeneric?.trim().toLowerCase() ?? ''
      if (!med) return { ok: false, status: 400, error: 'medication_name_required' }
      const allergy = checkMedicationAllergy({
        medication: med,
        known: input.patientAllergies ?? [],
        statement: input.allergyStatement,
        note: input.allergyNote,
      })
      if (!allergy.ok) return { ok: false, status: 409, error: allergy.error }
      allergyCheck = allergy.check
      const same = [...this.tasks.values()].filter(
        (t) =>
          t.patientUserId === input.patientUserId &&
          t.encounterId === input.encounterId &&
          t.state !== 'CANCELLED' &&
          t.medicationGeneric?.trim().toLowerCase() === med,
      )
      const handedOver = (t: InterdepartmentalTask) => t.state === 'DISPENSED' || t.state === 'COMPLETED'
      if (same.some((t) => !handedOver(t))) return { ok: false, status: 409, error: 'therapeutic_duplication_blocked' }
      if (same.length > 0 && !input.repeatReviewed) return { ok: false, status: 409, error: 'repeat_medication_review_required' }
    }

    const taskId = `task_${++this.seq}`
    const task: InterdepartmentalTask = {
      taskId,
      idempotencyKey: key,
      organizationId: input.organizationId,
      episodeId: input.episodeId,
      encounterId: input.encounterId,
      patientUserId: input.patientUserId,
      orderType: input.orderType,
      sourceDepartment: input.sourceDepartment,
      destinationDepartment: input.destinationDepartment,
      description: input.description,
      medicationGeneric: input.medicationGeneric?.trim() || undefined,
      allergyCheck,
      authorizedByClinicianId: input.clinicianUserId,
      proposedByAi: Boolean(input.proposedByAi),
      priority: input.priority ?? 'routine',
      state: 'PENDING',
      createdAtMs: input.nowMs,
      updatedAtMs: input.nowMs,
    }
    this.tasks.set(taskId, task)
    this.idemIndex.set(`${input.organizationId}::${key}`, taskId)
    return { ok: true, data: task }
  }

  /**
   * Moves an order along. A medicine is handed out, another order gets a result, and a critical result can only be
   * closed after a doctor acknowledged it. A recorded result is never overwritten here.
   */
  completeLabOrPharmacyTask(input: {
    readonly taskId: string
    readonly actorUserId: string
    readonly nextState: OrderStep
    readonly resultSummary?: string
    readonly criticalValue?: boolean
    readonly nowMs: number
  }): OrchestrationResult<InterdepartmentalTask> {
    const cur = this.tasks.get(input.taskId)
    if (!cur) return { ok: false, status: 404, error: 'task_not_found' }
    if (!ORDER_STEPS.includes(input.nextState)) return { ok: false, status: 400, error: 'invalid_order_state' }
    if (input.nextState === cur.state) {
      const changes =
        (input.resultSummary !== undefined && input.resultSummary !== cur.resultSummary) ||
        (input.criticalValue !== undefined && input.criticalValue !== Boolean(cur.criticalValue))
      return changes ? { ok: false, status: 409, error: 'order_result_already_recorded' } : { ok: true, data: cur, idempotentReplay: true }
    }
    const next = isMedicationOrder(cur) ? MEDICATION_NEXT : RESULT_NEXT
    if (!next[cur.state].includes(input.nextState)) {
      return { ok: false, status: 409, error: `invalid_order_transition_${cur.state}_to_${input.nextState}` }
    }
    // The caller can raise the critical flag, never lower it, and only with the result itself.
    const recordsResult = input.nextState === 'RESULT_VERIFIED'
    if (!recordsResult && (input.resultSummary !== undefined || input.criticalValue !== undefined)) {
      return { ok: false, status: 409, error: 'result_belongs_to_result_verified' }
    }
    if (input.nextState === 'COMPLETED' && cur.criticalValue && !cur.acknowledgedByClinicianId) {
      return { ok: false, status: 409, error: 'critical_result_needs_physician' }
    }
    const updated: InterdepartmentalTask = {
      ...cur,
      state: input.nextState,
      resultSummary: recordsResult ? input.resultSummary : cur.resultSummary,
      criticalValue: Boolean(cur.criticalValue || input.criticalValue) || undefined,
      acknowledgedByClinicianId: input.nextState === 'PHYSICIAN_ACKNOWLEDGED' ? input.actorUserId : cur.acknowledgedByClinicianId,
      billedChargeId: input.nextState === 'DISPENSED' ? (cur.billedChargeId ?? `chg_${cur.taskId}`) : cur.billedChargeId,
      updatedAtMs: input.nowMs,
    }
    this.tasks.set(cur.taskId, updated)
    return { ok: true, data: updated }
  }

  listDepartmentWorklist(organizationId: string, department?: ClinicalDepartment): InterdepartmentalTask[] {
    return [...this.tasks.values()].filter(
      (t) => t.organizationId === organizationId && (department === undefined || t.destinationDepartment === department),
    )
  }

  listPatientTasks(patientUserId: string): InterdepartmentalTask[] {
    return [...this.tasks.values()].filter((t) => t.patientUserId === patientUserId)
  }

  createHandover(input: {
    readonly organizationId: string
    readonly episodeId: string
    readonly encounterId: string
    readonly patientUserId: string
    readonly fromDepartment: ClinicalDepartment
    readonly toDepartment: ClinicalDepartment
    readonly sbarSummary: string
    readonly sentByUserId: string
    readonly nowMs: number
  }): DepartmentHandover {
    const handoverId = `ho_${++this.seq}`
    const h: DepartmentHandover = {
      handoverId,
      organizationId: input.organizationId,
      episodeId: input.episodeId,
      encounterId: input.encounterId,
      patientUserId: input.patientUserId,
      fromDepartment: input.fromDepartment,
      toDepartment: input.toDepartment,
      sbarSummary: input.sbarSummary,
      sentByUserId: input.sentByUserId,
      state: 'SENT',
      updatedAtMs: input.nowMs,
    }
    this.handovers.set(handoverId, h)
    return h
  }

  transitionHandover(handoverId: string, nextState: HandoverState, nowMs: number): OrchestrationResult<DepartmentHandover> {
    const cur = this.handovers.get(handoverId)
    if (!cur) return { ok: false, status: 404, error: 'handover_not_found' }
    if (!HANDOVER_NEXT[cur.state].includes(nextState)) {
      return { ok: false, status: 409, error: `invalid_handover_transition_${cur.state}_to_${nextState}` }
    }
    const updated: DepartmentHandover = { ...cur, state: nextState, updatedAtMs: nowMs }
    this.handovers.set(handoverId, updated)
    return { ok: true, data: updated }
  }
}

// ── Constraint-Based Surgery & Operating Theatre Scheduler ────────────────────

export interface SurgicalReadinessChecklist {
  readonly preopWorkupComplete: boolean
  readonly anesthesiaCleared: boolean
  readonly informedConsentSigned: boolean
  readonly whoSignInComplete: boolean
}

export type WhoChecklistStage = 'sign_in' | 'time_out' | 'sign_out'

export type WhoComplianceStatus =
  | 'INCOMPLETE'
  | 'SIGN_IN_COMPLETE'
  | 'TIME_OUT_COMPLETE'
  | 'FULL_3STAGE_WHO_COMPLETE'

export interface WhoStageRecord {
  readonly completed: boolean
  readonly completedByUserId?: string
  readonly completedAtMs?: number
  readonly verifiedItems: readonly string[]
}

export interface ThreeStageWhoChecklist {
  readonly signIn: WhoStageRecord
  readonly timeOut: WhoStageRecord
  readonly signOut: WhoStageRecord
  readonly complianceStatus: WhoComplianceStatus
}

function emptyThreeStageWhoChecklist(): ThreeStageWhoChecklist {
  return {
    signIn: { completed: false, verifiedItems: [] },
    timeOut: { completed: false, verifiedItems: [] },
    signOut: { completed: false, verifiedItems: [] },
    complianceStatus: 'INCOMPLETE',
  }
}

export interface SurgicalCase {
  readonly caseId: string
  readonly organizationId: string
  readonly patientUserId: string
  readonly procedureName: string
  readonly operatingRoomId: string
  readonly surgeonUserId: string
  readonly anesthesiologistUserId: string
  readonly nurseUserIds: readonly string[]
  readonly startMs: number
  readonly endMs: number
  readonly priority: 'elective' | 'urgent' | 'emergency'
  readonly status: 'provisional_scheduled' | 'ready_to_proceed' | 'displaced_pending_reschedule' | 'completed' | 'cancelled'
  readonly readiness: SurgicalReadinessChecklist
  readonly whoChecklist: ThreeStageWhoChecklist
  readonly confirmedByCoordinatorId: string
  /** Keputusan wewenang saat dijadwalkan; tidak ada pada jadwal lama = tidak pernah diperiksa. */
  readonly authorization?: SurgeryAuthorization
  /** Siapa yang menyatakan kesiapan pra-operasi, dan kapan. */
  readonly readinessAttestedBy?: { readonly userId: string; readonly atMs: number }
}

export interface EmergencyDisplacementProposal {
  readonly proposalId: string
  readonly emergencyCaseInput: Omit<SurgicalCase, 'caseId' | 'status' | 'readiness' | 'whoChecklist' | 'confirmedByCoordinatorId' | 'authorization' | 'readinessAttestedBy'>
  readonly affectedConfirmedCaseIds: readonly string[]
  readonly requiresCoordinatorConfirmation: true
  readonly confirmed: boolean
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

/** Galat lama dipertahankan agar klien yang ada tetap mengenalinya. */
function authorizationRefusal(d: ActionDecision): Extract<OrchestrationResult<never>, { ok: false }> | null {
  if (isPermitted(d) || !d.enforced) return null
  return d.reasons.some((r) => r.endsWith('-not-confirmed'))
    ? { ok: false, status: 409, error: 'mandatory_surgical_resources_unavailable' }
    : { ok: false, status: 403, error: 'required_clinical_privileges_missing' }
}

/** Mencatat kejadian keselamatan untuk ditinjau klinisi lain; null = tidak bisa dicatat. */
export type RecordOverride = () => { readonly eventId: string } | null
export type SurgeryAuthorization = ActionDecision & { readonly reviewEventId?: string }

function withOverrideReview(d: ActionDecision, record: RecordOverride | undefined): SurgeryAuthorization | null {
  if (d.decision !== 'EMERGENCY_BREAK_GLASS') return d
  const event = record?.() ?? null
  if (event) return { ...d, reviewEventId: event.eventId }
  return d.enforced ? null : d
}

export interface SurgerySchedulerSnapshot {
  readonly cases: SurgicalCase[]
  readonly proposals: EmergencyDisplacementProposal[]
  readonly seq: number
  /** Wewenang klinis yang dicatat dari keputusan institusi (modules/clinicalSafety/domain/clinicalAuthority). */
  readonly authorities?: AuthorityGrant[]
}

export class SurgerySchedulerManager {
  private readonly cases = new Map<string, SurgicalCase>()
  private readonly proposals = new Map<string, EmergencyDisplacementProposal>()
  private readonly authorities = new Map<string, AuthorityGrant>()
  private seq = 0

  exportSnapshot(): SurgerySchedulerSnapshot {
    return {
      cases: [...this.cases.values()],
      proposals: [...this.proposals.values()],
      seq: this.seq,
      authorities: [...this.authorities.values()],
    }
  }

  hydrateSnapshot(snap: Partial<SurgerySchedulerSnapshot> | undefined): void {
    if (!snap) return
    this.cases.clear()
    this.proposals.clear()
    this.authorities.clear()
    for (const g of snap.authorities ?? []) this.authorities.set(g.id, g)
    let maxSeq = typeof snap.seq === 'number' && Number.isFinite(snap.seq) ? snap.seq : 0
    for (const c of snap.cases ?? []) {
      this.cases.set(c.caseId, { ...c, whoChecklist: c.whoChecklist ?? emptyThreeStageWhoChecklist() })
      const n = Number(c.caseId.replace(/^surg_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    for (const p of snap.proposals ?? []) {
      this.proposals.set(p.proposalId, p)
      const n = Number(p.proposalId.replace(/^eprop_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    this.seq = maxSeq
  }

  listCases(opts?: { organizationId?: string; patientUserId?: string }): SurgicalCase[] {
    return [...this.cases.values()].filter((c) => {
      if (opts?.organizationId && c.organizationId !== opts.organizationId) return false
      if (opts?.patientUserId && c.patientUserId !== opts.patientUserId) return false
      return true
    })
  }

  listAuthorities(organizationId?: string): AuthorityGrant[] {
    return [...this.authorities.values()].filter((g) => !organizationId || g.organizationId === organizationId)
  }

  putAuthority(grant: AuthorityGrant): void {
    this.authorities.set(grant.id, grant)
  }

  /** Pencabutan menambah catatan; wewenang yang pernah ada tidak dihapus dan tidak bisa dihidupkan lagi. */
  revokeAuthority(id: string, revoked: { at: string; by: string; reason: string }): OrchestrationResult<AuthorityGrant> {
    const cur = this.authorities.get(id)
    if (!cur) return { ok: false, status: 404, error: 'authority_not_found' }
    if (cur.revoked) return { ok: false, status: 409, error: 'authority_already_revoked' }
    const updated: AuthorityGrant = { ...cur, revoked }
    this.authorities.set(id, updated)
    return { ok: true, data: updated }
  }

  listProposals(organizationId?: string): EmergencyDisplacementProposal[] {
    return [...this.proposals.values()].filter((p) => !organizationId || p.emergencyCaseInput.organizationId === organizationId)
  }

  scheduleCase(input: {
    readonly organizationId: string
    readonly patientUserId: string
    readonly procedureName: string
    readonly operatingRoomId: string
    readonly surgeonUserId: string
    readonly anesthesiologistUserId: string
    readonly nurseUserIds: readonly string[]
    readonly startMs: number
    readonly endMs: number
    readonly priority: 'elective' | 'urgent' | 'emergency'
    /** Dihitung server dari catatan wewenang; mesin ini tidak menerima pernyataan wewenang dari klien. */
    readonly authorization: ActionDecision
    readonly recordOverride?: RecordOverride
    readonly confirmedByCoordinatorId: string
  }): OrchestrationResult<SurgicalCase> {
    if (input.authorization.decision === 'DENY' || !input.confirmedByCoordinatorId.trim()) {
      return { ok: false, status: 403, error: 'coordinator_confirmation_required' }
    }
    if (input.endMs <= input.startMs) return { ok: false, status: 400, error: 'invalid_time_window' }
    const refused = authorizationRefusal(input.authorization)
    if (refused) return refused

    const activeCases = [...this.cases.values()].filter(
      (c) => c.organizationId === input.organizationId && (c.status === 'provisional_scheduled' || c.status === 'ready_to_proceed'),
    )
    for (const existing of activeCases) {
      if (!overlaps(input.startMs, input.endMs, existing.startMs, existing.endMs)) continue
      if (existing.operatingRoomId === input.operatingRoomId) {
        return { ok: false, status: 409, error: 'operating_room_conflict' }
      }
      const existingStaff = new Set([existing.surgeonUserId, existing.anesthesiologistUserId, ...existing.nurseUserIds])
      const requestedStaff = [input.surgeonUserId, input.anesthesiologistUserId, ...input.nurseUserIds]
      if (requestedStaff.some((s) => existingStaff.has(s))) {
        return { ok: false, status: 409, error: 'surgical_personnel_conflict' }
      }
    }

    // Paling akhir, saat jadwalnya pasti sah: tinjauan darurat tidak boleh dibuat untuk jadwal yang gagal.
    const authorization = withOverrideReview(input.authorization, input.recordOverride)
    if (!authorization) return { ok: false, status: 409, error: 'override_not_recorded' }
    const caseId = `surg_${++this.seq}`
    const created: SurgicalCase = {
      caseId,
      organizationId: input.organizationId,
      patientUserId: input.patientUserId,
      procedureName: input.procedureName,
      operatingRoomId: input.operatingRoomId,
      surgeonUserId: input.surgeonUserId,
      anesthesiologistUserId: input.anesthesiologistUserId,
      nurseUserIds: input.nurseUserIds,
      startMs: input.startMs,
      endMs: input.endMs,
      priority: input.priority,
      status: 'provisional_scheduled',
      readiness: {
        preopWorkupComplete: false,
        anesthesiaCleared: false,
        informedConsentSigned: false,
        whoSignInComplete: false,
      },
      whoChecklist: emptyThreeStageWhoChecklist(),
      confirmedByCoordinatorId: input.confirmedByCoordinatorId,
      authorization,
    }
    this.cases.set(caseId, created)
    return { ok: true, data: created }
  }

  /**
   * Emergency insertion never silently overwrites confirmed cases:
   * creates an explicit displacement proposal requiring authorized coordinator confirmation.
   */
  proposeEmergencyInsertion(input: {
    readonly organizationId: string
    readonly patientUserId: string
    readonly procedureName: string
    readonly operatingRoomId: string
    readonly surgeonUserId: string
    readonly anesthesiologistUserId: string
    readonly nurseUserIds: readonly string[]
    readonly startMs: number
    readonly endMs: number
  }): EmergencyDisplacementProposal {
    const affected = this.displacedBy(input)
    const proposalId = `eprop_${++this.seq}`
    const proposal: EmergencyDisplacementProposal = {
      proposalId,
      emergencyCaseInput: { ...input, priority: 'emergency' },
      affectedConfirmedCaseIds: affected,
      requiresCoordinatorConfirmation: true,
      confirmed: false,
    }
    this.proposals.set(proposalId, proposal)
    return proposal
  }

  private displacedBy(input: Pick<SurgicalCase, 'organizationId' | 'operatingRoomId' | 'startMs' | 'endMs'>): string[] {
    return [...this.cases.values()]
      .filter(
        (c) =>
          c.organizationId === input.organizationId &&
          c.operatingRoomId === input.operatingRoomId &&
          (c.status === 'provisional_scheduled' || c.status === 'ready_to_proceed') &&
          overlaps(input.startMs, input.endMs, c.startMs, c.endMs),
      )
      .map((c) => c.caseId)
  }

  confirmEmergencyProposal(proposalId: string, coordinatorUserId: string, decision: ActionDecision, recordOverride?: RecordOverride): OrchestrationResult<SurgicalCase> {
    const prop = this.proposals.get(proposalId)
    if (!prop) return { ok: false, status: 404, error: 'proposal_not_found' }
    if (!coordinatorUserId.trim()) return { ok: false, status: 403, error: 'coordinator_confirmation_required' }
    if (prop.confirmed) return { ok: false, status: 409, error: 'proposal_already_confirmed' }
    const refused = authorizationRefusal(decision)
    if (refused) return refused
    // Jadwal yang masuk setelah usulan dibuat tidak boleh tergusur diam-diam: koordinator melihat daftarnya dulu.
    if (this.displacedBy(prop.emergencyCaseInput).some((id) => !prop.affectedConfirmedCaseIds.includes(id))) {
      return { ok: false, status: 409, error: 'schedule_changed_since_proposal' }
    }
    const authorization = withOverrideReview(decision, recordOverride)
    if (!authorization) return { ok: false, status: 409, error: 'override_not_recorded' }
    for (const id of prop.affectedConfirmedCaseIds) {
      const c = this.cases.get(id)
      if (c) this.cases.set(id, { ...c, status: 'displaced_pending_reschedule' })
    }
    const caseId = `surg_${++this.seq}`
    const inserted: SurgicalCase = {
      ...prop.emergencyCaseInput,
      caseId,
      status: 'provisional_scheduled',
      readiness: {
        preopWorkupComplete: false,
        anesthesiaCleared: false,
        informedConsentSigned: false,
        whoSignInComplete: false,
      },
      whoChecklist: emptyThreeStageWhoChecklist(),
      confirmedByCoordinatorId: coordinatorUserId,
      authorization,
    }
    this.cases.set(caseId, inserted)
    this.proposals.set(proposalId, { ...prop, confirmed: true })
    return { ok: true, data: inserted }
  }

  /** Sign-In WHO dibaca dari catatan tahapnya sendiri; pernyataan pemanggil tentang itu tidak dipakai. */
  markReadiness(caseId: string, attested: Omit<SurgicalReadinessChecklist, 'whoSignInComplete'>, actor: { readonly userId: string; readonly atMs: number }): OrchestrationResult<SurgicalCase> {
    const cur = this.cases.get(caseId)
    if (!cur) return { ok: false, status: 404, error: 'surgical_case_not_found' }
    if (cur.status !== 'provisional_scheduled') return { ok: false, status: 409, error: 'surgical_case_not_awaiting_readiness' }
    const readiness: SurgicalReadinessChecklist = {
      preopWorkupComplete: attested.preopWorkupComplete,
      anesthesiaCleared: attested.anesthesiaCleared,
      informedConsentSigned: attested.informedConsentSigned,
      whoSignInComplete: (cur.whoChecklist ?? emptyThreeStageWhoChecklist()).signIn.completed,
    }
    const allSafe =
      readiness.preopWorkupComplete &&
      readiness.anesthesiaCleared &&
      readiness.informedConsentSigned &&
      readiness.whoSignInComplete
    if (!allSafe) {
      return { ok: false, status: 409, error: 'mandatory_preop_safety_checks_incomplete' }
    }
    const updated: SurgicalCase = { ...cur, readiness, status: 'ready_to_proceed', readinessAttestedBy: { userId: actor.userId, atMs: actor.atMs } }
    this.cases.set(caseId, updated)
    return { ok: true, data: updated }
  }

  /**
   * Full 3-Stage WHO Surgical Safety Checklist enforcement:
   * - Stage 1 (sign_in): before induction of anesthesia.
   * - Stage 2 (time_out): before skin incision (requires sign_in completed).
   * - Stage 3 (sign_out): before patient leaves OR (requires time_out completed).
   * Pre-op readiness alone NEVER grants FULL_3STAGE_WHO_COMPLETE compliance.
   */
  recordWhoStage(input: {
    readonly caseId: string
    readonly stage: WhoChecklistStage
    readonly verifiedItems: readonly string[]
    readonly actorUserId: string
    readonly nowMs: number
  }): OrchestrationResult<SurgicalCase> {
    const cur = this.cases.get(input.caseId)
    if (!cur) return { ok: false, status: 404, error: 'surgical_case_not_found' }
    const cleaned = [...new Set(input.verifiedItems.map((x) => x.trim()).filter(Boolean))]
    const REQUIRED_ITEMS: Record<WhoChecklistStage, readonly string[]> = {
      sign_in: ['patient_identity_site_consent', 'anesthesia_safety_check', 'pulse_oximeter_functional', 'allergy_airway_bloodloss_assessed'],
      time_out: ['team_introductions', 'patient_site_procedure_reconfirmed', 'antibiotic_prophylaxis_verified', 'critical_events_reviewed'],
      sign_out: ['procedure_recorded', 'sponge_instrument_needle_count', 'specimen_labeled', 'recovery_plan_handed_over'],
    }
    if (!Object.hasOwn(REQUIRED_ITEMS, input.stage)) {
      return { ok: false, status: 400, error: 'invalid_who_stage' }
    }
    const missing = REQUIRED_ITEMS[input.stage].filter((req) => !cleaned.includes(req))
    if (missing.length > 0) {
      return { ok: false, status: 409, error: `who_${input.stage}_incomplete:${missing.join(',')}` }
    }
    const prev = cur.whoChecklist ?? emptyThreeStageWhoChecklist()
    if (input.stage === 'time_out' && !prev.signIn.completed) {
      return { ok: false, status: 409, error: 'who_sign_in_required_before_time_out' }
    }
    if (input.stage === 'sign_out' && !prev.timeOut.completed) {
      return { ok: false, status: 409, error: 'who_time_out_required_before_sign_out' }
    }
    const rec: WhoStageRecord = {
      completed: true,
      completedByUserId: input.actorUserId,
      completedAtMs: input.nowMs,
      verifiedItems: cleaned,
    }
    const nextChecklist: ThreeStageWhoChecklist =
      input.stage === 'sign_in'
        ? { ...prev, signIn: rec, complianceStatus: prev.signOut.completed ? 'FULL_3STAGE_WHO_COMPLETE' : prev.timeOut.completed ? 'TIME_OUT_COMPLETE' : 'SIGN_IN_COMPLETE' }
        : input.stage === 'time_out'
          ? { ...prev, timeOut: rec, complianceStatus: prev.signOut.completed ? 'FULL_3STAGE_WHO_COMPLETE' : 'TIME_OUT_COMPLETE' }
          : { ...prev, signOut: rec, complianceStatus: 'FULL_3STAGE_WHO_COMPLETE' }

    const nextReadiness: SurgicalReadinessChecklist =
      input.stage === 'sign_in' ? { ...cur.readiness, whoSignInComplete: true } : cur.readiness
    const nextStatus: SurgicalCase['status'] =
      input.stage === 'sign_out' ? 'completed' : cur.status
    const updated: SurgicalCase = {
      ...cur,
      readiness: nextReadiness,
      whoChecklist: nextChecklist,
      status: nextStatus,
    }
    this.cases.set(cur.caseId, updated)
    return { ok: true, data: updated }
  }

  getCase(caseId: string): SurgicalCase | undefined {
    return this.cases.get(caseId)
  }

  getProposal(proposalId: string): EmergencyDisplacementProposal | undefined {
    return this.proposals.get(proposalId)
  }
}

// ── Scientific Publishing, Verifier Center & Rights-Gated Journal Marketplace ─

export type ManuscriptState =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'EDITORIAL_SCREENING'
  | 'REVIEWER_ASSIGNMENT'
  | 'PEER_REVIEW'
  | 'REVISION'
  | 'EDITORIAL_DECISION'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'RETRACTED'

export interface ScientificReviewRecord {
  readonly reviewId: string
  readonly reviewerUserId: string
  readonly reviewerRole: 'medical_verifier' | 'methodological_reviewer'
  readonly strSipVerified: boolean
  readonly coiDeclared: boolean
  readonly authoredBy: 'human_reviewer' | 'ai_assistant'
  readonly recommendation: 'accept' | 'minor_revision' | 'major_revision' | 'reject'
  readonly notes: string
  readonly signedAtMs: number
}

export interface ManuscriptRecord {
  readonly manuscriptId: string
  readonly authorUserId: string
  readonly title: string
  readonly licenseType: 'CC-BY-4.0' | 'CC0-1.0' | 'ALL_RIGHTS_RESERVED_LICENSED' | 'UNLICENSED_THIRD_PARTY'
  readonly distributionRightsAuthorized: boolean
  readonly priceIdr: number
  readonly state: ManuscriptState
  readonly reviews: readonly ScientificReviewRecord[]
  readonly editorDecisionByUserId?: string
  readonly createdAtMs: number
}

export interface PurchaseEntitlement {
  readonly entitlementId: string
  readonly userId: string
  readonly manuscriptId: string
  readonly serverVerifiedPaymentId: string
  readonly grantedAtMs: number
}

export interface PublishingVerifierSnapshot {
  readonly manuscripts: ManuscriptRecord[]
  readonly entitlements: PurchaseEntitlement[]
  readonly seq: number
}

export class PublishingVerifierManager {
  private readonly manuscripts = new Map<string, ManuscriptRecord>()
  private readonly entitlements = new Map<string, PurchaseEntitlement>()
  private seq = 0

  exportSnapshot(): PublishingVerifierSnapshot {
    return {
      manuscripts: [...this.manuscripts.values()],
      entitlements: [...this.entitlements.values()],
      seq: this.seq,
    }
  }

  hydrateSnapshot(snap: Partial<PublishingVerifierSnapshot> | undefined): void {
    if (!snap) return
    this.manuscripts.clear()
    this.entitlements.clear()
    let maxSeq = typeof snap.seq === 'number' && Number.isFinite(snap.seq) ? snap.seq : 0
    for (const m of snap.manuscripts ?? []) {
      this.manuscripts.set(m.manuscriptId, m)
      const n = Number(m.manuscriptId.replace(/^ms_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    for (const e of snap.entitlements ?? []) {
      this.entitlements.set(`${e.userId}::${e.manuscriptId}`, e)
      const n = Number(e.entitlementId.replace(/^ent_/, ''))
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n
    }
    this.seq = maxSeq
  }

  getManuscript(manuscriptId: string): ManuscriptRecord | undefined {
    return this.manuscripts.get(manuscriptId)
  }

  /**
   * Naskah yang boleh dibaca penampil: yang sudah terbit, miliknya sendiri, dan — bagi penelaah
   * (VERIFIER_ROLES di httpRoutes) — antrean telaah milik orang lain. Antrean ini TIDAK menambah
   * wewenang: recordIndependentReview sudah mengizinkan penelaah bukan-penulis menelaah naskah mana
   * pun, jadi tanpa daftar ini penelaah punya izin menelaah tetapi tidak punya cara menemukan
   * naskahnya. Keadaan yang sudah selesai (ditolak, ditarik, dicabut) tidak masuk antrean.
   */
  listManuscripts(viewerUserId?: string, viewerIsReviewer = false): ManuscriptRecord[] {
    const ANTREAN_TELAAH: ReadonlySet<ManuscriptRecord['state']> = new Set([
      'SUBMITTED', 'EDITORIAL_SCREENING', 'REVIEWER_ASSIGNMENT', 'PEER_REVIEW', 'REVISION', 'EDITORIAL_DECISION',
    ])
    return [...this.manuscripts.values()].filter((m) => {
      if (m.state === 'PUBLISHED') return true
      if (Boolean(viewerUserId) && m.authorUserId === viewerUserId) return true
      return viewerIsReviewer && Boolean(viewerUserId) && m.authorUserId !== viewerUserId && ANTREAN_TELAAH.has(m.state)
    })
  }

  submitManuscript(input: {
    readonly authorUserId: string
    readonly title: string
    readonly licenseType: ManuscriptRecord['licenseType']
    readonly distributionRightsAuthorized: boolean
    readonly priceIdr: number
    readonly nowMs: number
  }): OrchestrationResult<ManuscriptRecord> {
    if ((input.licenseType === 'CC-BY-4.0' || input.licenseType === 'CC0-1.0') && input.priceIdr > 0) {
      return { ok: false, status: 400, error: 'open_access_cannot_be_paywalled' }
    }
    if (input.priceIdr > 0 && !input.distributionRightsAuthorized) {
      return { ok: false, status: 403, error: 'distribution_rights_missing' }
    }
    const manuscriptId = `ms_${++this.seq}`
    const rec: ManuscriptRecord = {
      manuscriptId,
      authorUserId: input.authorUserId,
      title: input.title,
      licenseType: input.licenseType,
      distributionRightsAuthorized: input.distributionRightsAuthorized,
      priceIdr: input.priceIdr,
      state: 'SUBMITTED',
      reviews: [],
      createdAtMs: input.nowMs,
    }
    this.manuscripts.set(manuscriptId, rec)
    return { ok: true, data: rec }
  }

  recordIndependentReview(input: {
    readonly manuscriptId: string
    readonly reviewerUserId: string
    readonly reviewerRole: 'medical_verifier' | 'methodological_reviewer'
    readonly strSipVerified: boolean
    readonly coiDeclared: boolean
    readonly authoredBy: 'human_reviewer' | 'ai_assistant'
    readonly recommendation: ScientificReviewRecord['recommendation']
    readonly notes: string
    readonly nowMs: number
  }): OrchestrationResult<ManuscriptRecord> {
    const ms = this.manuscripts.get(input.manuscriptId)
    if (!ms) return { ok: false, status: 404, error: 'manuscript_not_found' }
    if (ms.authorUserId === input.reviewerUserId) {
      return { ok: false, status: 403, error: 'self_verification_forbidden' }
    }
    if (input.authoredBy !== 'human_reviewer') {
      return { ok: false, status: 403, error: 'ai_cannot_impersonate_human_verifier' }
    }
    if (!input.coiDeclared) {
      return { ok: false, status: 400, error: 'conflict_of_interest_declaration_required' }
    }
    if (input.reviewerRole === 'medical_verifier' && !input.strSipVerified) {
      return { ok: false, status: 403, error: 'medical_verifier_str_sip_required' }
    }
    const review: ScientificReviewRecord = {
      reviewId: `rev_${++this.seq}`,
      reviewerUserId: input.reviewerUserId,
      reviewerRole: input.reviewerRole,
      strSipVerified: input.strSipVerified,
      coiDeclared: input.coiDeclared,
      authoredBy: 'human_reviewer',
      recommendation: input.recommendation,
      notes: input.notes,
      signedAtMs: input.nowMs,
    }
    const updated: ManuscriptRecord = { ...ms, state: 'PEER_REVIEW', reviews: [...ms.reviews, review] }
    this.manuscripts.set(ms.manuscriptId, updated)
    return { ok: true, data: updated }
  }

  recordEditorialDecision(input: {
    readonly manuscriptId: string
    readonly editorUserId: string
    readonly decision: 'PUBLISHED' | 'REVISION' | 'REJECTED'
  }): OrchestrationResult<ManuscriptRecord> {
    const ms = this.manuscripts.get(input.manuscriptId)
    if (!ms) return { ok: false, status: 404, error: 'manuscript_not_found' }
    if (ms.authorUserId === input.editorUserId) {
      return { ok: false, status: 403, error: 'self_editorial_decision_forbidden' }
    }
    if (input.decision === 'PUBLISHED') {
      const hasIndependentHumanReview = ms.reviews.some((r) => r.authoredBy === 'human_reviewer' && r.reviewerUserId !== ms.authorUserId)
      if (!hasIndependentHumanReview) {
        return { ok: false, status: 409, error: 'independent_human_review_required_before_publish' }
      }
    }
    const updated: ManuscriptRecord = { ...ms, state: input.decision, editorDecisionByUserId: input.editorUserId }
    this.manuscripts.set(ms.manuscriptId, updated)
    return { ok: true, data: updated }
  }

  grantPurchaseEntitlement(input: {
    readonly userId: string
    readonly manuscriptId: string
    readonly serverVerifiedPaymentId: string
    readonly paymentConfirmedByServer: boolean
    readonly nowMs: number
  }): OrchestrationResult<PurchaseEntitlement> {
    const ms = this.manuscripts.get(input.manuscriptId)
    if (!ms || ms.state !== 'PUBLISHED') return { ok: false, status: 404, error: 'published_article_not_found' }
    if (!ms.distributionRightsAuthorized) return { ok: false, status: 403, error: 'distribution_rights_missing' }
    if (!input.paymentConfirmedByServer || !input.serverVerifiedPaymentId.trim()) {
      return { ok: false, status: 403, error: 'server_payment_verification_required' }
    }
    const key = `${input.userId}::${input.manuscriptId}`
    const existing = this.entitlements.get(key)
    if (existing) return { ok: true, data: existing, idempotentReplay: true }
    const ent: PurchaseEntitlement = {
      entitlementId: `ent_${++this.seq}`,
      userId: input.userId,
      manuscriptId: input.manuscriptId,
      serverVerifiedPaymentId: input.serverVerifiedPaymentId,
      grantedAtMs: input.nowMs,
    }
    this.entitlements.set(key, ent)
    return { ok: true, data: ent }
  }

  canReadArticle(userId: string, manuscriptId: string): { readonly allowed: boolean; readonly reason: string } {
    const ms = this.manuscripts.get(manuscriptId)
    if (!ms) return { allowed: false, reason: 'not_found' }
    if (ms.state !== 'PUBLISHED') {
      if (ms.authorUserId === userId) return { allowed: true, reason: 'author_draft_access' }
      return { allowed: false, reason: 'confidential_unpublished_manuscript' }
    }
    if (ms.priceIdr === 0 || ms.licenseType === 'CC-BY-4.0' || ms.licenseType === 'CC0-1.0') {
      return { allowed: true, reason: 'open_access' }
    }
    if (this.entitlements.has(`${userId}::${manuscriptId}`)) {
      return { allowed: true, reason: 'verified_purchase_entitlement' }
    }
    return { allowed: false, reason: 'entitlement_required' }
  }
}

// Canonical Patient Journey Closure Safety, Closed-Loop External Referral,
// Multi-Role Separation-of-Duties, and Clinical Quality & Alert-Fatigue Engine.
// Implements non-negotiable invariants from Supreme Directive Sections 04, 15, 29, 48 & 49.
// Pure deterministic TypeScript — zero UI imports, zero fabricated metrics, zero synthetic connectivity.

export type CareJourneyType = 'outpatient' | 'inpatient' | 'emergency' | 'surgical'

export type CareJourneyStage =
  | 'booking'
  | 'registration'
  | 'triage'
  | 'waiting_line'
  | 'consultation'
  | 'investigation'
  | 'treatment'
  | 'surgery_prep'
  | 'operation'
  | 'recovery_pacu'
  | 'ward_or_icu'
  | 'discharge_planning'
  | 'completed'
  | 'cancelled'
  | 'escalated_emergency'

export interface JourneyCriticalResult {
  readonly resultId: string
  readonly category: 'lab' | 'radiology' | 'ecg' | 'pathology'
  readonly summary: string
  readonly isSafetyCritical: boolean
  readonly acknowledgedByClinicianId: string | null
  readonly acknowledgedAtIso: string | null
}

export interface JourneyHandoverItem {
  readonly handoverId: string
  readonly fromDepartment: string
  readonly toDepartment: string
  readonly requiredForClosure: boolean
  readonly state: 'sent' | 'received' | 'acknowledged' | 'accepted' | 'actioned'
}

export interface JourneyClosureException {
  readonly clinicianId: string
  readonly reason: string
  readonly recordedAtIso: string
}

export interface CareJourneyRecord {
  readonly journeyId: string
  readonly patientId: string
  readonly episodeId: string
  readonly encounterIds: readonly string[]
  readonly journeyType: CareJourneyType
  readonly currentStage: CareJourneyStage
  readonly criticalResults: readonly JourneyCriticalResult[]
  readonly handovers: readonly JourneyHandoverItem[]
  readonly medicationReconciliationComplete: boolean
  readonly dischargeSummarySigned: boolean
  readonly authorizedException?: JourneyClosureException
}

export interface JourneyClosureEvaluation {
  readonly canComplete: boolean
  readonly usedDocumentedException: boolean
  readonly blockingReasons: readonly string[]
  readonly unacknowledgedCriticalResultIds: readonly string[]
  readonly incompleteHandoverIds: readonly string[]
}

export function evaluateJourneyClosureReadiness(journey: CareJourneyRecord): JourneyClosureEvaluation {
  const unacknowledgedCriticalResultIds = journey.criticalResults
    .filter((r) => r.isSafetyCritical && (!r.acknowledgedByClinicianId || !r.acknowledgedAtIso))
    .map((r) => r.resultId)

  const incompleteHandoverIds = journey.handovers
    .filter((h) => h.requiredForClosure && h.state !== 'accepted' && h.state !== 'actioned')
    .map((h) => h.handoverId)

  const blockingReasons: string[] = []
  if (journey.encounterIds.length === 0) {
    blockingReasons.push('At least one linked encounter identifier is required before journey closure.')
  }
  if (unacknowledgedCriticalResultIds.length > 0) {
    blockingReasons.push(`Unacknowledged safety-critical result(s): ${unacknowledgedCriticalResultIds.join(', ')}`)
  }
  if (incompleteHandoverIds.length > 0) {
    blockingReasons.push(`Required clinical handover(s) not yet accepted/actioned: ${incompleteHandoverIds.join(', ')}`)
  }
  if (!journey.medicationReconciliationComplete) {
    blockingReasons.push('Medication reconciliation at care transition is not yet completed.')
  }
  if (!journey.dischargeSummarySigned) {
    blockingReasons.push('Authorized clinician discharge/closure summary is not yet signed.')
  }

  const hasValidException = Boolean(
    journey.authorizedException &&
      journey.authorizedException.clinicianId.trim().length > 0 &&
      journey.authorizedException.reason.trim().length >= 12 &&
      journey.authorizedException.recordedAtIso.trim().length > 0,
  )

  if (blockingReasons.length === 0) {
    return {
      canComplete: true,
      usedDocumentedException: false,
      blockingReasons: [],
      unacknowledgedCriticalResultIds,
      incompleteHandoverIds,
    }
  }

  return {
    canComplete: hasValidException,
    usedDocumentedException: hasValidException,
    blockingReasons,
    unacknowledgedCriticalResultIds,
    incompleteHandoverIds,
  }
}

// ─── Section 29: External Referral & Transfer Readiness ───────────────────────

export type ExternalReferralStatus =
  | 'draft'
  | 'documents_incomplete'
  | 'awaiting_receiving_confirmation'
  | 'accepted_by_receiving_facility'
  | 'in_transit'
  | 'handover_completed'
  | 'declined_or_rerouted'

export interface ExternalReferralChecklist {
  readonly referralId: string
  readonly patientId: string
  readonly encounterId: string
  readonly receivingInstitution: string
  readonly referralReason: string
  readonly patientStability: 'stable' | 'guarded' | 'critical'
  readonly transportModality: 'private' | 'basic_ambulance' | 'als_ambulance' | 'air_evac'
  readonly escortAssigned: string | null
  readonly hasCoverLetter: boolean
  readonly hasClinicalSummary: boolean
  readonly hasTransferSummary: boolean
  readonly hasSerialEcgIfCardiac: boolean
  readonly hasLabAndImagingPacket: boolean
  readonly hasMedicationList: boolean
  readonly receivingConfirmation?: {
    readonly confirmationId: string
    readonly receivingClinicianOrDesk: string
    readonly confirmedAtIso: string
    readonly channel: 'sisrute_authorized' | 'hospital_direct_desk' | 'spgdt_119'
  }
  readonly sisruteAdapterConfigured: boolean
}

export interface ExternalReferralAssessment {
  readonly status: ExternalReferralStatus
  readonly acceptedByReceivingFacility: boolean
  readonly missingMandatoryItems: readonly string[]
  readonly sisruteConnectivityStatus: 'AUTHORIZED_CONFIGURED' | 'NOT_CONFIGURED_REQUIRES_AUTHORIZED_INSTITUTIONAL_CREDENTIALS'
  readonly transportSafetyWarning: string | null
}

export function evaluateExternalReferralReadiness(input: ExternalReferralChecklist): ExternalReferralAssessment {
  const missing: string[] = []
  if (!input.receivingInstitution.trim()) missing.push('receivingInstitution')
  if (!input.referralReason.trim()) missing.push('referralReason')
  if (!input.hasCoverLetter) missing.push('referralCoverLetter')
  if (!input.hasClinicalSummary) missing.push('clinicalSummary')
  if (!input.hasTransferSummary) missing.push('transferSummary')
  if (!input.hasLabAndImagingPacket) missing.push('labAndImagingPacket')
  if (!input.hasMedicationList) missing.push('medicationDocumentation')
  if (!input.hasSerialEcgIfCardiac) missing.push('serialEcgVerification')
  if (input.patientStability !== 'stable' && !input.escortAssigned?.trim()) {
    missing.push('qualifiedClinicalEscort')
  }

  const transportSafetyWarning =
    input.patientStability === 'critical' && input.transportModality === 'private'
      ? 'Critical patient stability requires ALS/critical-care ambulance escort; private transport is clinically unsafe.'
      : null

  // Anti-fabrication law: NEVER mark an external referral accepted without authoritative receiving confirmation.
  const hasAuthoritativeConfirmation = Boolean(
    input.receivingConfirmation &&
      input.receivingConfirmation.confirmationId.trim().length >= 4 &&
      input.receivingConfirmation.receivingClinicianOrDesk.trim().length >= 2 &&
      input.receivingConfirmation.confirmedAtIso.trim().length > 0,
  )

  const sisruteConnectivityStatus = input.sisruteAdapterConfigured
    ? 'AUTHORIZED_CONFIGURED'
    : 'NOT_CONFIGURED_REQUIRES_AUTHORIZED_INSTITUTIONAL_CREDENTIALS'

  let status: ExternalReferralStatus
  if (missing.length > 0) {
    status = 'documents_incomplete'
  } else if (!hasAuthoritativeConfirmation) {
    status = 'awaiting_receiving_confirmation'
  } else {
    status = 'accepted_by_receiving_facility'
  }

  return {
    status,
    acceptedByReceivingFacility: status === 'accepted_by_receiving_facility',
    missingMandatoryItems: missing,
    sisruteConnectivityStatus,
    transportSafetyWarning,
  }
}

// ─── Section 04: Multi-Role Separation-of-Duties Policy Evaluator ─────────────

export type WorkspaceRoleFamily =
  | 'owner'
  | 'enterprise_admin'
  | 'org_admin'
  | 'dokter'
  | 'perawat'
  | 'farmasi'
  | 'lab_staff'
  | 'radiology_staff'
  | 'surgical_coordinator'
  | 'verifikator'
  | 'editor'
  | 'researcher'
  | 'pasien'
  | 'caregiver'

export type PrivilegedAction =
  | 'platform_admin_config'
  | 'prescribe_or_sign_clinical_order'
  | 'open_institutional_emr'
  | 'verify_scientific_manuscript'
  | 'view_personal_health'

export interface RolePolicyContext {
  readonly activeRole: WorkspaceRoleFamily
  readonly verifiedStrSipDoctor: boolean
  readonly verifiedVerifierCredentials: boolean
  readonly hasPatientCareRelationship: boolean
  readonly emergencyBreakGlassJustified: boolean
  readonly isOwnPatientRecord: boolean
}

export interface RolePolicyDecision {
  readonly allowed: boolean
  readonly reason: string
  readonly auditRequired: boolean
}

export function evaluateWorkspaceRolePolicy(
  action: PrivilegedAction,
  ctx: RolePolicyContext,
): RolePolicyDecision {
  if (action === 'platform_admin_config') {
    const allowed = ctx.activeRole === 'owner' || ctx.activeRole === 'enterprise_admin'
    return {
      allowed,
      reason: allowed ? 'Authorized enterprise administration scope.' : 'Enterprise admin or owner role required.',
      auditRequired: true,
    }
  }

  if (action === 'prescribe_or_sign_clinical_order') {
    // Owner status NEVER authorizes clinical practice without an independent verified doctor STR/SIP credential.
    if (ctx.activeRole !== 'dokter') {
      return {
        allowed: false,
        reason: `Role '${ctx.activeRole}' does not authorize clinical prescribing or signing orders; active verified physician role required.`,
        auditRequired: true,
      }
    }
    if (!ctx.verifiedStrSipDoctor) {
      return {
        allowed: false,
        reason: 'Verified active STR and SIP credentials are mandatory before signing clinical orders.',
        auditRequired: true,
      }
    }
    if (!ctx.hasPatientCareRelationship && !ctx.emergencyBreakGlassJustified) {
      return {
        allowed: false,
        reason: 'Active patient-care relationship or audited emergency break-glass justification is required.',
        auditRequired: true,
      }
    }
    return {
      allowed: true,
      reason: ctx.emergencyBreakGlassJustified
        ? 'Authorized under time-bounded emergency break-glass clinical protocol.'
        : 'Authorized verified physician with active care relationship.',
      auditRequired: true,
    }
  }

  if (action === 'open_institutional_emr') {
    // Scientific verifiers, owners, and admins do NOT receive blanket EMR access.
    if (ctx.activeRole === 'verifikator' || ctx.activeRole === 'owner' || ctx.activeRole === 'enterprise_admin') {
      return {
        allowed: false,
        reason: `Role '${ctx.activeRole}' is segregated from institutional patient EMR records.`,
        auditRequired: true,
      }
    }
    if (ctx.activeRole === 'pasien' && ctx.isOwnPatientRecord) {
      return { allowed: true, reason: 'Patient accessing own longitudinal clinical record.', auditRequired: false }
    }
    const clinicalRoles: ReadonlySet<WorkspaceRoleFamily> = new Set([
      'dokter', 'perawat', 'farmasi', 'lab_staff', 'radiology_staff', 'surgical_coordinator',
    ])
    if (!clinicalRoles.has(ctx.activeRole)) {
      return { allowed: false, reason: 'Clinical role required for institutional EMR access.', auditRequired: true }
    }
    if (!ctx.hasPatientCareRelationship && !ctx.emergencyBreakGlassJustified) {
      return {
        allowed: false,
        reason: 'Doctor/staff status alone does not grant access to unassigned patient records; care relationship or audited break-glass required.',
        auditRequired: true,
      }
    }
    return {
      allowed: true,
      reason: ctx.emergencyBreakGlassJustified
        ? 'Break-glass emergency EMR access granted with mandatory audit.'
        : 'Authorized care-team access.',
      auditRequired: true,
    }
  }

  if (action === 'verify_scientific_manuscript') {
    if (ctx.activeRole !== 'verifikator' || !ctx.verifiedVerifierCredentials) {
      return {
        allowed: false,
        reason: 'Verified independent scientific verifier credentials (STR/SIP + COI check) required.',
        auditRequired: true,
      }
    }
    return { allowed: true, reason: 'Authorized scientific verification workspace.', auditRequired: true }
  }

  return {
    allowed: ctx.isOwnPatientRecord,
    reason: ctx.isOwnPatientRecord ? 'Personal health workspace authorized for self.' : 'Cannot access another user personal health workspace.',
    auditRequired: false,
  }
}

// ─── Section 48 & 49: Clinical Alert Fatigue & Honest Quality Governance ──────

export type ClinicalAlertTier = 'informational' | 'actionable' | 'safety_critical'

export interface ClinicalAlertInput {
  readonly kind:
    | 'critical_lab_value'
    | 'severe_drug_allergy_conflict'
    | 'wrong_patient_near_miss'
    | 'unacknowledged_urgent_handover'
    | 'therapeutic_duplication'
    | 'pending_lab_followup'
    | 'routine_preventive_reminder'
  readonly detail: string
}

export interface ClassifiedClinicalAlert {
  readonly tier: ClinicalAlertTier
  readonly requiresImmediateAcknowledgement: boolean
  readonly escalateAfterMinutes: number | null
  readonly allowQuietHoursSuppression: boolean
  readonly detail: string
}

export function classifyClinicalAlertTier(input: ClinicalAlertInput): ClassifiedClinicalAlert {
  switch (input.kind) {
    case 'critical_lab_value':
    case 'severe_drug_allergy_conflict':
    case 'wrong_patient_near_miss':
      return {
        tier: 'safety_critical',
        requiresImmediateAcknowledgement: true,
        escalateAfterMinutes: 15,
        allowQuietHoursSuppression: false,
        detail: input.detail,
      }
    case 'unacknowledged_urgent_handover':
    case 'therapeutic_duplication':
    case 'pending_lab_followup':
      return {
        tier: 'actionable',
        requiresImmediateAcknowledgement: false,
        escalateAfterMinutes: 60,
        allowQuietHoursSuppression: false,
        detail: input.detail,
      }
    default:
      return {
        tier: 'informational',
        requiresImmediateAcknowledgement: false,
        escalateAfterMinutes: null,
        allowQuietHoursSuppression: true,
        detail: input.detail,
      }
  }
}

export interface QualityMetricsInput {
  readonly bookingsRequested: number
  readonly bookingsConfirmed: number
  readonly criticalResultsTotal: number
  readonly criticalResultsAcknowledged: number
  readonly dischargesTotal: number
  readonly dischargesWithMedReconciliation: number
  readonly handoversSent: number
  readonly handoversClosedLoop: number
  readonly safetyIncidentsReported: number
  readonly safetyIncidentsWithCapaClosed: number
}

export interface QualityMetricValue {
  readonly ratePct: number | null
  readonly numerator: number
  readonly denominator: number
  readonly insufficientData: boolean
}

function safeRate(numerator: number, denominator: number): QualityMetricValue {
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return { ratePct: null, numerator: Math.max(0, numerator), denominator: 0, insufficientData: true }
  }
  const bounded = Math.max(0, Math.min(numerator, denominator))
  return {
    ratePct: Math.round((bounded / denominator) * 1000) / 10,
    numerator: bounded,
    denominator,
    insufficientData: false,
  }
}

export function computeOperationalQualityMetrics(input: QualityMetricsInput) {
  return {
    bookingCompletionRate: safeRate(input.bookingsConfirmed, input.bookingsRequested),
    criticalResultAcknowledgementRate: safeRate(input.criticalResultsAcknowledged, input.criticalResultsTotal),
    medicationReconciliationRate: safeRate(input.dischargesWithMedReconciliation, input.dischargesTotal),
    closedLoopHandoverRate: safeRate(input.handoversClosedLoop, input.handoversSent),
    safetyIncidentCapaClosureRate: safeRate(input.safetyIncidentsWithCapaClosed, input.safetyIncidentsReported),
    truthClass: 'MEASURED_OPERATIONAL_ONLY' as const,
  }
}

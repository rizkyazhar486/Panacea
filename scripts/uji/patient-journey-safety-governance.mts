import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  classifyClinicalAlertTier,
  computeOperationalQualityMetrics,
  evaluateExternalReferralReadiness,
  evaluateJourneyClosureReadiness,
  evaluateWorkspaceRolePolicy,
} from '../../src/domains/clinical/patientJourneySafetyEngine.ts'

// Section 15: Care journey MUST NOT complete with unacknowledged critical results or unaccepted handover
{
  const blocked = evaluateJourneyClosureReadiness({
    journeyId: 'j-1',
    patientId: 'p-1',
    episodeId: 'ep-1',
    encounterIds: ['enc-1', 'enc-2'],
    journeyType: 'inpatient',
    currentStage: 'discharge_planning',
    criticalResults: [
      {
        resultId: 'lab-crit-k',
        category: 'lab',
        summary: 'Serum Potassium 6.7 mmol/L',
        isSafetyCritical: true,
        acknowledgedByClinicianId: null,
        acknowledgedAtIso: null,
      },
    ],
    handovers: [
      {
        handoverId: 'ho-1',
        fromDepartment: 'emergency',
        toDepartment: 'ward_internal',
        requiredForClosure: true,
        state: 'sent',
      },
    ],
    medicationReconciliationComplete: false,
    dischargeSummarySigned: false,
  })
  assert.equal(blocked.canComplete, false)
  assert.deepEqual(blocked.unacknowledgedCriticalResultIds, ['lab-crit-k'])
  assert.deepEqual(blocked.incompleteHandoverIds, ['ho-1'])
  assert.ok(blocked.blockingReasons.length >= 4)

  // Documented clinician exception unlocks closure with explicit audit marker
  const withException = evaluateJourneyClosureReadiness({
    journeyId: 'j-1',
    patientId: 'p-1',
    episodeId: 'ep-1',
    encounterIds: ['enc-1'],
    journeyType: 'emergency',
    currentStage: 'discharge_planning',
    criticalResults: [
      {
        resultId: 'lab-crit-k',
        category: 'lab',
        summary: 'Pending repeat hemolyzed sample',
        isSafetyCritical: true,
        acknowledgedByClinicianId: null,
        acknowledgedAtIso: null,
      },
    ],
    handovers: [],
    medicationReconciliationComplete: true,
    dischargeSummarySigned: true,
    authorizedException: {
      clinicianId: 'dr-attending-01',
      reason: 'Patient transferred against medical advice after documented verbal risk counseling.',
      recordedAtIso: '2026-12-02T10:00:00Z',
    },
  })
  assert.equal(withException.canComplete, true)
  assert.equal(withException.usedDocumentedException, true)
}

// Section 29: External referral NEVER marked accepted without authoritative confirmation + honest SISRUTE status
{
  const unconfirmed = evaluateExternalReferralReadiness({
    referralId: 'ref-1',
    patientId: 'p-1',
    encounterId: 'enc-1',
    receivingInstitution: 'RSUP Nasional Reference',
    referralReason: 'Primary PCI capability required',
    patientStability: 'critical',
    transportModality: 'private',
    escortAssigned: null,
    hasCoverLetter: true,
    hasClinicalSummary: true,
    hasTransferSummary: true,
    hasSerialEcgIfCardiac: true,
    hasLabAndImagingPacket: true,
    hasMedicationList: true,
    sisruteAdapterConfigured: false,
  })
  assert.equal(unconfirmed.acceptedByReceivingFacility, false)
  assert.equal(unconfirmed.status, 'documents_incomplete')
  assert.ok(unconfirmed.missingMandatoryItems.includes('qualifiedClinicalEscort'))
  assert.ok(unconfirmed.transportSafetyWarning)
  assert.equal(unconfirmed.sisruteConnectivityStatus, 'NOT_CONFIGURED_REQUIRES_AUTHORIZED_INSTITUTIONAL_CREDENTIALS')

  const confirmed = evaluateExternalReferralReadiness({
    referralId: 'ref-2',
    patientId: 'p-1',
    encounterId: 'enc-1',
    receivingInstitution: 'RSUP Nasional Reference',
    referralReason: 'Primary PCI capability required',
    patientStability: 'critical',
    transportModality: 'als_ambulance',
    escortAssigned: 'dr-icu-escort',
    hasCoverLetter: true,
    hasClinicalSummary: true,
    hasTransferSummary: true,
    hasSerialEcgIfCardiac: true,
    hasLabAndImagingPacket: true,
    hasMedicationList: true,
    sisruteAdapterConfigured: false,
    receivingConfirmation: {
      confirmationId: 'IGD-ACC-9942',
      receivingClinicianOrDesk: 'IGD Triage Desk Dr. Pratama',
      confirmedAtIso: '2026-12-02T10:05:00Z',
      channel: 'hospital_direct_desk',
    },
  })
  assert.equal(confirmed.acceptedByReceivingFacility, true)
  assert.equal(confirmed.status, 'accepted_by_receiving_facility')
  assert.equal(confirmed.transportSafetyWarning, null)
}

// Section 04: Strict separation of duties (Owner != Clinical Practice; Doctor != Blanket EMR; Verifier != EMR)
{
  const ownerPrescribe = evaluateWorkspaceRolePolicy('prescribe_or_sign_clinical_order', {
    activeRole: 'owner',
    verifiedStrSipDoctor: false,
    verifiedVerifierCredentials: false,
    hasPatientCareRelationship: true,
    emergencyBreakGlassJustified: false,
    isOwnPatientRecord: false,
  })
  assert.equal(ownerPrescribe.allowed, false)

  const doctorUnassignedEmr = evaluateWorkspaceRolePolicy('open_institutional_emr', {
    activeRole: 'dokter',
    verifiedStrSipDoctor: true,
    verifiedVerifierCredentials: false,
    hasPatientCareRelationship: false,
    emergencyBreakGlassJustified: false,
    isOwnPatientRecord: false,
  })
  assert.equal(doctorUnassignedEmr.allowed, false)

  const verifierEmr = evaluateWorkspaceRolePolicy('open_institutional_emr', {
    activeRole: 'verifikator',
    verifiedStrSipDoctor: true,
    verifiedVerifierCredentials: true,
    hasPatientCareRelationship: false,
    emergencyBreakGlassJustified: false,
    isOwnPatientRecord: false,
  })
  assert.equal(verifierEmr.allowed, false)

  const doctorAssignedOrder = evaluateWorkspaceRolePolicy('prescribe_or_sign_clinical_order', {
    activeRole: 'dokter',
    verifiedStrSipDoctor: true,
    verifiedVerifierCredentials: false,
    hasPatientCareRelationship: true,
    emergencyBreakGlassJustified: false,
    isOwnPatientRecord: false,
  })
  assert.equal(doctorAssignedOrder.allowed, true)
}

// Section 48 & 49: Alert-fatigue stratification & zero-denominator honest metrics
{
  const crit = classifyClinicalAlertTier({ kind: 'critical_lab_value', detail: 'K+ 6.7' })
  assert.equal(crit.tier, 'safety_critical')
  assert.equal(crit.allowQuietHoursSuppression, false)
  assert.equal(crit.requiresImmediateAcknowledgement, true)

  const info = classifyClinicalAlertTier({ kind: 'routine_preventive_reminder', detail: 'Annual dental check' })
  assert.equal(info.tier, 'informational')
  assert.equal(info.allowQuietHoursSuppression, true)

  const emptyMetrics = computeOperationalQualityMetrics({
    bookingsRequested: 0,
    bookingsConfirmed: 0,
    criticalResultsTotal: 0,
    criticalResultsAcknowledged: 0,
    dischargesTotal: 10,
    dischargesWithMedReconciliation: 9,
    handoversSent: 20,
    handoversClosedLoop: 19,
    safetyIncidentsReported: 0,
    safetyIncidentsWithCapaClosed: 0,
  })
  assert.equal(emptyMetrics.bookingCompletionRate.ratePct, null)
  assert.equal(emptyMetrics.bookingCompletionRate.insufficientData, true)
  assert.equal(emptyMetrics.medicationReconciliationRate.ratePct, 90)
  assert.equal(emptyMetrics.closedLoopHandoverRate.ratePct, 95)
}

// Section 03: Evidence-backed Capability Matrix exists and honors epistemic boundaries
{
  assert.ok(existsSync('docs/CAPABILITY_MATRIX_2026_12.md'))
  const md = readFileSync('docs/CAPABILITY_MATRIX_2026_12.md', 'utf8')
  assert.match(md, /BLOCKED \(External/)
  assert.match(md, /IMPLEMENTED \/ TESTED/)
}

console.log('patient-journey-safety-governance: PASS (Sec 03/04/15/29/48/49 safety invariants & capability matrix verified).')

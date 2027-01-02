import assert from 'node:assert/strict'
import { AtomicBookingManager, DepartmentQueueManager } from '../src/modules/orchestration/bookingQueueEngine.js'
import {
  InterdepartmentalWorkflowManager,
  PublishingVerifierManager,
  SurgerySchedulerManager,
} from '../src/modules/orchestration/workflowSurgeryPublishingEngine.js'

const T0 = 1_764_640_000_000

// ── Acceptance Test A & B: Verified doctor booking + atomic single-winner slot lock ──
{
  const booking = new AtomicBookingManager()
  booking.registerProvider({
    providerId: 'dr_siti_cardio',
    organizationId: 'rs_harapan',
    name: 'dr. Siti Rahma, Sp.JP',
    specialty: 'Cardiology',
    verificationStatus: 'str_sip_verified',
    strVerified: true,
    sipActiveAtFacility: true,
    modalities: ['in_person', 'teleconsultation'],
    authorizedFeeIdr: 250_000,
    feeAuthorized: true,
  })
  booking.registerSlot({
    slotId: 'slot_0900',
    organizationId: 'rs_harapan',
    providerId: 'dr_siti_cardio',
    serviceCategory: 'specialist_consultation',
    startsAtIso: '2026-12-03T09:00:00+07:00',
    endsAtIso: '2026-12-03T09:30:00+07:00',
    capacity: 1,
  })

  // Simultaneous exclusive slot race: strictly ONE wins, second rejected 409
  const win = booking.reserveSlotAtomically({ slotId: 'slot_0900', patientUserId: 'pat_a', idempotencyKey: 'k_a', nowMs: T0 })
  const lose = booking.reserveSlotAtomically({ slotId: 'slot_0900', patientUserId: 'pat_b', idempotencyKey: 'k_b', nowMs: T0 + 1 })
  assert.equal(win.ok, true)
  assert.equal(lose.ok, false)
  if (!lose.ok) assert.equal(lose.status, 409)

  // Idempotent retry by pat_a returns identical appointment (Acceptance Test K/L)
  const replay = booking.reserveSlotAtomically({ slotId: 'slot_0900', patientUserId: 'pat_a', idempotencyKey: 'k_a', nowMs: T0 + 2 })
  assert.equal(replay.ok, true)
  if (win.ok && replay.ok) {
    assert.equal(replay.idempotentReplay, true)
    assert.equal(replay.data.appointmentId, win.data.appointmentId)

    // Full outpatient lifecycle: SLOT_HELD -> CONFIRMED -> CHECKED_IN -> IN_SERVICE -> COMPLETED
    const c1 = booking.transitionAppointment({ appointmentId: win.data.appointmentId, nextState: 'CONFIRMED', actorUserId: 'pat_a', nowMs: T0 + 100, paymentVerified: true })
    assert.equal(c1.ok, true)
    const c2 = booking.transitionAppointment({ appointmentId: win.data.appointmentId, nextState: 'CHECKED_IN', actorUserId: 'pat_a', nowMs: T0 + 200 })
    assert.equal(c2.ok, true)
    const c3 = booking.transitionAppointment({ appointmentId: win.data.appointmentId, nextState: 'IN_SERVICE', actorUserId: 'dr_siti_cardio', nowMs: T0 + 300 })
    assert.equal(c3.ok, true)
    const c4 = booking.transitionAppointment({ appointmentId: win.data.appointmentId, nextState: 'COMPLETED', actorUserId: 'dr_siti_cardio', nowMs: T0 + 900 })
    assert.equal(c4.ok, true)
  }

  // Emergency booking never blocked by payment
  booking.registerSlot({
    slotId: 'slot_igd',
    organizationId: 'rs_harapan',
    providerId: 'dr_siti_cardio',
    serviceCategory: 'emergency_igd',
    startsAtIso: '2026-12-03T09:00:00+07:00',
    endsAtIso: '2026-12-03T09:30:00+07:00',
    capacity: 10,
  })
  const igd = booking.reserveSlotAtomically({ slotId: 'slot_igd', patientUserId: 'pat_er', idempotencyKey: 'k_er', nowMs: T0 })
  assert.equal(igd.ok, true)
  if (igd.ok) {
    assert.equal(igd.data.paymentRequired, false)
    assert.equal(igd.data.state, 'CONFIRMED')
  }
}

// ── Digital Queue: Emergency ESI acuity order, public non-identifying codes & honest ETA ──
{
  const queues = new DepartmentQueueManager()
  const tLow = queues.enqueue({ organizationId: 'rs_harapan', department: 'emergency_igd', patientUserId: 'vip_sub_user', esiLevel: 4, nowMs: T0 })
  const tCrit = queues.enqueue({ organizationId: 'rs_harapan', department: 'emergency_igd', patientUserId: 'uninsured_patient', esiLevel: 1, nowMs: T0 + 5000 })

  const boardBefore = queues.getPublicDisplay('rs_harapan', 'emergency_igd', T0 + 6000)
  assert.equal(boardBefore.etaStatus, 'insufficient_samples')
  assert.equal(boardBefore.etaMinMinutes, null)
  assert.deepEqual(boardBefore.waitingTicketCodes, [tCrit.ticketCode, tLow.ticketCode], 'ESI 1 must precede ESI 4 regardless of arrival/payment')
  assert.ok(!JSON.stringify(boardBefore).includes('vip_sub_user'), 'public queue display must never leak patient identifiers')

  const called = queues.staffAction({ organizationId: 'rs_harapan', department: 'emergency_igd', action: 'call_next', nowMs: T0 + 7000 })
  assert.equal(called.ok, true)
  if (called.ok) assert.equal(called.data.ticketId, tCrit.ticketId)
}

// ── Acceptance Tests C & D: Interdepartmental lab/pharmacy orders, AI guard, allergy/dup safety ──
{
  const wf = new InterdepartmentalWorkflowManager()
  // AI suggestion cannot become active order without clinician authorization
  const aiBlocked = wf.authorizeOrder({
    idempotencyKey: 'ai_1', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'lab', sourceDepartment: 'outpatient', destinationDepartment: 'laboratory',
    description: 'Troponin I', proposedByAi: true, clinicianAuthorized: false, clinicianUserId: '', nowMs: T0,
  })
  assert.equal(aiBlocked.ok, false)
  if (!aiBlocked.ok) assert.equal(aiBlocked.status, 403)

  // Signed lab order appears in laboratory worklist & deduplicates on retry
  const lab1 = wf.authorizeOrder({
    idempotencyKey: 'lab_trop_1', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'lab', sourceDepartment: 'outpatient', destinationDepartment: 'laboratory',
    description: 'High-sensitivity Troponin I', clinicianAuthorized: true, clinicianUserId: 'dr_siti', priority: 'critical', nowMs: T0,
  })
  const labReplay = wf.authorizeOrder({
    idempotencyKey: 'lab_trop_1', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'lab', sourceDepartment: 'outpatient', destinationDepartment: 'laboratory',
    description: 'High-sensitivity Troponin I', clinicianAuthorized: true, clinicianUserId: 'dr_siti', priority: 'critical', nowMs: T0 + 10,
  })
  assert.equal(lab1.ok, true)
  assert.equal(labReplay.ok, true)
  assert.equal(wf.listDepartmentWorklist('rs_harapan', 'laboratory').length, 1)

  // Pharmacy allergy & duplication guards + single charge on dispense
  const allergic = wf.authorizeOrder({
    idempotencyKey: 'rx_1', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'prescription', sourceDepartment: 'outpatient', destinationDepartment: 'pharmacy',
    description: 'Amoxicillin 500mg', medicationGeneric: 'amoxicillin', patientAllergies: ['Amoxicillin'],
    clinicianAuthorized: true, clinicianUserId: 'dr_siti', nowMs: T0,
  })
  assert.equal(allergic.ok, false)

  const rxOk = wf.authorizeOrder({
    idempotencyKey: 'rx_2', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'prescription', sourceDepartment: 'outpatient', destinationDepartment: 'pharmacy',
    description: 'Atorvastatin 20mg', medicationGeneric: 'atorvastatin', patientAllergies: ['Amoxicillin'], allergyStatement: 'reviewed',
    clinicianAuthorized: true, clinicianUserId: 'dr_siti', nowMs: T0,
  })
  const rxDup = wf.authorizeOrder({
    idempotencyKey: 'rx_3_different_key', organizationId: 'rs_harapan', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'pat_a', orderType: 'prescription', sourceDepartment: 'outpatient', destinationDepartment: 'pharmacy',
    description: 'Atorvastatin 40mg', medicationGeneric: 'atorvastatin', patientAllergies: ['Amoxicillin'], allergyStatement: 'reviewed',
    clinicianAuthorized: true, clinicianUserId: 'dr_siti', nowMs: T0 + 5,
  })
  assert.equal(rxOk.ok, true)
  assert.equal(rxDup.ok, false)
  if (!rxDup.ok) assert.equal(rxDup.error, 'therapeutic_duplication_blocked')
  if (rxOk.ok) {
    const d1 = wf.completeLabOrPharmacyTask({ taskId: rxOk.data.taskId, actorUserId: 'pharm_1', nextState: 'DISPENSED', nowMs: T0 + 50 })
    const d2 = wf.completeLabOrPharmacyTask({ taskId: rxOk.data.taskId, actorUserId: 'pharm_1', nextState: 'DISPENSED', nowMs: T0 + 60 })
    assert.equal(d1.ok && d2.ok && d1.data.billedChargeId === d2.data.billedChargeId, true, 'no duplicate pharmacy charge')
  }
}

// ── Acceptance Tests E & F: Constraint-based Surgery Scheduling & Safe Emergency Insertion ──
{
  const sched = new SurgerySchedulerManager()
  const baseCase = sched.scheduleCase({
    organizationId: 'rs_harapan', patientUserId: 'pat_s1', procedureName: 'Laparoscopic Cholecystectomy',
    operatingRoomId: 'OR-1', surgeonUserId: 'surg_1', anesthesiologistUserId: 'anes_1', nurseUserIds: ['rn_1'],
    startMs: T0 + 3_600_000, endMs: T0 + 7_200_000, priority: 'elective',
    surgeonPrivileged: true, anesthesiologistPrivileged: true, equipmentAvailable: true, sterileInstrumentsReady: true,
    postOpBedAvailable: true, confirmedByCoordinatorId: 'coord_1',
  })
  assert.equal(baseCase.ok, true)

  // Overlapping room conflict rejected
  const roomConflict = sched.scheduleCase({
    organizationId: 'rs_harapan', patientUserId: 'pat_s2', procedureName: 'Herniorrhaphy',
    operatingRoomId: 'OR-1', surgeonUserId: 'surg_2', anesthesiologistUserId: 'anes_2', nurseUserIds: ['rn_2'],
    startMs: T0 + 5_000_000, endMs: T0 + 8_000_000, priority: 'elective',
    surgeonPrivileged: true, anesthesiologistPrivileged: true, equipmentAvailable: true, sterileInstrumentsReady: true,
    postOpBedAvailable: true, confirmedByCoordinatorId: 'coord_1',
  })
  assert.equal(roomConflict.ok, false)

  // Emergency insertion proposes displacement WITHOUT silently overwriting confirmed case
  const proposal = sched.proposeEmergencyInsertion({
    organizationId: 'rs_harapan', patientUserId: 'pat_emg', procedureName: 'Emergency Exploratory Laparotomy',
    operatingRoomId: 'OR-1', surgeonUserId: 'surg_emg', anesthesiologistUserId: 'anes_emg', nurseUserIds: ['rn_emg'],
    startMs: T0 + 4_000_000, endMs: T0 + 6_500_000,
  })
  assert.equal(proposal.affectedConfirmedCaseIds.length, 1)
  if (baseCase.ok) {
    assert.equal(sched.getCase(baseCase.data.caseId)?.status, 'provisional_scheduled', 'confirmed case untouched until coordinator confirms')
    const confirmed = sched.confirmEmergencyProposal(proposal.proposalId, 'coord_1')
    assert.equal(confirmed.ok, true)
    assert.equal(sched.getCase(baseCase.data.caseId)?.status, 'displaced_pending_reschedule')
    // Readiness gate blocks incomplete WHO Sign-In
    if (confirmed.ok) {
      const incomplete = sched.markReadiness(confirmed.data.caseId, {
        preopWorkupComplete: true, anesthesiaCleared: true, informedConsentSigned: true, whoSignInComplete: false,
      })
      assert.equal(incomplete.ok, false)
    }
  }
}

// ── Acceptance Tests G, H, I: Scientific Verifier Independence & Rights-Gated Journal Entitlements ──
{
  const pub = new PublishingVerifierManager()
  // Cannot paywall open-access CC-BY article
  const oaBlocked = pub.submitManuscript({
    authorUserId: 'auth_1', title: 'Open Access Study', licenseType: 'CC-BY-4.0',
    distributionRightsAuthorized: true, priceIdr: 50_000, nowMs: T0,
  })
  assert.equal(oaBlocked.ok, false)

  // Valid licensed manuscript submitted
  const ms = pub.submitManuscript({
    authorUserId: 'auth_1', title: 'Prospective Sepsis Biomarker Cohort', licenseType: 'ALL_RIGHTS_RESERVED_LICENSED',
    distributionRightsAuthorized: true, priceIdr: 95_000, nowMs: T0,
  })
  assert.equal(ms.ok, true)
  if (ms.ok) {
    // Confidential unpublished manuscript denied to non-author (Acceptance Test I)
    assert.equal(pub.canReadArticle('stranger_1', ms.data.manuscriptId).allowed, false)
    // Self-verification forbidden
    const selfRev = pub.recordIndependentReview({
      manuscriptId: ms.data.manuscriptId, reviewerUserId: 'auth_1', reviewerRole: 'medical_verifier',
      strSipVerified: true, coiDeclared: true, authoredBy: 'human_reviewer', recommendation: 'accept', notes: 'ok', nowMs: T0 + 10,
    })
    assert.equal(selfRev.ok, false)
    // Medical verifier without verified STR/SIP blocked
    const unverifiedDoc = pub.recordIndependentReview({
      manuscriptId: ms.data.manuscriptId, reviewerUserId: 'ver_2', reviewerRole: 'medical_verifier',
      strSipVerified: false, coiDeclared: true, authoredBy: 'human_reviewer', recommendation: 'accept', notes: 'ok', nowMs: T0 + 20,
    })
    assert.equal(unverifiedDoc.ok, false)
    // Independent STR/SIP-verified human review succeeds -> editorial publish succeeds
    const validRev = pub.recordIndependentReview({
      manuscriptId: ms.data.manuscriptId, reviewerUserId: 'ver_1', reviewerRole: 'medical_verifier',
      strSipVerified: true, coiDeclared: true, authoredBy: 'human_reviewer', recommendation: 'accept', notes: 'Methods & clinical framing verified.', nowMs: T0 + 30,
    })
    assert.equal(validRev.ok, true)
    const published = pub.recordEditorialDecision({ manuscriptId: ms.data.manuscriptId, editorUserId: 'ed_1', decision: 'PUBLISHED' })
    assert.equal(published.ok, true)

    // Paid article blocked until server-verified payment entitlement is granted (Acceptance Test G)
    assert.equal(pub.canReadArticle('reader_1', ms.data.manuscriptId).allowed, false)
    const clientClaimOnly = pub.grantPurchaseEntitlement({
      userId: 'reader_1', manuscriptId: ms.data.manuscriptId, serverVerifiedPaymentId: 'pay_1',
      paymentConfirmedByServer: false, nowMs: T0 + 40,
    })
    assert.equal(clientClaimOnly.ok, false)
    const verifiedEnt = pub.grantPurchaseEntitlement({
      userId: 'reader_1', manuscriptId: ms.data.manuscriptId, serverVerifiedPaymentId: 'pay_midtrans_ok_1',
      paymentConfirmedByServer: true, nowMs: T0 + 50,
    })
    assert.equal(verifiedEnt.ok, true)
    assert.equal(pub.canReadArticle('reader_1', ms.data.manuscriptId).allowed, true)
    assert.equal(pub.canReadArticle('unpaid_user', ms.data.manuscriptId).allowed, false)
  }
}

console.log('serviceOrchestration.uji: ALL mandatory acceptance scenarios A-I, K-L PASSED')

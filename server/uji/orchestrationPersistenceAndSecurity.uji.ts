// Real HTTP integration tests for transactional orchestration persistence across server restart,
// strict clinical RBAC, anti-IDOR patient isolation, and server-derived STR/SIP verification.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('orch-persist', 'owner@example.test', { env: { CLINICAL_PRIVILEGE_ENFORCEMENT: 'off' } })

try {
  const login = async (email: string, role: string, name = email) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name })
    assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`)
    return res.body as { token: string; user: { id: string; email: string; role: string } }
  }

  // 1. Unauthenticated requests must fail closed with 401
  assert.equal((await srv.call('GET', '/api/orchestration/providers')).status, 401)
  assert.equal((await srv.call('POST', '/api/orchestration/slots/reserve', undefined, { slotId: 's1', idempotencyKey: 'k1' })).status, 401)
  assert.equal((await srv.call('GET', '/api/orchestration/orders')).status, 401)
  assert.equal((await srv.call('GET', '/api/orchestration/manuscripts')).status, 401)

  const owner = await login('owner@example.test', 'owner', 'Owner')
  const patA = await login('patient-a@example.test', 'pasien', 'Patient A')
  const patB = await login('patient-b@example.test', 'pasien', 'Patient B')
  const docUser = await login('doctor-unverified@example.test', 'dokter', 'dr. Unverified')
  const docOutsider = await login('doctor-outsider@example.test', 'dokter', 'dr. Outsider')
  const nurseAccount = await login('nurse-outsider@example.test', 'pasien', 'Nurse Outsider')
  const verUser = await login('verifier-1@example.test', 'verifikator', 'Verifikator 1')
  const adminAccount = await login('admin-ops@example.test', 'pasien', 'Admin Ops')

  assert.equal((await srv.call('POST', '/api/owner/staff-role', owner.token, { userId: nurseAccount.user.id, role: 'perawat' })).status, 200)

  // 2. Owner registers verified provider & exclusive slot (capacity = 1)
  const regProv = await srv.call('POST', '/api/orchestration/providers', owner.token, {
    providerId: 'prov_cardio_1',
    organizationId: 'rs_nusantara',
    name: 'dr. Hendra, Sp.JP',
    specialty: 'Cardiology',
    verificationStatus: 'str_sip_verified',
    strVerified: true,
    sipActiveAtFacility: true,
    modalities: ['in_person', 'teleconsultation'],
    authorizedFeeIdr: 300_000,
    feeAuthorized: true,
  })
  assert.equal(regProv.status, 201)

  const regSlot = await srv.call('POST', '/api/orchestration/slots', owner.token, {
    slotId: 'slot_exclus_09',
    organizationId: 'rs_nusantara',
    providerId: 'prov_cardio_1',
    serviceCategory: 'specialist_consultation',
    startsAtIso: '2026-12-05T09:00:00+07:00',
    endsAtIso: '2026-12-05T09:30:00+07:00',
    capacity: 1,
  })
  assert.equal(regSlot.status, 201)

  // Patient cannot register providers or slots
  assert.equal((await srv.call('POST', '/api/orchestration/providers', patA.token, { providerId: 'p2', name: 'X', specialty: 'Y' })).status, 403)
  assert.equal((await srv.call('POST', '/api/orchestration/slots', patA.token, { slotId: 's2', providerId: 'prov_cardio_1' })).status, 403)

  // 3. Atomic booking race + idempotent replay + anti-IDOR appointment transition
  const bookA = await srv.call('POST', '/api/orchestration/slots/reserve', patA.token, {
    slotId: 'slot_exclus_09',
    idempotencyKey: 'idem_pat_a_1',
  })
  assert.equal(bookA.status, 201)
  const apptId = bookA.body.appointment.appointmentId as string

  const bookB = await srv.call('POST', '/api/orchestration/slots/reserve', patB.token, {
    slotId: 'slot_exclus_09',
    idempotencyKey: 'idem_pat_b_1',
  })
  assert.equal(bookB.status, 409)
  assert.equal(bookB.body.error, 'slot_already_reserved_or_booked')

  const replayA = await srv.call('POST', '/api/orchestration/slots/reserve', patA.token, {
    slotId: 'slot_exclus_09',
    idempotencyKey: 'idem_pat_a_1',
  })
  assert.equal(replayA.status, 200)
  assert.equal(replayA.body.idempotentReplay, true)
  assert.equal(replayA.body.appointment.appointmentId, apptId)

  // Patient B cannot mutate Patient A's appointment (IDOR guard)
  const idorTrans = await srv.call('POST', `/api/orchestration/appointments/${apptId}/transition`, patB.token, {
    nextState: 'CANCELLED',
  })
  assert.equal(idorTrans.status, 403)
  assert.equal(idorTrans.body.error, 'appointment_access_denied')

  // Patient checks into queue -> public board hides patientUserId
  const checkin = await srv.call('POST', '/api/orchestration/queues/specialist_clinic/checkin', patA.token, {
    organizationId: 'rs_nusantara',
    appointmentId: apptId,
  })
  assert.equal(checkin.status, 201)
  const boardRes = await srv.call('GET', '/api/orchestration/queues/specialist_clinic?organizationId=rs_nusantara', patB.token)
  assert.equal(boardRes.status, 200)
  assert.equal(boardRes.body.board.waitingCount, 1)
  assert.ok(!JSON.stringify(boardRes.body.board).includes(patA.user.id))

  // 4. Unverified dokter/verifikator cannot authorize clinical orders or publish reviews (even when spoofing strSipVerified: true)
  const msSubmit = await srv.call('POST', '/api/orchestration/manuscripts', patA.token, {
    title: 'Longitudinal Lactate Kinetics Study',
    licenseType: 'CC-BY-4.0',
    distributionRightsAuthorized: true,
    priceIdr: 0,
  })
  assert.equal(msSubmit.status, 201)
  const manuscriptId = msSubmit.body.manuscript.manuscriptId as string

  // Stranger cannot see confidential unpublished manuscript
  const msStrangerList = await srv.call('GET', '/api/orchestration/manuscripts', patB.token)
  assert.equal(msStrangerList.status, 200)
  assert.equal((msStrangerList.body.manuscripts as Array<{ manuscriptId: string }>).length, 0)

  const unverifiedOrder = await srv.call('POST', '/api/orchestration/orders', docUser.token, {
    idempotencyKey: 'ord_unver_1',
    organizationId: 'rs_nusantara',
    episodeId: 'ep_1',
    encounterId: 'enc_1',
    patientUserId: patA.user.id,
    orderType: 'lab',
    description: 'Troponin I',
  })
  assert.equal(unverifiedOrder.status, 403)

  const spoofedReview = await srv.call('POST', `/api/orchestration/manuscripts/${manuscriptId}/reviews`, verUser.token, {
    reviewerRole: 'medical_verifier',
    strSipVerified: true, // client spoof must be rejected when server strStatus !== 'verified'
    coiDeclared: true,
    authoredBy: 'human_reviewer',
    recommendation: 'accept',
    notes: 'Spoof attempt',
  })
  assert.equal(spoofedReview.status, 403)

  // Owner verifies doctors & verifier STR status in server settings
  assert.equal((await srv.call('POST', `/api/doctors/${docUser.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await srv.call('POST', `/api/doctors/${docOutsider.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await srv.call('POST', `/api/doctors/${verUser.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  const assertCareTeamDenied = (res: { status: number; body: any }, label: string) => {
    assert.equal(res.status, 403, `${label}: expected 403, got ${res.status} (${JSON.stringify(res.body)})`)
    assert.equal(res.body?.error, 'no access to this patient record', `${label}: unexpected error payload`)
  }

  // RISK-04: Verified clinician NOT on patA's care team must be refused on all orchestration & visit writes, plus reserved IDs
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/orders', docUser.token, {
    idempotencyKey: 'ord_offteam_pre', organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: patA.user.id, orderType: 'lab', description: 'Troponin I',
  }), 'unassigned doctor POST /orders')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/handovers', docUser.token, {
    organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: patA.user.id, sbarSummary: 'Off-team SBAR attempt',
  }), 'unassigned doctor POST /handovers')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/surgeries', docUser.token, {
    organizationId: 'rs_nusantara', patientUserId: patA.user.id, procedureName: 'Arthroscopy', operatingRoomId: 'OR-2',
    surgeonUserId: docUser.user.id, anesthesiologistUserId: 'anes_1', startMs: 1_800_000_000_000, endMs: 1_800_003_600_000,
    surgeonPrivileged: true, anesthesiologistPrivileged: true, equipmentAvailable: true, sterileInstrumentsReady: true, postOpBedAvailable: true,
  }), 'unassigned doctor POST /surgeries')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/surgeries/emergency-proposals', docUser.token, {
    organizationId: 'rs_nusantara', patientUserId: patA.user.id, procedureName: 'Emergency', operatingRoomId: 'OR-2',
    surgeonUserId: docUser.user.id, anesthesiologistUserId: 'anes_1', startMs: 1_800_000_000_000, endMs: 1_800_003_600_000,
  }), 'unassigned doctor POST /surgeries/emergency-proposals')
  assertCareTeamDenied(await srv.call('POST', `/api/orchestration/appointments/${apptId}/transition`, docUser.token, {
    nextState: 'CANCELLED',
  }), 'unassigned doctor POST /appointments/:id/transition')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/queues/specialist_clinic/checkin', docUser.token, {
    organizationId: 'rs_nusantara', patientUserId: patA.user.id,
  }), 'unassigned doctor POST /queues/:dept/checkin for patA')
  assertCareTeamDenied(await srv.call('POST', '/api/visits', docUser.token, {
    patientUserId: patA.user.id, visitId: 'visit_offteam_pre',
  }), 'unassigned doctor POST /visits for patA')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/orders', docUser.token, {
    idempotencyKey: 'ord_proto', organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: 'constructor', orderType: 'lab', description: 'Reserved ID attempt',
  }), 'reserved patientUserId POST /orders')
  assertCareTeamDenied(await srv.call('POST', '/api/visits', docUser.token, {
    patientUserId: '__proto__', visitId: 'visit_proto',
  }), 'reserved patientUserId POST /visits')

  // Owner explicitly assigns docUser (and NOT docOutsider / nurseAccount) to patA's care team
  assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, {
    userId: docUser.user.id, patientId: patA.user.id,
  })).status, 200)

  // Verified care-team dokter authorizes lab order; patient B cannot see patient A's orders
  const verifiedOrder = await srv.call('POST', '/api/orchestration/orders', docUser.token, {
    idempotencyKey: 'ord_lab_1',
    organizationId: 'rs_nusantara',
    episodeId: 'ep_1',
    encounterId: 'enc_1',
    patientUserId: patA.user.id,
    orderType: 'lab',
    description: 'High-sensitivity Troponin I',
  })
  assert.equal(verifiedOrder.status, 201)
  const orderTaskId = verifiedOrder.body.task.taskId as string
  assert.equal((await srv.call('GET', '/api/orchestration/orders', patA.token)).body.orders.length, 1)
  assert.equal((await srv.call('GET', '/api/orchestration/orders', patB.token)).body.orders.length, 0)

  // Verified care-team dokter creates handover and visit membership for patA
  const handoverRes = await srv.call('POST', '/api/orchestration/handovers', docUser.token, {
    organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: patA.user.id, fromDepartment: 'outpatient', toDepartment: 'ward', sbarSummary: 'Stable chest pain workup',
  })
  assert.equal(handoverRes.status, 201)
  const handoverId = handoverRes.body.handover.handoverId as string

  const visitId = 'visit_pat_a_care_team'
  const createdVisit = await srv.call('POST', '/api/visits', docUser.token, {
    patientUserId: patA.user.id, visitId, startsAt: '2026-12-05T09:00:00Z', endsAt: '2026-12-05T10:00:00Z',
  })
  assert.equal(createdVisit.status, 201)
  assert.equal((await srv.call('POST', `/api/visits/${visitId}/activate`, docUser.token)).status, 200)
  assert.equal((await srv.call('GET', '/api/visits', docUser.token)).body.visits.some((v: { id: string }) => v.id === visitId), true)

  // Verified reviewer passes even with strSipVerified: false in client payload because server derives from getSettings(u.id).strStatus
  const serverDerivedReview = await srv.call('POST', `/api/orchestration/manuscripts/${manuscriptId}/reviews`, verUser.token, {
    reviewerRole: 'medical_verifier',
    strSipVerified: false,
    coiDeclared: true,
    authoredBy: 'human_reviewer',
    recommendation: 'accept',
    notes: 'Verified clinical cohort methodology.',
  })
  assert.equal(serverDerivedReview.status, 200)
  assert.equal(serverDerivedReview.body.manuscript.reviews[0].strSipVerified, true)

  // Editor publishes -> now visible to all authenticated readers
  const published = await srv.call('POST', `/api/orchestration/manuscripts/${manuscriptId}/decision`, docUser.token, {
    decision: 'PUBLISHED',
  })
  assert.equal(published.status, 200)
  const visibleAfterPublish = await srv.call('GET', '/api/orchestration/manuscripts', patB.token)
  assert.equal((visibleAfterPublish.body.manuscripts as Array<{ manuscriptId: string }>).length, 1)

  // Schedule a surgical case with full privileges/resources
  const surg = await srv.call('POST', '/api/orchestration/surgeries', docUser.token, {
    organizationId: 'rs_nusantara',
    patientUserId: patA.user.id,
    procedureName: 'Diagnostic Arthroscopy',
    operatingRoomId: 'OR-2',
    surgeonUserId: docUser.user.id,
    anesthesiologistUserId: 'anes_1',
    nurseUserIds: ['rn_1'],
    startMs: 1_800_000_000_000,
    endMs: 1_800_003_600_000,
    priority: 'elective',
    surgeonPrivileged: true,
    anesthesiologistPrivileged: true,
    equipmentAvailable: true,
    sterileInstrumentsReady: true,
    postOpBedAvailable: true,
  })
  assert.equal(surg.status, 201)
  const surgId = surg.body.surgicalCase.caseId as string
  assert.equal(surg.body.surgicalCase.whoChecklist.complianceStatus, 'INCOMPLETE')

  // Full 3-Stage WHO Surgical Safety Checklist: enforce strict sequential Sign-In -> Time-Out -> Sign-Out
  assert.equal(
    (await srv.call('POST', `/api/orchestration/surgeries/${surgId}/who-checklist`, docUser.token, {
      stage: 'time_out',
      verifiedItems: ['team_introductions', 'patient_site_procedure_reconfirmed', 'antibiotic_prophylaxis_verified', 'critical_events_reviewed'],
    })).status,
    409,
    'WHO Time-Out must be rejected before Sign-In',
  )
  const who1 = await srv.call('POST', `/api/orchestration/surgeries/${surgId}/who-checklist`, docUser.token, {
    stage: 'sign_in',
    verifiedItems: ['patient_identity_site_consent', 'anesthesia_safety_check', 'pulse_oximeter_functional', 'allergy_airway_bloodloss_assessed'],
  })
  assert.equal(who1.status, 200)
  assert.equal(who1.body.surgicalCase.whoChecklist.complianceStatus, 'SIGN_IN_COMPLETE')
  const who2 = await srv.call('POST', `/api/orchestration/surgeries/${surgId}/who-checklist`, docUser.token, {
    stage: 'time_out',
    verifiedItems: ['team_introductions', 'patient_site_procedure_reconfirmed', 'antibiotic_prophylaxis_verified', 'critical_events_reviewed'],
  })
  assert.equal(who2.status, 200)
  assert.equal(who2.body.surgicalCase.whoChecklist.complianceStatus, 'TIME_OUT_COMPLETE')
  const who3 = await srv.call('POST', `/api/orchestration/surgeries/${surgId}/who-checklist`, docUser.token, {
    stage: 'sign_out',
    verifiedItems: ['procedure_recorded', 'sponge_instrument_needle_count', 'specimen_labeled', 'recovery_plan_handed_over'],
  })
  assert.equal(who3.status, 200)
  assert.equal(who3.body.surgicalCase.whoChecklist.complianceStatus, 'FULL_3STAGE_WHO_COMPLETE')

  // Queue staff-action: call_next -> 'complete' alias resolves currently serving ticket even without explicit ticketId
  assert.equal((await srv.call('POST', '/api/orchestration/queues/specialist_clinic/staff-action', docUser.token, { organizationId: 'rs_nusantara', action: 'call_next' })).status, 200)
  const completeNoId = await srv.call('POST', '/api/orchestration/queues/specialist_clinic/staff-action', docUser.token, { organizationId: 'rs_nusantara', action: 'complete' })
  assert.equal(completeNoId.status, 200)
  assert.equal(completeNoId.body.ticket.status, 'COMPLETED')

  // Emergency proposal for patA created by care-team docUser
  const propRes = await srv.call('POST', '/api/orchestration/surgeries/emergency-proposals', docUser.token, {
    organizationId: 'rs_nusantara', patientUserId: patA.user.id, procedureName: 'Emergency Appendectomy', operatingRoomId: 'OR-2',
    surgeonUserId: docUser.user.id, anesthesiologistUserId: 'anes_1', nurseUserIds: ['rn_1'],
    startMs: 1_800_000_900_000, endMs: 1_800_002_700_000,
  })
  assert.equal(propRes.status, 201)
  const proposalId = propRes.body.proposal.proposalId as string

  // Care-team docUser sees patA's records across orders, handovers, and surgeries
  assert.equal((await srv.call('GET', '/api/orchestration/orders?organizationId=rs_nusantara&department=laboratory', docUser.token)).body.orders.length, 1)
  assert.equal((await srv.call('GET', '/api/orchestration/handovers?organizationId=rs_nusantara', docUser.token)).body.handovers.length, 1)
  const docSurg = await srv.call('GET', '/api/orchestration/surgeries?organizationId=rs_nusantara', docUser.token)
  assert.equal(docSurg.body.cases.length, 1)
  assert.equal(docSurg.body.proposals.length, 1)

  // Outsider verified doctor & outsider nurse receive ZERO records on worklists and 403 on every patient-scoped read/write
  for (const [label, token] of [['docOutsider', docOutsider.token], ['nurseOutsider', nurseAccount.token]] as const) {
    const wlOrders = await srv.call('GET', '/api/orchestration/orders?organizationId=rs_nusantara&department=laboratory', token)
    assert.equal(wlOrders.status, 200)
    assert.equal(wlOrders.body.orders.length, 0, `${label}: worklist orders must filter out off-team patients`)
    assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, token), `${label} GET /orders?patientUserId`)
    assertCareTeamDenied(await srv.call('POST', `/api/orchestration/orders/${orderTaskId}/transition`, token, { nextState: 'RESULT_VERIFIED', resultSummary: 'Normal' }), `${label} POST /orders/:id/transition`)

    const wlHandovers = await srv.call('GET', '/api/orchestration/handovers?organizationId=rs_nusantara', token)
    assert.equal(wlHandovers.status, 200)
    assert.equal(wlHandovers.body.handovers.length, 0, `${label}: handovers must filter out off-team patients`)
    assertCareTeamDenied(await srv.call('GET', `/api/orchestration/handovers?patientUserId=${patA.user.id}`, token), `${label} GET /handovers?patientUserId`)
    assertCareTeamDenied(await srv.call('POST', `/api/orchestration/handovers/${handoverId}/transition`, token, { nextState: 'RECEIVED' }), `${label} POST /handovers/:id/transition`)

    const wlSurg = await srv.call('GET', '/api/orchestration/surgeries?organizationId=rs_nusantara', token)
    assert.equal(wlSurg.status, 200)
    assert.equal(wlSurg.body.cases.length, 0, `${label}: surgical cases must filter out off-team patients`)
    assert.equal(wlSurg.body.proposals.length, 0, `${label}: emergency proposals must filter out off-team patients`)
    assertCareTeamDenied(await srv.call('GET', `/api/orchestration/surgeries?patientUserId=${patA.user.id}`, token), `${label} GET /surgeries?patientUserId`)
    assertCareTeamDenied(await srv.call('POST', `/api/orchestration/surgeries/${surgId}/readiness`, token, {
      preopWorkupComplete: true, anesthesiaCleared: true, informedConsentSigned: true, whoSignInComplete: true,
    }), `${label} POST /surgeries/:id/readiness`)
    assertCareTeamDenied(await srv.call('POST', `/api/orchestration/surgeries/${surgId}/who-checklist`, token, {
      stage: 'sign_in', verifiedItems: ['patient_identity_site_consent'],
    }), `${label} POST /surgeries/:id/who-checklist`)
  }
  assertCareTeamDenied(await srv.call('POST', `/api/orchestration/surgeries/emergency-proposals/${proposalId}/confirm`, docOutsider.token), 'docOutsider confirm emergency proposal')
  assertCareTeamDenied(await srv.call('POST', '/api/visits', docOutsider.token, { patientUserId: patA.user.id, visitId: 'visit_outsider' }), 'docOutsider POST /visits')

  // Assigning nurseAccount via self-u-<id> grants scoped patient read + task/handover transitions while preserving role caps
  assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, {
    userId: nurseAccount.user.id, patientId: `self-u-${patA.user.id}`,
  })).status, 200)
  const nurseAssignedOrders = await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, nurseAccount.token)
  assert.equal(nurseAssignedOrders.status, 200)
  assert.equal(nurseAssignedOrders.body.orders.length, 1)
  assert.equal((await srv.call('POST', `/api/orchestration/handovers/${handoverId}/transition`, nurseAccount.token, { nextState: 'RECEIVED' })).status, 200)
  assert.equal((await srv.call('POST', '/api/orchestration/orders', nurseAccount.token, {
    idempotencyKey: 'nurse_bad_order', organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: patA.user.id, orderType: 'lab', description: 'Nurse cannot authorize doctor order',
  })).status, 403)
  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patB.user.id}`, nurseAccount.token), 'assigned nurse still refused off-team patB')
  assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, {
    userId: nurseAccount.user.id, patientId: `self-u-${patA.user.id}`, revoke: true,
  })).status, 200)
  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, nurseAccount.token), 'revoked nurse immediate 403')

  // Owner revokes docUser from patA's care team before server restart
  assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, {
    userId: docUser.user.id, patientId: patA.user.id, revoke: true,
  })).status, 200)

  // 5. Mutate adminAccount to stored role='admin' & verify FULL restart survivability on same PANACEA_DATA_FILE
  await srv.restart((data) => {
    const u = (data.users as Array<{ id: string; role: string }>).find((x) => x.id === adminAccount.user.id)
    assert.ok(u, 'admin test account must exist in data file')
    u.role = 'admin'
  })

  // Revocation survives restart: docUser no longer sees or mutates patA across orchestration or visits
  assert.equal((await srv.call('GET', '/api/orchestration/orders?organizationId=rs_nusantara&department=laboratory', docUser.token)).body.orders.length, 0)
  assert.equal((await srv.call('GET', '/api/orchestration/handovers?organizationId=rs_nusantara', docUser.token)).body.handovers.length, 0)
  const docSurgAfter = await srv.call('GET', '/api/orchestration/surgeries?organizationId=rs_nusantara', docUser.token)
  assert.equal(docSurgAfter.body.cases.length, 0)
  assert.equal(docSurgAfter.body.proposals.length, 0)
  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, docUser.token), 'revoked docUser GET /orders?patientUserId after restart')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/orders', docUser.token, {
    idempotencyKey: 'ord_after_revoke', organizationId: 'rs_nusantara', episodeId: 'ep_1', encounterId: 'enc_1',
    patientUserId: patA.user.id, orderType: 'lab', description: 'Post-revoke attempt',
  }), 'revoked docUser POST /orders after restart')
  assertCareTeamDenied(await srv.call('POST', `/api/orchestration/surgeries/${surgId}/readiness`, docUser.token, {
    preopWorkupComplete: true, anesthesiaCleared: true, informedConsentSigned: true, whoSignInComplete: true,
  }), 'revoked docUser POST /surgeries/:id/readiness after restart')
  assertCareTeamDenied(await srv.call('POST', `/api/visits/${visitId}/end`, docUser.token), 'revoked docUser POST /visits/:id/end after restart')
  assert.equal((await srv.call('GET', '/api/visits', docUser.token)).body.visits.some((v: { id: string }) => v.id === visitId), false)
  assert.equal((await srv.call('GET', '/api/visits', patA.token)).body.visits.some((v: { id: string }) => v.id === visitId), true)

  // 'admin' role must NEVER gain clinical/surgical privileges
  assert.equal((await srv.call('POST', '/api/orchestration/queues/specialist_clinic/staff-action', adminAccount.token, { organizationId: 'rs_nusantara', action: 'call_next' })).status, 403)
  assert.equal((await srv.call('POST', '/api/orchestration/orders', adminAccount.token, { idempotencyKey: 'admin_bad', patientUserId: patA.user.id })).status, 403)
  assert.equal((await srv.call('POST', '/api/orchestration/surgeries', adminAccount.token, { patientUserId: patA.user.id })).status, 403)

  // All orchestrated state survived server stop + restart intact!
  const provAfter = await srv.call('GET', '/api/orchestration/providers', patA.token)
  assert.equal(provAfter.body.providers.length, 1)
  assert.equal(provAfter.body.providers[0].providerId, 'prov_cardio_1')

  const myServicesAfter = await srv.call('GET', '/api/orchestration/my-services', patA.token)
  assert.equal(myServicesAfter.status, 200)
  assert.equal(myServicesAfter.body.appointments.length, 1)
  assert.equal(myServicesAfter.body.appointments[0].appointmentId, apptId)
  assert.equal(myServicesAfter.body.queueTickets.length, 1)
  assert.equal(myServicesAfter.body.careTasks.length, 1)
  assert.equal(myServicesAfter.body.handovers.length, 1)
  assert.equal(myServicesAfter.body.surgicalCases.length, 1)
  assert.equal(myServicesAfter.body.surgicalCases[0].whoChecklist.complianceStatus, 'FULL_3STAGE_WHO_COMPLETE')

  // Slot exclusivity lock still prevents double-booking after restart
  const raceAfterRestart = await srv.call('POST', '/api/orchestration/slots/reserve', patB.token, {
    slotId: 'slot_exclus_09',
    idempotencyKey: 'idem_pat_b_after_restart',
  })
  assert.equal(raceAfterRestart.status, 409)

  // Manuscript + review survived restart
  const msAfter = await srv.call('GET', '/api/orchestration/manuscripts', patB.token)
  assert.equal(msAfter.body.manuscripts.length, 1)
  assert.equal(msAfter.body.manuscripts[0].state, 'PUBLISHED')
  assert.equal(msAfter.body.manuscripts[0].reviews.length, 1)

  // 6. Emergency break-glass continuity (EXT-F1-A) across orchestration & visits, with single-patient scope and 4h expiry
  const patASelfPid = `self-u-${patA.user.id}`
  assert.equal((await srv.call('POST', '/api/clinical/patient', patA.token, {
    patient: { id: patASelfPid, name: 'Synthetic Emergency Patient A' },
  })).status, 200)

  const emergencyGrantPayload = {
    patientId: patASelfPid,
    reason: 'EMERGENCY_CONSULTATION',
    note: 'Synthetic ED trauma consult after care-team shift handover',
  }
  // Non-doctors and unverified users remain refused from opening break-glass
  assert.equal((await srv.call('POST', '/api/clinical/break-glass', patB.token, emergencyGrantPayload)).status, 403)
  assert.equal((await srv.call('POST', '/api/clinical/break-glass', adminAccount.token, emergencyGrantPayload)).status, 403)

  // Before break-glass: docOutsider cannot read/write patA across orchestration or create a visit for patA
  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, docOutsider.token), 'pre-break-glass docOutsider GET /orders')
  assertCareTeamDenied(await srv.call('POST', '/api/visits', docOutsider.token, {
    patientUserId: patA.user.id, visitId: 'visit_pat_a_breakglass',
  }), 'pre-break-glass docOutsider POST /visits')

  // Verified docOutsider opens audited break-glass strictly for patA
  const bgOpen = await srv.call('POST', '/api/clinical/break-glass', docOutsider.token, emergencyGrantPayload)
  assert.equal(bgOpen.status, 200)
  assert.equal(bgOpen.body.reason, 'EMERGENCY_CONSULTATION')

  // Break-glass enables patA orchestration orders & creating/activating an emergency visit, while patB remains 403
  const bgOrders = await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, docOutsider.token)
  assert.equal(bgOrders.status, 200)
  assert.ok(bgOrders.body.orders.length >= 1, 'break-glass clinician must see existing patA orders')

  const bgEmergencyOrder = await srv.call('POST', '/api/orchestration/orders', docOutsider.token, {
    idempotencyKey: 'ord_breakglass_1',
    organizationId: 'rs_nusantara',
    episodeId: 'ep_1',
    encounterId: 'enc_emg_1',
    patientUserId: patA.user.id,
    orderType: 'lab',
    description: 'STAT Crossmatch & Lactate',
  })
  assert.equal(bgEmergencyOrder.status, 201)

  const bgVisitId = 'visit_pat_a_breakglass'
  const bgVisitCreate = await srv.call('POST', '/api/visits', docOutsider.token, {
    patientUserId: patA.user.id, visitId: bgVisitId, startsAt: '2026-12-21T04:00:00Z', endsAt: '2026-12-21T05:00:00Z',
  })
  assert.equal(bgVisitCreate.status, 201)
  assert.equal((await srv.call('POST', `/api/visits/${bgVisitId}/activate`, docOutsider.token)).status, 200)
  const bgVisits = await srv.call('GET', '/api/visits', docOutsider.token)
  assert.equal(bgVisits.status, 200)
  assert.equal(bgVisits.body.visits.some((v: { id: string }) => v.id === bgVisitId), true, 'break-glass clinician must see their active emergency visit for patA')
  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patB.user.id}`, docOutsider.token), 'break-glass must stay scoped to patA and refuse patB')

  // Break-glass MUST expire cleanly after 4h (shift timestamps into the past across restart)
  await srv.restart((data) => {
    const grants = data.clinical?.aksesDarurat as Array<{ userId: string; dibuka: string; berakhir: string }> | undefined
    assert.ok(Array.isArray(grants) && grants.length >= 1, 'break-glass grant must persist in store')
    for (const g of grants) {
      g.dibuka = new Date(Date.now() - 5 * 3600_000).toISOString()
      g.berakhir = new Date(Date.now() - 3600_000).toISOString()
    }
  })

  assertCareTeamDenied(await srv.call('GET', `/api/orchestration/orders?patientUserId=${patA.user.id}`, docOutsider.token), 'expired break-glass GET /orders refused')
  assertCareTeamDenied(await srv.call('POST', '/api/orchestration/orders', docOutsider.token, {
    idempotencyKey: 'ord_breakglass_expired',
    organizationId: 'rs_nusantara',
    episodeId: 'ep_1',
    encounterId: 'enc_emg_2',
    patientUserId: patA.user.id,
    orderType: 'lab',
    description: 'Post-expiry attempt',
  }), 'expired break-glass POST /orders refused')
  assertCareTeamDenied(await srv.call('POST', `/api/visits/${bgVisitId}/end`, docOutsider.token), 'expired break-glass POST /visits/:id/end refused')
  assert.equal((await srv.call('GET', '/api/visits', docOutsider.token)).body.visits.some((v: { id: string }) => v.id === bgVisitId), false, 'expired break-glass hides patA visit')

  console.log('orchestrationPersistenceAndSecurity.uji: ALL RBAC, care-team isolation, break-glass continuity, anti-IDOR, STR-verification, and restart survivability checks PASSED')
} finally {
  await srv.stop()
}

// Real HTTP integration tests for transactional orchestration persistence across server restart,
// strict clinical RBAC, anti-IDOR patient isolation, and server-derived STR/SIP verification.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('orch-persist', 'owner@example.test')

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
  const verUser = await login('verifier-1@example.test', 'verifikator', 'Verifikator 1')
  const adminAccount = await login('admin-ops@example.test', 'pasien', 'Admin Ops')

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

  // Owner verifies doctor & verifier STR status in server settings
  assert.equal((await srv.call('POST', `/api/doctors/${docUser.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await srv.call('POST', `/api/doctors/${verUser.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // Verified dokter authorizes lab order; patient B cannot see patient A's orders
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
  assert.equal((await srv.call('GET', '/api/orchestration/orders', patA.token)).body.orders.length, 1)
  assert.equal((await srv.call('GET', '/api/orchestration/orders', patB.token)).body.orders.length, 0)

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

  // /service-os 2-step contract: POST /locks -> anti-IDOR check -> POST /appointments -> task.status -> staff action:'complete'
  assert.equal(verifiedOrder.body.task.status, 'PENDING')
  const slotLockRes = await srv.call('POST', '/api/orchestration/slots', owner.token, {
    slotId: 'slot_service_os_10',
    organizationId: 'rs_nusantara',
    providerId: 'prov_cardio_1',
    serviceCategory: 'specialist_consultation',
    startsAtIso: '2026-12-05T10:00:00+07:00',
    endsAtIso: '2026-12-05T10:30:00+07:00',
    capacity: 1,
  })
  assert.equal(slotLockRes.status, 201)
  const lockStep = await srv.call('POST', '/api/orchestration/locks', patA.token, {
    slotId: 'slot_service_os_10',
    providerId: 'prov_cardio_1',
    idempotencyKey: 'lock_service_os_a',
  })
  assert.equal(lockStep.status, 201)
  const lockId = lockStep.body.lock.lockId as string
  assert.equal((await srv.call('POST', '/api/orchestration/appointments', patB.token, { lockId, slotId: 'slot_service_os_10' })).status, 403)
  const confirmStep = await srv.call('POST', '/api/orchestration/appointments', patA.token, {
    lockId,
    slotId: 'slot_service_os_10',
    providerId: 'prov_cardio_1',
    serviceType: 'specialist_consultation',
    idempotencyKey: 'appt_service_os_a',
  })
  assert.equal(confirmStep.status, 200)
  assert.equal(confirmStep.body.appointment.status, 'CONFIRMED')
  assert.equal((await srv.call('POST', '/api/orchestration/queues/specialist_clinic/staff-action', docUser.token, { organizationId: 'rs_nusantara', action: 'call_next' })).status, 200)
  const queueComplete = await srv.call('POST', '/api/orchestration/queues/specialist_clinic/staff-action', docUser.token, { organizationId: 'rs_nusantara', ticketId: checkin.body.ticket.ticketId, action: 'complete' })
  assert.equal(queueComplete.status, 200)
  assert.equal(queueComplete.body.ticket.status, 'COMPLETED')

  // 5. Mutate adminAccount to stored role='admin' & verify FULL restart survivability on same PANACEA_DATA_FILE
  await srv.restart((data) => {
    const u = (data.users as Array<{ id: string; role: string }>).find((x) => x.id === adminAccount.user.id)
    assert.ok(u, 'admin test account must exist in data file')
    u.role = 'admin'
  })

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
  assert.equal(myServicesAfter.body.appointments.length, 2)
  assert.equal(myServicesAfter.body.appointments[0].appointmentId, apptId)
  assert.equal(myServicesAfter.body.appointments[1].state, 'CONFIRMED')
  assert.equal(myServicesAfter.body.queueTickets.length, 1)
  assert.equal(myServicesAfter.body.careTasks.length, 1)
  assert.equal(myServicesAfter.body.surgicalCases.length, 1)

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

  console.log('orchestrationPersistenceAndSecurity.uji: ALL RBAC, anti-IDOR, STR-verification, and restart survivability checks PASSED')
} finally {
  await srv.stop()
}

// Real HTTP test: nothing unsigned leaves as a finished record, and an order only moves along the steps a doctor's
// order allows. Synthetic patients only; no SATUSEHAT credentials, so the server answers with its preview bundle.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('draft-to-order', 'owner@example.test', { env: { SATUSEHAT_CLIENT_ID: '', SATUSEHAT_CLIENT_SECRET: '' } })
try {
  const login = async (email: string, role: string) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(res.status, 200)
    return res.body as { token: string; user: { id: string } }
  }
  const owner = await login('owner@example.test', 'owner')
  const doctor = await login('doctor@example.test', 'dokter')
  const verify = (status: string) => srv.call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status })
  assert.equal((await verify('verified')).status, 200)
  const nurse = await login('nurse@example.test', 'pasien')
  assert.equal((await srv.call('POST', '/api/owner/staff-role', owner.token, { userId: nurse.user.id, role: 'perawat' })).status, 200)
  for (const id of ['synthetic-a', 'synthetic-b']) {
    assert.equal((await srv.call('POST', '/api/clinical/patient', doctor.token, { patient: { id, name: `Stored ${id}`, sex: 'P', dob: '1991-02-03', allergies: ['Latex'] } })).status, 200)
    assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, { userId: nurse.user.id, patientId: id })).status, 200)
  }

  // ── A draft never becomes a "finished" encounter in the national record ──
  const record = (extra: Record<string, unknown> = {}) => ({
    id: 'emr-1', patientId: 'synthetic-a', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    anamnesis: { keluhanUtama: 'synthetic' }, physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false },
    problems: [{ id: 'p1', title: 'Synthetic AI suggestion', source: 'AI' }], plan: [], references: [], ...extra,
  })
  const send = (rec: Record<string, unknown>) =>
    srv.call('POST', '/api/satusehat/encounter', doctor.token, { patient: { id: 'synthetic-a', name: 'Name from the browser' }, record: rec })
  const refusedUnsigned = async (rec: Record<string, unknown>, why: string) => {
    const r = await send(rec)
    assert.deepEqual([r.status, r.body.error], [409, 'signed_record_required'], why)
  }
  await refusedUnsigned(record(), 'a record the server never saw')
  assert.equal((await srv.call('POST', '/api/clinical/record', doctor.token, { patientId: 'synthetic-a', record: record() })).status, 200)
  await refusedUnsigned(record(), 'a saved draft')
  await refusedUnsigned(record({ signedAt: '2026-12-01T01:00:00.000Z', signedById: doctor.user.id }), 'a signature claimed only in the request')

  const signed = await srv.call('POST', '/api/clinical/record', doctor.token, { patientId: 'synthetic-a', record: record({ signedAt: '2026-12-01T01:00:00.000Z' }) })
  assert.equal(signed.body.record.signedById, doctor.user.id)
  const sent = await send(record({ problems: [{ id: 'p1', title: 'Changed after signing', source: 'AI' }] }))
  assert.equal(sent.status, 200, JSON.stringify(sent.body))
  assert.equal(sent.body.configured, false)
  const wire = JSON.stringify(sent.body.preview)
  assert.ok(wire.includes('Synthetic AI suggestion') && wire.includes('Stored synthetic-a'), 'the stored, signed content is sent')
  assert.ok(!wire.includes('Changed after signing') && !wire.includes('Name from the browser'), 'nothing from the request body is sent')

  // Editing without signing again takes the signature away, so the next send is refused.
  assert.equal((await srv.call('POST', '/api/clinical/record', doctor.token, { patientId: 'synthetic-a', record: { ...signed.body.record, problems: [{ id: 'p1', title: 'Edited, not signed' }] } })).status, 200)
  await refusedUnsigned(record(), 'an edit after signing')

  // ── Orders ──
  const order = (token: string, patientUserId: string, idempotencyKey: string, extra: Record<string, unknown> = {}) =>
    srv.call('POST', '/api/orchestration/orders', token, {
      idempotencyKey, episodeId: 'ep', encounterId: 'enc', patientUserId, orderType: 'lab', sourceDepartment: 'outpatient',
      destinationDepartment: 'laboratory', description: 'Potassium', ...extra,
    })
  const move = (token: string, id: string, body: Record<string, unknown>) => srv.call('POST', `/api/orchestration/orders/${id}/transition`, token, body)
  const is = (r: { status: number; body: any }, status: number, error?: string) => {
    assert.equal(r.status, status, JSON.stringify(r.body))
    if (error) assert.equal(r.body.error, error)
  }
  // A nurse, or an AI suggestion sent by a nurse, never creates an order.
  is(await order(nurse.token, 'synthetic-a', 'k0', { proposedByAi: true, clinicianAuthorized: true, clinicianUserId: doctor.user.id }), 403, 'clinician_authorization_required')

  const lab = await order(doctor.token, 'synthetic-a', 'k1')
  is(lab, 201)
  is(await order(doctor.token, 'synthetic-a', 'k1'), 200)
  const other = await order(doctor.token, 'synthetic-b', 'k1')
  is(other, 409, 'idempotency_key_reused')
  assert.ok(!JSON.stringify(other.body).includes('synthetic-a'), 'the refusal does not show the other patient')
  is(await order(doctor.token, 'synthetic-a', 'k1', { description: 'Sodium' }), 409, 'idempotency_key_reused')

  const labId = lab.body.task.taskId as string
  is(await move(nurse.token, labId, { nextState: 'PENDING' }), 400, 'invalid_order_state')
  is(await move(nurse.token, labId, { nextState: 'anything' }), 400, 'invalid_order_state')
  is(await move(nurse.token, labId, { nextState: 'DISPENSED' }), 409)
  is(await move(nurse.token, labId, { nextState: 'RESULT_VERIFIED', resultSummary: 'K 6.9', criticalValue: true }), 200)
  // A critical result stays open until a doctor has seen it, and the flag cannot be taken off.
  is(await move(nurse.token, labId, { nextState: 'COMPLETED' }), 409, 'critical_result_needs_physician')
  is(await move(nurse.token, labId, { nextState: 'COMPLETED', criticalValue: false }), 409)
  is(await move(nurse.token, labId, { nextState: 'RESULT_VERIFIED', resultSummary: 'K 4.1', criticalValue: false }), 409, 'order_result_already_recorded')
  is(await move(nurse.token, labId, { nextState: 'PHYSICIAN_ACKNOWLEDGED' }), 403, 'physician_acknowledgment_required')
  is(await move(doctor.token, labId, { nextState: 'PHYSICIAN_ACKNOWLEDGED' }), 200)
  const closed = await move(nurse.token, labId, { nextState: 'COMPLETED' })
  is(closed, 200)
  assert.deepEqual([closed.body.task.resultSummary, closed.body.task.criticalValue, closed.body.task.acknowledgedByClinicianId], ['K 6.9', true, doctor.user.id])
  is(await move(nurse.token, labId, { nextState: 'RESULT_VERIFIED' }), 409)

  const rx = await order(doctor.token, 'synthetic-a', 'k2', { orderType: 'pharmacy', destinationDepartment: 'pharmacy', medicationGeneric: 'cefadroxil', allergyStatement: 'reviewed', description: 'Cefadroxil' })
  is(rx, 201)
  is(await move(nurse.token, rx.body.task.taskId, { nextState: 'COMPLETED' }), 409)
  is(await move(nurse.token, rx.body.task.taskId, { nextState: 'DISPENSED' }), 200)
  is(await move(nurse.token, rx.body.task.taskId, { nextState: 'DISPENSED' }), 200)
  is(await move(nurse.token, rx.body.task.taskId, { nextState: 'COMPLETED' }), 200)

  // A doctor whose registration is no longer verified cannot order any more.
  assert.equal((await verify('pending')).status, 200)
  is(await order(doctor.token, 'synthetic-a', 'k3'), 403)
  console.log('draftToOrderHttp OK')
} finally {
  await srv.stop()
}

// Real HTTP test: a medication order is checked against the allergies on the patient's own record,
// a missing allergy record is unknown (not "none"), and the request cannot take a recorded allergy away.
// Synthetic patients only.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('order-allergy', 'owner@example.test')
try {
  const login = async (email: string, role: string) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(res.status, 200)
    return res.body as { token: string; user: { id: string } }
  }
  const owner = await login('owner@example.test', 'owner')
  const doctor = await login('doctor@example.test', 'dokter')
  assert.equal((await srv.call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const addPatient = async (id: string, allergies?: unknown) =>
    assert.equal((await srv.call('POST', '/api/clinical/patient', doctor.token, { patient: { id, name: id, sex: 'P', dob: '1991-02-03', ...(allergies === undefined ? {} : { allergies }) } })).status, 200)
  await addPatient('synthetic-allergic', ['Amoxicillin (rash)', 'Ibuprofen'])
  await addPatient('synthetic-unknown', [])
  await addPatient('synthetic-malformed', { a: 1 })
  await addPatient('synthetic-text', 'Penicillin, latex')

  let n = 0
  // Exactly the shape the order screen sends: type "pharmacy".
  const order = (patientUserId: string, medicationGeneric: string | undefined, extra: Record<string, unknown> = {}) =>
    srv.call('POST', '/api/orchestration/orders', doctor.token, {
      idempotencyKey: `k-${++n}`, episodeId: 'episode-active', encounterId: 'encounter-active', patientUserId,
      orderType: 'pharmacy', sourceDepartment: 'outpatient', destinationDepartment: 'pharmacy',
      description: 'synthetic order', medicationGeneric, ...extra,
    })
  const refused = async (res: ReturnType<typeof order>, status: number, error: string, known?: string[]) => {
    const r = await res
    assert.equal(r.status, status, JSON.stringify(r.body))
    assert.equal(r.body.error, error)
    if (known) assert.deepEqual(r.body.knownAllergies, known)
  }

  // 1. What the old screen sent: a prescription with no medicine name. It used to pass unchecked.
  await refused(order('synthetic-allergic', undefined), 400, 'medication_name_required')
  // The same order under another type is still a medication order because it goes to the pharmacy.
  await refused(order('synthetic-allergic', undefined, { orderType: 'lab' }), 400, 'medication_name_required')

  // 2. Recorded allergy, and the request claims there is none.
  const recorded = ['Amoxicillin (rash)', 'Ibuprofen']
  await refused(order('synthetic-allergic', 'amoxicillin', { patientAllergies: [], allergyStatement: 'asked-none-known' }), 409, 'medication_allergy_contraindication', recorded)
  await refused(order('synthetic-allergic', 'IBUPROFEN 400 mg', { allergyStatement: 'reviewed' }), 409, 'medication_allergy_contraindication', recorded)

  // 2b. The treating doctor can still decide, but only knowingly and with a reason that stays on the order.
  await refused(order('synthetic-allergic', 'amoxicillin', { allergyStatement: 'doctor-override', allergyNote: '  ' }), 409, 'override_reason_required', recorded)
  const decided = await order('synthetic-allergic', 'amoxicillin', { allergyStatement: 'doctor-override', allergyNote: 'Supervised desensitisation' })
  assert.equal(decided.status, 201, JSON.stringify(decided.body))
  assert.deepEqual(decided.body.task.allergyCheck, { known: recorded, statement: 'doctor-override', note: 'Supervised desensitisation' })
  // The override answers a name match only; it cannot skip the other questions.
  await refused(order('synthetic-allergic', 'cefadroxil', { allergyStatement: 'doctor-override', allergyNote: 'x' }), 409, 'allergy_review_required', recorded)
  await refused(order('synthetic-unknown', 'cefadroxil', { allergyStatement: 'doctor-override', allergyNote: 'x' }), 409, 'allergy_status_unknown', [])

  // 3. Another medicine: the doctor must see the list. Same-class judgement stays with the doctor.
  await refused(order('synthetic-allergic', 'cefadroxil'), 409, 'allergy_review_required', recorded)
  await refused(order('synthetic-allergic', 'cefadroxil', { allergyStatement: 'asked-none-known' }), 409, 'allergy_review_required', recorded)
  await refused(order('synthetic-allergic', 'cefadroxil', { allergyStatement: 'emergency-not-assessed', allergyNote: 'x' }), 409, 'allergy_review_required', recorded)
  const reviewed = await order('synthetic-allergic', 'cefadroxil', { allergyStatement: 'reviewed' })
  assert.equal(reviewed.status, 201, JSON.stringify(reviewed.body))
  assert.equal(reviewed.body.task.orderType, 'prescription')
  assert.deepEqual(reviewed.body.task.allergyCheck, { known: recorded, statement: 'reviewed' })

  // 4. Nothing recorded, or a record that cannot be read: unknown, never "none".
  for (const pid of ['synthetic-unknown', 'synthetic-malformed']) {
    await refused(order(pid, 'cefadroxil'), 409, 'allergy_status_unknown', [])
    await refused(order(pid, 'cefadroxil', { allergyStatement: 'reviewed' }), 409, 'allergy_status_unknown', [])
    await refused(order(pid, 'cefadroxil', { allergyStatement: 'yes' }), 409, 'allergy_status_unknown', [])
    await refused(order(pid, 'cefadroxil', { allergyStatement: 'emergency-not-assessed', allergyNote: '  ' }), 409, 'emergency_reason_required', [])
  }
  await refused(order('synthetic-text', 'cefadroxil'), 409, 'allergy_review_required', ['Penicillin', 'latex'])
  // An emergency is never held up by missing data, only by a missing reason.
  const emergency = await order('synthetic-unknown', 'epinephrine', { allergyStatement: 'emergency-not-assessed', allergyNote: 'Unconscious, no family present', priority: 'critical' })
  assert.equal(emergency.status, 201)
  assert.equal(emergency.body.task.allergyCheck.note, 'Unconscious, no family present')

  // 5. The patient mentions an allergy that is not on record.
  await refused(order('synthetic-unknown', 'ceftriaxone', { patientAllergies: ['Ceftriaxone'], allergyStatement: 'asked-none-known' }), 409, 'medication_allergy_contraindication', ['Ceftriaxone'])

  // 6. Duplicates are per patient: the screen uses the same visit id for everyone.
  const asked = { allergyStatement: 'asked-none-known' }
  const first = await order('synthetic-unknown', 'cefadroxil', asked)
  assert.equal(first.status, 201, 'another patient’s cefadroxil must not block this one')
  await refused(order('synthetic-unknown', 'Cefadroxil', asked), 409, 'therapeutic_duplication_blocked')
  assert.equal((await srv.call('POST', `/api/orchestration/orders/${first.body.task.taskId}/transition`, doctor.token, { nextState: 'DISPENSED' })).status, 200)
  await refused(order('synthetic-unknown', 'cefadroxil', asked), 409, 'repeat_medication_review_required')
  assert.equal((await order('synthetic-unknown', 'cefadroxil', { ...asked, repeatReviewed: true })).status, 201)

  // 7. The doctor's list shows the prescription although it went to the pharmacy, and lab orders are untouched.
  const all = (await srv.call('GET', '/api/orchestration/orders', doctor.token)).body.orders as Array<{ destinationDepartment: string }>
  assert.ok(all.some((t) => t.destinationDepartment === 'pharmacy'))
  assert.equal((await srv.call('POST', '/api/orchestration/orders', doctor.token, { idempotencyKey: 'lab-1', patientUserId: 'synthetic-unknown', orderType: 'lab', description: 'Troponin I' })).status, 201)
  assert.ok(((await srv.call('GET', '/api/orchestration/orders?department=laboratory', doctor.token)).body.orders as Array<{ destinationDepartment: string }>).every((t) => t.destinationDepartment === 'laboratory'))
  console.log('orderAllergyHttp OK')
} finally {
  await srv.stop()
}

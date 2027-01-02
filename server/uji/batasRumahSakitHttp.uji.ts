// SEC-AC-05 lewat HTTP nyata: staf satu rumah sakit tidak membaca, menulis, menugaskan, atau membuka darurat
// pasien rumah sakit lain, dan tidak bisa memilih rumah sakit lewat isi permintaan. Fixture sintetis.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const ownerEmail = 'hospital-owner@localhost.test'
const running = await startIsolatedServer('hospital-boundary', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body as { token: string; user: { id: string } }
  const owner = await login(ownerEmail, 'pasien')
  const doctor = async (name: string) => {
    const d = await login(`${name}@localhost.test`, 'dokter')
    assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
    return d
  }
  const a = await doctor('hospital-a'), a2 = await doctor('hospital-a2'), b = await doctor('hospital-b'), solo = await doctor('hospital-none')
  const patient = await login('hospital-patient@localhost.test', 'pasien')
  const setHospital = (userId: string, hospital: unknown, token = owner.token) => call('POST', '/api/owner/staff-hospital', token, { userId, hospital })

  // Hanya owner yang mengatur; masukan rusak dan akun bukan staf ditolak.
  assert.equal((await setHospital(a.user.id, 'RS A')).status, 200)
  for (const t of [a.token, patient.token]) assert.equal((await setHospital(a.user.id, 'RS B', t)).status, 403)
  for (const bad of ['', '  ', '!!', 'default', 7, undefined, 'x'.repeat(61)]) assert.equal((await setHospital(a.user.id, bad)).status, 400, String(bad))
  assert.equal((await setHospital(patient.user.id, 'RS A')).status, 404)
  assert.equal((await setHospital(a.user.id, ' rs  a ')).body.hospital, 'rs-a', 'penulisan berbeda tetap satu rumah sakit')
  assert.equal((await setHospital(a2.user.id, 'RS A')).status, 200); assert.equal((await setHospital(b.user.id, 'RS B')).status, 200)
  assert.deepEqual((await call('GET', '/api/owner/staff', owner.token)).body.doctors.map((d: any) => d.hospital).sort(), ['rs-a', 'rs-a', 'rs-b', null].sort())

  // Pasien yang dibuat dokter otomatis milik rumah sakitnya.
  for (const [who, id] of [[a, 'pt-a'], [b, 'pt-b'], [solo, 'pt-solo']] as const) assert.equal((await call('POST', '/api/clinical/patient', who.token, { patient: { id, name: 'Sintetis' } })).status, 200)
  const read = async (t: string, id: string) => (await call('GET', `/api/clinical/records/${id}`, t)).status
  const seen = async (t: string) => (await call('GET', '/api/clinical', t)).body.patients.map((p: any) => p.id).filter((id: string) => id.startsWith('pt-'))
  assert.equal(await read(a.token, 'pt-a'), 200)
  for (const t of [b.token, solo.token, patient.token]) assert.equal(await read(t, 'pt-a'), 403)
  assert.deepEqual(await seen(a.token), ['pt-a']); assert.deepEqual(await seen(b.token), ['pt-b']); assert.deepEqual(await seen(solo.token), ['pt-solo'])

  // Salah tugas oleh owner pun tidak menembus batas; rekan satu rumah sakit boleh.
  const assign = (userId: string, patientId: string) => call('POST', '/api/owner/staff-assignments', owner.token, { userId, patientId })
  for (const [u, p] of [[b, 'pt-a'], [solo, 'pt-a'], [b, 'pt-solo']] as const) { const r = await assign(u.user.id, p); assert.equal(r.status, 409); assert.equal(r.body.error, 'other-hospital'); assert.equal(await read(u.token, p), 403) }
  assert.equal((await assign(a2.user.id, 'pt-a')).body.changed, true); assert.equal(await read(a2.token, 'pt-a'), 200)
  assert.deepEqual((await assign(a2.user.id, 'pt-a')).body, { ok: true, changed: false }, 'penugasan berulang bukan penolakan')

  // Akses darurat: rumah sakit lain dijawab sama persis dengan pasien yang tidak ada.
  const emergency = (t: string, patientId: string) => call('POST', '/api/clinical/break-glass', t, { patientId, reason: 'EMERGENCY_CONSULTATION', note: 'Uji sintetis akses darurat' })
  const other = await emergency(b.token, 'pt-a'), none = await emergency(b.token, 'pt-none')
  assert.equal(other.status, 404); assert.deepEqual(other.body, none.body)
  assert.equal(await read(b.token, 'pt-a'), 403)

  // Antrean dan pesanan: rumah sakit diambil dari akun, bukan dari permintaan.
  const ticket = await call('POST', '/api/orchestration/queues/outpatient/checkin', a.token, {})
  assert.equal(ticket.body.ticket.organizationId, 'rs-a')
  for (const t of [b.token, solo.token]) {
    assert.equal((await call('POST', '/api/orchestration/queues/outpatient/staff-action', t, { organizationId: 'rs-a', action: 'call_next' })).status, 403, 'antrean rumah sakit lain tidak bisa dijalankan')
    assert.equal((await call('GET', '/api/orchestration/orders?organizationId=rs-a', t)).status, 403)
  }
  assert.equal((await call('GET', '/api/orchestration/orders?organizationId=rs-a&organizationId=rs-b', b.token)).status, 403, 'parameter ganda tidak menembus')
  const order = (t: string, patientUserId: string, key: string) => call('POST', '/api/orchestration/orders', t, { patientUserId, idempotencyKey: key, episodeId: 'e', encounterId: 'n', orderType: 'lab', description: 'Uji sintetis' })
  const oa = await order(a.token, 'pt-a', 'k-a'); assert.equal(oa.status, 201, JSON.stringify(oa.body)); assert.equal(oa.body.task.organizationId, 'rs-a')
  assert.equal((await order(b.token, 'pt-a', 'k-x')).status, 403)
  assert.equal((await call('POST', `/api/orchestration/orders/${oa.body.task.taskId}/transition`, b.token, { nextState: 'PHYSICIAN_ACKNOWLEDGED' })).status, 403)
  const own = await call('GET', '/api/orchestration/orders', a.token); assert.deepEqual(own.body.orders.map((o: any) => o.taskId), [oa.body.task.taskId])

  // Pindah rumah sakit: akses lama putus saat itu juga, dan batas tetap ada setelah server hidup ulang.
  assert.equal((await setHospital(a2.user.id, 'RS B')).status, 200)
  assert.equal(await read(a2.token, 'pt-a'), 403); assert.equal(await read(a.token, 'pt-a'), 200)
  await running.restart()
  assert.equal(await read(a.token, 'pt-a'), 200); assert.equal(await read(b.token, 'pt-a'), 403); assert.equal(await read(a2.token, 'pt-a'), 403)
  const audit = (await call('GET', '/api/audit', owner.token)).body.entries.map((e: any) => e.action) as string[]
  for (const action of ['staff.hospital:rs-a', 'staff.assign.rejected:other-hospital', 'orchestration.other_hospital_denied']) assert.ok(audit.includes(action), action)
  console.log('batasRumahSakit: baca, tulis, tugas, darurat, antrean dan pesanan terpisah antar rumah sakit; pindah kerja memutus akses; bertahan setelah restart')
} finally { await running.stop() }

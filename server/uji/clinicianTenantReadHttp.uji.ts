// Alpha F1 — KEPUTUSAN PEMILIK (2026-12-13, arahan keamanan AEGIS INVICTUS): akses klinisi tidak lagi seluas tenant.
//  (1) dokter terverifikasi hanya membaca hasil lab, rujukan dan rekam klinis pasien dalam TIM PERAWATANNYA (penugasan eksplisit
//      oleh pemilik, atau pasien praktik yang ia buat sendiri). Pasien lain di platform tidak terlihat, baik lewat daftar maupun id.
//  (2) peran kontributor dan verifikator (bahkan terverifikasi) tetap tidak punya kapabilitas hasil lab/rujukan (ditolak 403).
// Sebelumnya tes ini menyematkan perilaku lama (dokter membaca seluruh tenant, "keputusan pemilik tertunda"); keputusan itu kini diambil.
// HTTP nyata, mode berkas terisolasi, identitas sintetis; verifikasi dokter hanyalah fixture alur kerja.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const ownerEmail = 'f1-char-owner@localhost.test'
const running = await startIsolatedServer('f1-char', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200)
    return r.body as { token: string; user: { id: string; role: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const doctor = await login('f1-char-doctor@localhost.test', 'dokter')
  const unverified = await login('f1-char-unverified@localhost.test', 'dokter')
  const alice = await login('f1-char-alice@localhost.test', 'pasien')
  const bob = await login('f1-char-bob@localhost.test', 'pasien')
  const kontributor = await login('f1-char-kontributor@localhost.test', 'kontributor')
  const verifikator = await login('f1-char-verifikator@localhost.test', 'verifikator')
  for (const d of [doctor, verifikator]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  const item = { name: 'Synthetic observation', valueText: 'fixture only', collectedAt: '2026-01-01' }
  const pid = (u: { user: { id: string } }) => `self-u-${u.user.id}`
  const assign = async (u: { user: { id: string } }, patientId: string, revoke = false) =>
    (await call('POST', '/api/owner/staff-assignments', owner.token, { userId: u.user.id, patientId, ...(revoke ? { revoke: true } : {}) })).status
  // Dokter belum ditugaskan: tidak bisa membuat rekam diri akun lain (dulu bisa).
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: pid(alice), name: 'Synthetic subject' } })).status, 403, 'an unassigned clinician cannot create another account\'s self record')
  // Pemilik menugaskan dokter ke Alice DAN Bob untuk menulis fixture, lalu mencabut Bob.
  for (const acct of [alice, bob]) assert.equal(await assign(doctor, pid(acct)), 200, 'owner can assign a verified clinician to a patient care team')
  assert.equal(await assign(kontributor, pid(alice)), 404, 'a contributor cannot be put on a care team')
  const ids: Record<string, { lab: string; ref: string }> = {}
  for (const [k, acct] of [['alice', alice], ['bob', bob]] as const) {
    assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: pid(acct), name: 'Synthetic subject' } })).status, 200)
    const l = await call('POST', '/api/lab-results', doctor.token, { patientId: pid(acct), item, source: 'lab-intake' })
    const r = await call('POST', '/api/referrals', doctor.token, { patientId: pid(acct), kind: 'specialist', reason: 'Synthetic fixture', toFacility: 'Synthetic facility' })
    assert.equal(l.status, 201); assert.equal(r.status, 201)
    ids[k] = { lab: l.body.id, ref: r.body.id }
  }
  const labIds = (r: { body: any }) => (r.body.results as { id: string }[]).map((x) => x.id).sort()
  const refIds = (r: { body: any }) => (r.body.referrals as { id: string }[]).map((x) => x.id).sort()
  const both = (key: 'lab' | 'ref') => [ids.alice![key], ids.bob![key]].sort()
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', doctor.token)), both('lab'), 'assigned to both: both visible')
  assert.equal(await assign(doctor, pid(bob), true), 200, 'owner can take a clinician off a care team')

  // (1) Dokter terverifikasi: hanya tim perawatannya.
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', doctor.token)), [ids.alice!.lab], 'a clinician lists only care-team results')
  assert.deepEqual(refIds(await call('GET', '/api/referrals', doctor.token)), [ids.alice!.ref], '… and only care-team referrals')
  assert.equal((await call('GET', `/api/lab-results/${ids.bob!.lab}`, doctor.token)).status, 404, 'a clinician cannot read an off-team result by id')
  assert.equal((await call('GET', `/api/lab-results/${ids.alice!.lab}`, doctor.token)).status, 200, 'a clinician reads a care-team result by id')
  assert.equal((await call('GET', `/api/clinical/records/${pid(bob)}`, doctor.token)).status, 403, 'off-team EMR read refused')
  assert.equal((await call('GET', `/api/clinical/records/${pid(alice)}`, doctor.token)).status, 200, 'care-team EMR read allowed')
  assert.equal((await call('POST', '/api/lab-results', doctor.token, { patientId: pid(bob), item, source: 'lab-intake' })).status, 403, 'off-team lab write refused')
  const klinisDokter = await call('GET', '/api/clinical', doctor.token)
  assert.ok(!(klinisDokter.body.patients ?? []).some((p: { id: string }) => p.id === pid(bob)), 'off-team patient absent from /api/clinical')
  assert.ok(!('penugasanStaf' in klinisDokter.body), 'care-team table never leaves the server to clinicians')
  // Pasien praktik baru yang dibuat dokter otomatis masuk timnya; dokter lain tidak melihatnya.
  const doctor2 = await login('f1-char-doctor2@localhost.test', 'dokter')
  assert.equal((await call('POST', `/api/doctors/${doctor2.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: 'p-f1-new', name: 'Synthetic practice patient' } })).status, 200)
  assert.equal((await call('GET', '/api/clinical/records/p-f1-new', doctor.token)).status, 200, 'creator is on the new patient\'s care team')
  assert.equal((await call('GET', '/api/clinical/records/p-f1-new', doctor2.token)).status, 403, 'another clinician cannot read it')
  assert.equal((await call('POST', '/api/clinical/patient', doctor2.token, { patient: { id: 'p-f1-new', name: 'claim attempt' } })).status, 403, 're-posting an existing patient id does not grant access')
  assert.equal((await call('POST', '/api/clinical/patient/p-f1-new/link-code', doctor2.token)).status, 403, 'an off-team clinician cannot issue a link code')
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', doctor2.token)), [], 'a clinician with no care team sees no results')
  // Kontrol berpasangan: peran lain.
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', alice.token)), [ids.alice!.lab], 'a patient sees only own results')
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', bob.token)), [ids.bob!.lab], 'another patient sees only own results')
  assert.equal((await call('GET', `/api/lab-results/${ids.bob!.lab}`, alice.token)).status, 404, 'a patient cannot read another patient\'s result')
  const tak = await call('GET', '/api/lab-results', unverified.token)
  assert.deepEqual(tak.status === 200 ? labIds(tak) : [], [], 'an unverified doctor is treated as a plain patient: sees no other patient\'s data')
  assert.equal((await call('GET', `/api/lab-results/${ids.alice!.lab}`, unverified.token)).status, 404, 'an unverified doctor cannot read a patient result')
  // Owner (admin view): seluruh tenant, tetapi bukan peninjau klinis; setiap akses diaudit.
  assert.deepEqual(labIds(await call('GET', '/api/lab-results', owner.token)), both('lab'), 'the owner (admin view) lists the tenant')

  // (2) Kontributor dan verifikator: tidak punya kapabilitas hasil lab/rujukan, dengan atau tanpa verifikasi.
  for (const [who, t] of [['contributor', kontributor.token], ['verifier (verified)', verifikator.token]] as const) {
    assert.equal((await call('GET', '/api/lab-results', t)).status, 403, `${who}: list refused`)
    assert.equal((await call('GET', '/api/referrals', t)).status, 403, `${who}: referrals list refused`)
    assert.equal((await call('GET', `/api/lab-results/${ids.alice!.lab}`, t)).status, 403, `${who}: read refused`)
    assert.equal((await call('POST', '/api/lab-results', t, { patientId: pid(alice), item, source: 'lab-intake' })).status, 403, `${who}: intake refused`)
    assert.equal((await call('GET', '/api/lab-results/metrics', t)).status, 403, `${who}: metrics refused`)
    assert.equal((await call('POST', '/api/referrals', t, { patientId: pid(alice), kind: 'specialist', reason: 'x', toFacility: 'y' })).status, 403, `${who}: referral creation refused`)
  }
  assert.equal((await call('GET', '/api/lab-results', undefined)).status, 401, 'anonymous: 401')
  console.log('clinicianTenantReadHttp: clinicians read only their care team (assignment or own new patient); patients/unverified doctors only their own; contributor/verifier have no lab or referral capability')
} finally {
  await running.stop()
}

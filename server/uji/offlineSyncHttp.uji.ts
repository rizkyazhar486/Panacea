import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'
import { jsonKanonik, sha256Hex } from '../src/modules/offlineSync/domain/sinkronOffline.ts'
// Project Nusantara: HTTP nyata, fixture sintetis. Tidak menyatakan validasi klinis atau integrasi SATUSEHAT.
const running = await startIsolatedServer('offline-sync', 'offline-owner@localhost.test')
try {
  const { call } = running
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body
  const owner = await login('offline-owner@localhost.test', 'pasien')
  const doctor = await login('offline-doctor@localhost.test', 'dokter')
  const patient = await login('offline-patient@localhost.test', 'pasien')
  assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const patientId = `self-u-${patient.user.id}`

  // Pendaftaran perangkat: peran klinis saja.
  assert.equal((await call('POST', '/api/offline-sync/devices', undefined, { label: 'Tablet' })).status, 401)
  assert.equal((await call('POST', '/api/offline-sync/devices', patient.token, { label: 'Ponsel pasien' })).status, 403, 'pasien tidak mendaftarkan perangkat klinik')
  assert.equal((await call('POST', '/api/offline-sync/devices', doctor.token, { label: '' })).status, 400)
  const enrolled = await call('POST', '/api/offline-sync/devices', doctor.token, { label: 'Tablet Pustu Sintetis' })
  assert.equal(enrolled.status, 201)
  const deviceId = enrolled.body.device.id as string

  // Snapshot: akses sama dengan rekam klinis.
  const record = {
    id: 'emr-off-http-0001', patientId, createdAt: '2026-12-14T01:00:00.000Z', updatedAt: '2026-12-14T01:00:00.000Z',
    anamnesis: { keluhanUtama: 'Batuk 2 minggu (sintetis)', rps: '', rpd: '', riwayatPengobatan: '', riwayatAlergi: '' },
    physicalExam: { general: 'Tampak sakit ringan (sintetis)', vitalsNote: 'TD 120/80 mmHg (sintetis)', perSystem: '', doctorVerified: false },
    problems: [], plan: [], references: [],
  }
  const op = { opId: `${deviceId}:emr-off-http-0001:1`, kind: 'encounter.upsert', patientId, record, recordDigest: sha256Hex(jsonKanonik(record)), base: null }
  const batch = (token: string | undefined, ops: unknown, dev = deviceId) => call('POST', '/api/offline-sync/batch', token, { deviceId: dev, ops })

  assert.equal((await batch(undefined, [op])).status, 401)
  assert.equal((await batch(patient.token, [op])).status, 403, 'perangkat milik dokter tidak bisa dipakai akun lain')
  // Tim perawatan (#3323): dokter tanpa penugasan ditolak per operasi, dan penolakan itu tidak disimpan
  // sebagai hasil idempoten sehingga kiriman yang sama diterima setelah pemilik menugaskan dokter.
  const sebelumTim = await batch(doctor.token, [op])
  assert.equal(sebelumTim.status, 200)
  assert.equal(sebelumTim.body.results[0].error, 'forbidden', 'dokter di luar tim perawatan tidak bisa menulis lewat sinkron')
  assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: doctor.user.id, patientId })).status, 200)
  const first = await batch(doctor.token, [op])
  assert.equal(first.status, 200)
  assert.equal(first.body.results[0].status, 'applied')
  const replay = await batch(doctor.token, [op])
  assert.equal(replay.body.results[0].replayed, true, 'kiriman ulang setelah koneksi putus diputar ulang')
  const records = (await call('GET', `/api/clinical/records/${patientId}`, patient.token)).body.records
  assert.equal(records.filter((r: any) => r.id === 'emr-off-http-0001').length, 1, 'tidak ada duplikat')
  assert.equal(records.find((r: any) => r.id === 'emr-off-http-0001').signedAt, undefined, 'tidak ada tanda tangan dari offline')

  const snap = await call('GET', `/api/offline-sync/snapshot/${patientId}`, doctor.token)
  assert.equal(snap.status, 200)
  const base = snap.body.records.find((x: any) => x.record.id === 'emr-off-http-0001').syncBase
  assert.equal(typeof base.hash, 'string')

  // Penulis daring menyunting rps; perangkat offline menyunting rps juga dari dasar lama -> konflik, server tidak berubah.
  const online = { ...records.find((r: any) => r.id === 'emr-off-http-0001'), anamnesis: { ...record.anamnesis, rps: 'Versi daring (sintetis)' } }
  assert.equal((await call('POST', '/api/clinical/record', doctor.token, { patientId, record: online })).status, 200)
  const offlineEdit = { ...record, anamnesis: { ...record.anamnesis, rps: 'Versi offline (sintetis)' } }
  const conflict = await batch(doctor.token, [{ opId: `${deviceId}:emr-off-http-0001:2`, kind: 'encounter.upsert', patientId, record: offlineEdit, recordDigest: sha256Hex(jsonKanonik(offlineEdit)), base: { hash: base.hash, fields: base.fields } }])
  assert.deepEqual([conflict.body.results[0].status, conflict.body.results[0].reason], ['conflict', 'concurrent_edit'])
  const after = (await call('GET', `/api/clinical/records/${patientId}`, patient.token)).body.records.find((r: any) => r.id === 'emr-off-http-0001')
  assert.equal(after.anamnesis.rps, 'Versi daring (sintetis)', 'konflik tidak menimpa')

  // Perangkat hilang: dicabut, lalu ditolak saat tersambung lagi.
  assert.equal((await call('POST', `/api/offline-sync/devices/${deviceId}/revoke`, patient.token)).status, 403)
  assert.equal((await call('POST', `/api/offline-sync/devices/${deviceId}/revoke`, owner.token)).status, 200, 'pemilik bisa mencabut')
  assert.deepEqual((await call('GET', `/api/offline-sync/devices/${deviceId}/status`, doctor.token)).body.revoked, true)
  // Pemisahan akun: akun lain di peramban yang sama mendapat 403 device_other_account, bukan "dicabut".
  const statusLain = await call('GET', `/api/offline-sync/devices/${deviceId}/status`, patient.token)
  assert.deepEqual([statusLain.status, statusLain.body.error], [403, 'device_other_account'])
  assert.deepEqual([(await call('GET', '/api/offline-sync/devices/dev-tidak-ada-0001/status', doctor.token)).status], [404])
  const revoked = await batch(doctor.token, [{ ...op, opId: `${deviceId}:emr-off-http-0001:3` }])
  assert.deepEqual([revoked.status, revoked.body.error], [403, 'device_revoked'])

  // Bertahan setelah server dimulai ulang: hasil idempoten tetap ada.
  await running.restart()
  const dev2 = (await call('POST', '/api/offline-sync/devices', doctor.token, { label: 'Tablet pengganti' })).body.device.id
  assert.equal((await call('GET', `/api/offline-sync/devices/${deviceId}/status`, doctor.token)).body.revoked, true, 'pencabutan tersimpan')
  assert.notEqual(dev2, deviceId)

  // Pasien praktik baru didaftarkan offline: dokter pembuat masuk tim perawatannya, sama dengan rute daring.
  const pasienBaru = { id: 'pasien-offline-http-0001', name: 'Pasien Sintetis Lapangan', registeredOffline: true }
  const reg = await call('POST', '/api/offline-sync/batch', doctor.token, { deviceId: dev2, ops: [{ opId: `${dev2}:pt:pasien-offline-http-0001:1`, kind: 'patient.register', patient: pasienBaru, recordDigest: sha256Hex(jsonKanonik(pasienBaru)) }] })
  assert.equal(reg.body.results[0].status, 'applied', 'pasien baru dari lapangan diterima')
  assert.equal((await call('GET', `/api/clinical/records/${pasienBaru.id}`, doctor.token)).status, 200, 'pembuat bisa membaca rekamnya')
  const doctor2 = await login('offline-doctor2@localhost.test', 'dokter')
  assert.equal((await call('POST', `/api/doctors/${doctor2.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const dev3 = (await call('POST', '/api/offline-sync/devices', doctor2.token, { label: 'Tablet dokter lain' })).body.device.id
  const rebut = await call('POST', '/api/offline-sync/batch', doctor2.token, { deviceId: dev3, ops: [{ opId: `${dev3}:pt:pasien-offline-http-0001:1`, kind: 'patient.register', patient: pasienBaru, recordDigest: sha256Hex(jsonKanonik(pasienBaru)) }] })
  assert.equal(rebut.body.results[0].error, 'forbidden', 'dokter lain tidak bisa mengklaim pasien yang sudah ada lewat sinkron')
  assert.equal((await call('GET', `/api/clinical/records/${pasienBaru.id}`, doctor2.token)).status, 403)

  const audit = (await call('GET', '/api/audit', owner.token)).body
  const entries = audit.entries ?? audit.audit ?? audit
  assert.ok(entries.some((e: any) => e.action === 'offline_sync.device_revoked'))
  assert.ok(entries.some((e: any) => e.action === 'offline_sync.conflict:concurrent_edit'))
  assert.ok(entries.some((e: any) => e.action === 'care_team.self_assign_on_create' && e.target === 'pasien-offline-http-0001'))
  console.log('offlineSyncHttp: daftar/cabut perangkat, idempoten, konflik tidak menimpa, perangkat dicabut ditolak, tahan restart: lulus')
} finally { await running.stop() }

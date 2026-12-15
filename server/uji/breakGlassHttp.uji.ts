// Akses darurat (break-glass, EXT-F1-A): dokter terverifikasi di luar tim perawatan boleh membuka SATU pasien yang ada,
// hanya dengan kode alasan terstruktur + catatan, berlaku 4 jam, diaudit, dan tidak bisa dipakai pasien/dokter tanpa STR.
// HTTP nyata, mode berkas terisolasi, identitas sintetis.
import assert from 'node:assert/strict'
import { startIsolatedServer, assignCareTeam } from './support/isolatedServer.ts'

const ownerEmail = 'bg-owner@localhost.test'
const running = await startIsolatedServer('break-glass', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200)
    return r.body as { token: string; user: { id: string; role: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const treating = await login('bg-treating@localhost.test', 'dokter')
  const covering = await login('bg-covering@localhost.test', 'dokter')
  const unverified = await login('bg-unverified@localhost.test', 'dokter')
  const patient = await login('bg-patient@localhost.test', 'pasien')
  for (const d of [treating, covering]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  const pid = 'bg-practice-patient-01'
  await assignCareTeam(call, owner.token, treating.user.id, [pid])
  assert.equal((await call('POST', '/api/clinical/patient', treating.token, { patient: { id: pid, name: 'Synthetic subject' } })).status, 200)
  assert.equal((await call('POST', '/api/clinical/vital', treating.token, { patientId: pid, vital: { t: '2026-01-01T00:00:00Z', hr: 80 } })).status, 200)

  const good = { patientId: pid, reason: 'EMERGENCY_CONSULTATION', note: 'Synthetic ED consult, treating doctor unreachable' }
  // Sebelum break-glass: dokter lain ditolak.
  assert.equal((await call('GET', `/api/clinical/records/${pid}`, covering.token)).status, 403, 'off-team doctor is refused before break-glass')

  // Ditolak: bukan dokter terverifikasi, alasan bebas, catatan kosong, pasien tidak ada, id dicadangkan.
  assert.equal((await call('POST', '/api/clinical/break-glass', patient.token, good)).status, 403, 'a patient cannot break glass')
  assert.equal((await call('POST', '/api/clinical/break-glass', unverified.token, good)).status, 403, 'an unverified doctor cannot break glass')
  assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, { ...good, reason: 'CURIOUS' })).status, 400, 'free-text reason refused')
  assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, { ...good, note: 'short' })).status, 400, 'a note is required')
  assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, { ...good, patientId: 'no-such-patient' })).status, 404, 'cannot break glass into a patient that does not exist')
  assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, { ...good, patientId: `self-u-${patient.user.id}` })).status, 404, 'an account without a clinical record is not a break-glass target')
  assert.equal((await call('GET', `/api/clinical/records/${pid}`, covering.token)).status, 403, 'refused attempts grant nothing')

  // Diterima: akses terbatas waktu ke pasien itu saja.
  const ok = await call('POST', '/api/clinical/break-glass', covering.token, good)
  assert.equal(ok.status, 200)
  assert.equal(ok.body.reason, 'EMERGENCY_CONSULTATION')
  const sisa = Date.parse(ok.body.expiresAt) - Date.now()
  assert.ok(sisa > 3.9 * 3600_000 && sisa <= 4 * 3600_000, 'access lasts four hours')
  assert.equal((await call('GET', `/api/clinical/records/${pid}`, covering.token)).status, 200, 'break-glass opens the patient')
  assert.equal((await call('GET', `/api/clinical/records/self-u-${patient.user.id}`, covering.token)).status, 403, 'break-glass covers only the named patient')

  // Diaudit dengan alasan; pemilik melihatnya.
  const audit = (await call('GET', '/api/audit', owner.token)).body.entries as unknown[]
  const teks = JSON.stringify(audit)
  assert.ok(teks.includes('emr.break_glass:EMERGENCY_CONSULTATION'), 'break-glass is audited with its reason code')
  assert.ok(teks.includes('emr.break_glass.rejected:invalid-reason'), 'refused attempts are audited too')
  assert.ok(!teks.includes('Synthetic ED consult'), 'the free-text note stays out of the audit trail')

  // Kedaluwarsa: setelah 4 jam akses hilang dengan sendirinya (geser waktu di berkas data, mulai ulang server).
  await running.restart((data) => {
    for (const a of data.clinical.aksesDarurat) { a.dibuka = new Date(Date.now() - 5 * 3600_000).toISOString(); a.berakhir = new Date(Date.now() - 3600_000).toISOString() }
  })
  assert.equal((await call('GET', `/api/clinical/records/${pid}`, covering.token)).status, 403, 'expired break-glass grants nothing')

  // Batas harian: 5 per dokter per 24 jam (yang kedaluwarsa tadi masih terhitung dalam 24 jam).
  for (let i = 0; i < 4; i++) assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, good)).status, 200)
  assert.equal((await call('POST', '/api/clinical/break-glass', covering.token, good)).status, 429, 'daily limit applies')
  console.log('breakGlassHttp: verified-doctor-only, reason code + note, single patient, 4h expiry, audited, daily limit; passed')
} finally {
  await running.stop()
}

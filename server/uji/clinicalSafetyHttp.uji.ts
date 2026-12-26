// Kejadian keselamatan dan kunci penutupan kunjungan lewat HTTP nyata, termasuk restart. Data sintetis; tanda tangan
// adalah fixture alur kerja, bukan persetujuan klinis.
import assert from 'node:assert/strict'
import { startIsolatedServer, assignCareTeam } from './support/isolatedServer.ts'

const ownerEmail = 'safety-owner@localhost.test'
const running = await startIsolatedServer('clinical-safety', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200); return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const [doctor, second, outsider] = [await login('safety-doctor@localhost.test', 'dokter'), await login('safety-second@localhost.test', 'dokter'), await login('safety-outsider@localhost.test', 'dokter')]
  const patient = await login('safety-patient@localhost.test', 'pasien')
  for (const d of [doctor, second, outsider]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const pid = `self-u-${patient.user.id}`
  await assignCareTeam(call, owner.token, doctor.user.id, [pid]); await assignCareTeam(call, owner.token, second.user.id, [pid])
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: pid, name: 'Synthetic subject' } })).status, 200)
  const audit = async (aksi: string) => { const a = (await call('GET', '/api/audit', owner.token)).body; return ((a.entries ?? a.audit ?? a) as { action: string }[]).filter((e) => e.action === aksi).length }
  const encounters = async () => (await call('GET', `/api/clinical/encounters/${pid}`, doctor.token)).body.encounters as any[]
  let urut = 0
  const tandaTangan = async () => {
    const id = `synthetic-record-${++urut}`
    const r = await call('POST', '/api/clinical/record', doctor.token, { patientId: pid, record: { id, patientId: pid, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', anamnesis: { keluhanUtama: 'Synthetic' }, physicalExam: { general: 'Synthetic', doctorVerified: true }, problems: [], plan: [], references: [], signedAt: 'sign-intent' } })
    assert.equal(r.status, 200); return id
  }
  const tutup = (body = {}, token = doctor.token) => call('POST', '/api/clinical/encounter/close', token, { patientId: pid, ...body })

  // 1. Tanpa kewajiban, penutupan bekerja persis seperti sebelumnya.
  await tandaTangan()
  const bersih = await tutup(); assert.equal(bersih.status, 200); assert.equal(bersih.body.openObligations, undefined); assert.equal(bersih.body.encounter.safetyClosure, undefined)

  // 2. Akses: pasien, tanpa login, dan dokter di luar tim ditolak; kejadian tidak bocor lewat simpanan klinis mentah.
  const LAPOR = { patientId: pid, findings: 'Synthetic breathlessness marker', rationale: 'Worse than yesterday', requiredResponse: 'Assess today', disposition: { emergency: 'no', referralIndicated: 'yes', withinCompetency: 'yes', withinFacilityCapability: 'no', dangerousUncertainty: 'yes', monitoringAvailable: 'no' } }
  assert.equal((await call('POST', '/api/safety-events', undefined, LAPOR)).status, 401)
  assert.equal((await call('POST', '/api/safety-events', patient.token, LAPOR)).status, 403)
  assert.equal((await call('POST', '/api/safety-events', outsider.token, LAPOR)).status, 403)
  assert.equal((await call('POST', '/api/safety-events', owner.token, LAPOR)).body.error, 'role-not-permitted', 'pemilik bukan klinisi')
  const rendah = await call('POST', '/api/safety-events', doctor.token, { ...LAPOR, level: 2 }); assert.equal(rendah.status, 422); assert.equal(rendah.body.error, 'level-below-policy')
  assert.deepEqual((await call('GET', `/api/safety-events?patientId=${pid}`, doctor.token)).body.events, [], 'penolakan tidak menyimpan apa pun')
  const e = await call('POST', '/api/safety-events', doctor.token, LAPOR)
  assert.equal(e.status, 201); assert.equal(e.body.level, 3); assert.equal(e.body.owner.id, doctor.user.id); assert.deepEqual(e.body.missing, ['due', 'patient-informed'])
  assert.equal((await call('GET', `/api/safety-events/${e.body.id}`, outsider.token)).status, 404, 'keberadaan tidak dibocorkan')
  assert.equal((await call('GET', `/api/safety-obligations?patientId=${pid}`, outsider.token)).status, 403)
  for (const t of [owner.token, doctor.token, patient.token]) assert.ok(!JSON.stringify((await call('GET', '/api/clinical', t)).body).includes('breathlessness marker'))
  const pemberitahuan = JSON.stringify((await call('GET', '/api/notifications', second.token)).body)
  assert.match(pemberitahuan, /A patient on your care team needs attention/, 'klinisi lain dalam tim diberi tahu')
  assert.ok(!pemberitahuan.includes('breathlessness') && !pemberitahuan.includes(pid), 'pemberitahuan tidak memuat data pasien')

  // 3. Kunjungan tidak bisa ditutup diam-diam, dan penolakan tidak mengubah apa pun.
  const rekam = await tandaTangan()
  const sebelum = (await encounters()).length, ditolak = await audit('emr.encounter_close_refused:unresolved_safety_obligations')
  const tahan = await tutup()
  assert.equal(tahan.status, 409); assert.equal(tahan.body.error, 'unresolved_safety_obligations'); assert.deepEqual(tahan.body.obligations.map((o: any) => [o.id, o.blocking]), [[e.body.id, true]])
  assert.equal((await encounters()).length, sebelum); assert.equal(await audit('emr.encounter_close_refused:unresolved_safety_obligations'), ditolak + 1)
  assert.equal((await tutup({ override: { ids: [], rationale: 'x', evidence: 'x', alternativePlan: 'x' } })).status, 409, 'item yang tidak disebut tidak ikut dikesampingkan')
  assert.equal((await tutup({}, second.token)).status, 409, 'klinisi lain juga tertahan')
  // Menulis rekam tetap boleh: kuncinya hanya pada penutupan.
  assert.equal((await call('POST', '/api/clinical/vital', doctor.token, { patientId: pid, vital: { note: 'Synthetic' } })).status, 200)

  // 4. Pengesampingan: berhasil, tersimpan, dan item aslinya tetap terbuka bersama permintaan tinjauan kedua.
  const lewat = await tutup({ override: { ids: [e.body.id], rationale: 'Ambulance is here', evidence: 'Spoke to the crew', alternativePlan: 'Second doctor calls the hospital' } })
  assert.equal(lewat.status, 200); assert.equal(lewat.body.encounter.encounterId, rekam); assert.deepEqual(lewat.body.encounter.safetyClosure.override.ids, [e.body.id])
  const tinjau = lewat.body.encounter.safetyClosure.override.eventId as string
  assert.equal(await audit('emr.encounter_close_override'), 1)

  // 5. Restart: kewajiban selamat dari berhentinya proses.
  await running.restart()
  const sesudah = (await call('GET', `/api/safety-obligations?patientId=${pid}`, doctor.token)).body
  assert.deepEqual(sesudah.obligations.map((o: any) => o.id).sort(), [e.body.id, tinjau].sort()); assert.ok(sesudah.clinicians.some((c: any) => c.id === second.user.id && c.name))
  const maju = (id: string, body: unknown, token = doctor.token) => call('POST', `/api/safety-events/${id}/advance`, token, body)
  const catat = (id: string, body: unknown, token = doctor.token) => call('POST', `/api/safety-events/${id}/entries`, token, body)
  const HASIL = { to: 'resolved', resolution: { outcome: 'treated-here', note: 'Synthetic outcome' } }
  const tuntas = async (id: string, token: string, tanpaBukti: [number, string]) => {
    for (const to of ['acknowledged', 'acting']) assert.equal((await maju(id, { to }, token)).status, 200)
    const awal = await maju(id, HASIL, token); assert.deepEqual([awal.status, awal.body.error], tanpaBukti)
    for (const kind of ['action', 'patient-informed']) assert.equal((await catat(id, { kind, text: 'Synthetic' }, token)).status, 200)
  }
  await tuntas(e.body.id, doctor.token, [400, 'evidence-required']); assert.equal((await maju(e.body.id, HASIL)).status, 200)
  // Pengesampingan ditinjau dokter lain: pembuatnya ditolak sejak awal, dengan atau tanpa bukti.
  await tuntas(tinjau, doctor.token, [403, 'second-clinician-required'])
  const sendiri = await maju(tinjau, HASIL); assert.equal(sendiri.status, 403); assert.equal(sendiri.body.error, 'second-clinician-required')
  assert.equal((await maju(tinjau, HASIL, second.token)).status, 200)
  await tandaTangan(); assert.equal((await tutup()).status, 200, 'setelah semua selesai kunjungan menutup biasa')

  // 6. Akses darurat: dokter di luar tim yang menolong pasien bisa mencatat eskalasi.
  assert.equal((await call('POST', '/api/clinical/break-glass', outsider.token, { patientId: pid, reason: 'EMERGENCY_CONSULTATION', note: 'Synthetic emergency consultation' })).status, 200)
  assert.equal((await call('POST', '/api/safety-events', outsider.token, { ...LAPOR, disposition: { ...LAPOR.disposition, emergency: 'yes' } })).body.level, 4)

  // 7. Perawat melapor tanpa rencana pemantauan; ia tahu berapa klinisi yang dipanggil, dan tahu bila tidak ada satu pun.
  const perawat = await login('safety-nurse@localhost.test', 'pasien'), jauh = 'synthetic-no-clinician'
  assert.equal((await call('POST', '/api/safety-events', perawat.token, LAPOR)).status, 403, 'belum berperan perawat')
  assert.equal((await call('POST', '/api/owner/staff-role', owner.token, { userId: perawat.user.id, role: 'perawat' })).status, 200)
  assert.equal((await call('POST', '/api/safety-events', perawat.token, LAPOR)).status, 403, 'belum ditugaskan ke pasien ini')
  for (const patientId of [pid, jauh]) assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: perawat.user.id, patientId })).status, 200)
  const kabar = async (t: string) => ((await call('GET', '/api/notifications', t)).body.notifications as unknown[]).length
  const [k1, k2] = [await kabar(doctor.token), await kabar(second.token)]
  const { disposition: _d, ...singkat } = LAPOR
  const suara = await call('POST', '/api/safety-events', perawat.token, singkat)
  assert.equal(suara.status, 201); assert.equal(suara.body.source, 'nurse'); assert.equal(suara.body.owner, null); assert.equal(suara.body.level, 2, 'tanpa jawaban bukan rutin'); assert.equal(suara.body.alerted, 2)
  assert.deepEqual([await kabar(doctor.token), await kabar(second.token)], [k1 + 1, k2 + 1])
  const sepi = await call('POST', '/api/safety-events', perawat.token, { ...singkat, patientId: jauh })
  assert.equal(sepi.status, 201, 'laporan tetap tersimpan'); assert.equal(sepi.body.alerted, 0); assert.equal(await audit('safety_event.raised:no_clinician_to_alert'), 1)
  assert.deepEqual((await call('GET', '/api/safety-events?open=1', perawat.token)).body.events.filter((x: any) => x.source === 'nurse').map((x: any) => x.patientId).sort(), [pid, jauh].sort())
  for (const to of ['acting', 'dismissed']) assert.notEqual((await maju(suara.body.id, { to }, perawat.token)).status, 200, 'perawat tidak menutup laporannya sendiri')
  assert.equal((await maju(suara.body.id, { to: 'acknowledged' })).body.owner.id, doctor.user.id)

  // 8. Tuas mundur: dengan kunci dimatikan, penutupan berjalan tetapi kewajibannya tetap dilaporkan.
  await tandaTangan(); assert.equal((await tutup()).status, 409)
  console.log('clinicalSafetyHttp: access, interlock, override with second review, restart, break-glass; passed')
} finally { await running.stop() }

const longgar = await startIsolatedServer('clinical-safety-off', ownerEmail, { env: { CLINICAL_SAFETY_INTERLOCK: 'off' } })
try {
  const { call } = longgar
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body as { token: string; user: { id: string } }
  const owner = await login(ownerEmail, 'pasien'), doctor = await login('safety-doctor@localhost.test', 'dokter')
  assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const patientId = 'synthetic-safety-off'
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: patientId, name: 'Synthetic' } })).status, 200)
  assert.equal((await call('POST', '/api/safety-events', doctor.token, { patientId, findings: 'x', rationale: 'x', requiredResponse: 'x', level: 4 })).status, 201)
  assert.equal((await call('POST', '/api/clinical/record', doctor.token, { patientId, record: { id: 'r1', patientId, anamnesis: {}, physicalExam: { general: 'x', doctorVerified: true }, problems: [], plan: [], references: [], signedAt: 'sign-intent' } })).status, 200)
  const r = await call('POST', '/api/clinical/encounter/close', doctor.token, { patientId })
  assert.equal(r.status, 200); assert.equal(r.body.openObligations.length, 1, 'kewajiban tetap terlihat walau kunci dimatikan')
  console.log('clinicalSafetyHttp: interlock off reports without blocking; passed')
} finally { await longgar.stop() }

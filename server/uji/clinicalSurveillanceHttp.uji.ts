// Pemantauan perburukan lewat HTTP nyata: hak akses, satu jalan tanda vital, server mati lalu hidup lagi, dan keadaan mati.
// Data sintetis; bukan validasi klinis.
import assert from 'node:assert/strict'
import { startIsolatedServer, assignCareTeam } from './support/isolatedServer.ts'

const ownerEmail = 'surveil-owner@localhost.test'
const NORMAL = { respRate: 16, spo2: 98, systolic: 120, diastolic: 80, heartRate: 72, tempC: 36.8, onOxygen: false, consciousness: 'alert' }
const kini = () => new Date().toISOString()
const jalan = await startIsolatedServer('surveillance', ownerEmail)
try {
  const { call } = jalan
  const login = async (email: string, role: string) => { const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email }); assert.equal(r.status, 200); return r.body as { token: string; user: { id: string } } }
  const owner = await login(ownerEmail, 'pasien'), patient = await login('surveil-patient@localhost.test', 'pasien')
  const [doctor, second, outsider] = [await login('surveil-doctor@localhost.test', 'dokter'), await login('surveil-second@localhost.test', 'dokter'), await login('surveil-outsider@localhost.test', 'dokter')]
  for (const d of [doctor, second, outsider]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const pid = `self-u-${patient.user.id}`
  for (const d of [doctor, second]) await assignCareTeam(call, owner.token, d.user.id, [pid])
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: pid, name: 'Synthetic subject' } })).status, 200)
  const RENCANA = { patientId: pid, reason: 'Day 2 after surgery marker', basis: 'Agreed at discharge', measurements: ['respRate', 'spo2', 'systolic', 'heartRate', 'tempC', 'onOxygen', 'consciousness'], everyMinutes: 240, until: new Date(Date.now() + 3 * 86_400_000).toISOString(), eligibility: { aged16OrOver: 'yes', pregnant: 'no', hypercapnicOxygenTarget: 'no' } }

  // 1. Akses: hanya klinisi tim yang memulai; yang lain ditolak dan tidak melihat apa pun.
  for (const [t, status] of [[undefined, 401], [patient.token, 403], [owner.token, 403], [outsider.token, 403]] as const) assert.equal((await call('POST', '/api/monitoring-plans', t, RENCANA)).status, status)
  const kurang = await call('POST', '/api/monitoring-plans', doctor.token, { ...RENCANA, everyMinutes: undefined }); assert.equal(kurang.status, 400); assert.deepEqual(kurang.body.missing, ['everyMinutes'])
  const p = await call('POST', '/api/monitoring-plans', doctor.token, RENCANA); assert.equal(p.status, 201); assert.ok(p.body.nextDueAt)
  assert.equal((await call('POST', '/api/monitoring-plans', second.token, RENCANA)).status, 409, 'satu rencana aktif per pasien')
  const daftar = async (t: string) => (await call('GET', `/api/monitoring-plans?patientId=${pid}`, t)).body
  const d1 = await daftar(second.token); assert.equal(d1.on, true); assert.equal(d1.watching, true); assert.ok(d1.lastSweepAt, 'jadwal sudah diperiksa sekali sejak server hidup'); assert.equal(d1.plans.length, 1)
  assert.deepEqual((await daftar(outsider.token)).plans, []); assert.equal((await call('GET', '/api/monitoring-plans', patient.token)).status, 403)
  for (const t of [owner.token, doctor.token, patient.token]) assert.ok(!JSON.stringify((await call('GET', '/api/clinical', t)).body).includes('surgery marker'), 'rencana tidak bocor lewat simpanan klinis mentah')

  // 2. Tanda vital dokter dinilai; pasien hanya tahu timnya dipanggil.
  const vital = (t: string, id: string, x: object) => call('POST', '/api/clinical/vital', t, { patientId: pid, vital: { id, takenAt: kini(), ...x } })
  const biasa = await vital(doctor.token, 'v1', NORMAL); assert.equal(biasa.body.surveillance.assessment.score, 0); assert.equal(biasa.body.surveillance.countsAsMonitoring, true); assert.equal(biasa.body.surveillance.eventId, null)
  const setengah = await vital(doctor.token, 'v2', { heartRate: 80 }); assert.equal(setengah.body.surveillance.assessment.score, null); assert.equal(setengah.body.surveillance.countsAsMonitoring, false)
  const dariPasien = await vital(patient.token, 'v3', { ...NORMAL, spo2: 88 }); assert.deepEqual(dariPasien.body, { ok: true, careTeamAlerted: true })
  const kejadian = async () => (await call('GET', `/api/safety-events?patientId=${pid}`, doctor.token)).body.events as any[]
  assert.equal((await kejadian()).length, 1); assert.equal((await kejadian())[0].source, 'surveillance'); assert.equal((await kejadian())[0].owner.id, doctor.user.id)
  await vital(patient.token, 'v3', { ...NORMAL, spo2: 88 }); assert.equal((await kejadian())[0].entries.length, 0, 'kiriman ulang tidak dinilai dua kali')
  const pemberitahuan = JSON.stringify((await call('GET', '/api/notifications', second.token)).body)
  assert.match(pemberitahuan, /A patient on your care team needs attention/); assert.ok(!/NEWS2|SpO|surgery marker/.test(pemberitahuan) && !pemberitahuan.includes(pid), 'tanpa data pasien')

  // 3. Rute pengamatan staf: penugasan wajib, angka mustahil ditolak, pencatat dari sesi.
  const amati = (t: string | undefined, x: object) => call('POST', `/api/monitoring-plans/${p.body.id}/observations`, t, { takenAt: kini(), ...x })
  assert.equal((await amati(undefined, { id: 'o1', ...NORMAL })).status, 401)
  for (const [t, s] of [[patient.token, 403], [owner.token, 404], [outsider.token, 404]] as const) assert.equal((await amati(t, { id: 'o1', ...NORMAL })).status, s)
  assert.deepEqual((await amati(second.token, { id: 'o1', ...NORMAL, tempC: 368 })).body, { error: 'invalid-input', missing: ['tempC'] })
  assert.equal((await amati(second.token, { id: 'o1', ...NORMAL, dicatatOleh: { id: 'someone', klinisi: true } })).status, 201)
  assert.deepEqual((await amati(second.token, { id: 'o1', ...NORMAL })).body, { duplicate: true })
  const tersimpan = (await call('GET', '/api/clinical', doctor.token)).body.vitals[pid].find((x: any) => x.id === 'o1'); assert.deepEqual(tersimpan.dicatatOleh, { id: second.user.id, klinisi: true })

  // Pengukuran sebagian hanya keluar lewat pemantauan, dengan yang tidak diukur disebut; layar tanda vital biasa tidak menerimanya.
  assert.equal((await amati(second.token, { id: 'o2', takenAt: kini(), heartRate: 88 })).status, 201)
  assert.deepEqual((await amati(second.token, { id: 'o3', ...NORMAL, diastolic: 130 })).body, { error: 'invalid-input', missing: ['diastolic'] })
  for (const t of [doctor.token, owner.token, patient.token]) { const v = (await call('GET', '/api/clinical', t)).body.vitals[pid]; assert.ok(v.some((x: any) => x.id === 'o1')); assert.ok(!v.some((x: any) => x.id === 'o2')) }
  const terbaru = (await daftar(second.token)).plans[0].recent; assert.equal(terbaru[0].values.heartRate, 88); assert.ok(terbaru[0].missing.includes('spo2')); assert.equal(terbaru[0].byStaff, true); assert.ok(terbaru.some((x: any) => x.byStaff === false))

  // 4. Server mati saat jadwal lewat: begitu hidup lagi, celahnya sudah dilaporkan.
  await jalan.restart()
  assert.equal((await kejadian()).length, 1, 'belum terlambat: tidak ada peringatan palsu setelah restart')
  assert.equal((await daftar(doctor.token)).plans[0].missedIntervals, 0)

  await jalan.restart((data) => {
    const mundur = (s: string) => new Date(Date.parse(s) - 13 * 3_600_000).toISOString(), rencana = data.clinical.rencanaPantau[p.body.id]
    rencana.startedAt = mundur(rencana.startedAt); rencana.lastCompleteAt = mundur(rencana.lastCompleteAt)
  })
  const terlewat = (await kejadian()).filter((x) => x.surveillance?.group === 'missed')
  assert.equal(terlewat.length, 1, 'sapuan pertama setelah server hidup melaporkan celahnya'); assert.match(terlewat[0].findings, /No complete observation since/)
  await jalan.restart(); assert.equal((await kejadian()).length, 2, 'restart berikutnya tidak menggandakan')

  // 5. Mengakhiri butuh klinisi dan alasan.
  assert.equal((await call('POST', `/api/monitoring-plans/${p.body.id}/end`, outsider.token, { reason: 'x' })).status, 404)
  assert.equal((await call('POST', `/api/monitoring-plans/${p.body.id}/end`, doctor.token, {})).status, 400)
  assert.equal((await call('POST', `/api/monitoring-plans/${p.body.id}/end`, doctor.token, { reason: 'Seen in clinic' })).status, 200)
  assert.equal((await vital(doctor.token, 'v4', { spo2: 80 })).body.surveillance, undefined)
  assert.equal((await kejadian()).length, 2, 'mengakhiri rencana tidak menghapus kejadian yang terbuka')
} finally { await jalan.stop() }

const mati = await startIsolatedServer('surveillance-off', ownerEmail, { env: { CLINICAL_SURVEILLANCE: 'off' } })
try {
  const { call } = mati
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body as { token: string; user: { id: string } }
  const owner = await login(ownerEmail, 'pasien'), doctor = await login('surveil-doctor@localhost.test', 'dokter')
  assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: 'synthetic-off', name: 'Synthetic' } })).status, 200)
  const r = await call('POST', '/api/monitoring-plans', doctor.token, { patientId: 'synthetic-off' }); assert.equal(r.status, 503); assert.equal(r.body.error, 'surveillance-off')
  assert.deepEqual((await call('GET', '/api/monitoring-plans', doctor.token)).body, { on: false, watching: false, lastSweepAt: null, plans: [] }, 'layar bisa membedakan mati dari tidak ada masalah')
  assert.deepEqual((await call('POST', '/api/clinical/vital', doctor.token, { patientId: 'synthetic-off', vital: { id: 'x', spo2: 80 } })).body, { ok: true })
} finally { await mati.stop() }
console.log('clinicalSurveillanceHttp: access, single vital path, patient-safe answers, restart, off state; passed')

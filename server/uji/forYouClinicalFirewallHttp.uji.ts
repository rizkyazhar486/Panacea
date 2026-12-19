// PHI firewall For You ↔ Clinical (blueprint PanaceaMed OS, 2026-12-16): rekam medis tidak boleh terbaca lewat
// permukaan For You / sosial / pribadi. Server NYATA, mode berkas terisolasi, identitas dan isi klinis SINTETIS.
// Setiap isian klinis membawa penanda unik; semua endpoint For You/sosial dirayapi sebagai anonim, pasien lain,
// dokter di luar tim, dan pasien itu sendiri. Penanda klinis tidak boleh muncul di respons mana pun.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { assignCareTeam, startIsolatedServer } from './support/isolatedServer.ts'

const tag = randomBytes(5).toString('hex')
const M = {
  emrName: `SYNTH-EMR-NAME-${tag}`,
  mrn: `SYNTH-MRN-${tag}`,
  complaint: `SYNTH-COMPLAINT-${tag}`,
  history: `SYNTH-HISTORY-${tag}`,
  exam: `SYNTH-EXAM-${tag}`,
  lab: `SYNTH-LAB-${tag}`,
  referral: `SYNTH-REFERRAL-${tag}`,
  allergy: `SYNTH-ALLERGY-${tag}`,
}
const semuaPenanda = Object.values(M)

// Permukaan For You / sosial / pribadi (bukan klinis). Rute klinis sengaja tidak masuk daftar ini.
const PERMUKAAN = (emailPasien: string) => [
  '/api/posts', '/api/meets', '/api/clubs', `/api/users/search?q=${encodeURIComponent('synth')}`,
  `/api/users/search?q=${encodeURIComponent(M.emrName)}`,
  '/api/connect/saya', '/api/connect/dek', `/api/connect/profil/${encodeURIComponent(emailPasien)}`,
  '/api/notifications', '/api/hr-notifications', '/api/reminders', '/api/settings', '/api/auth/me',
  '/api/workouts', '/api/creator/subs', '/api/sports/favorites', '/api/markets/watchlist', '/api/wallet',
  '/api/health-profile', '/api/second-opinion', '/api/promo',
  '/api/keadaan-longitudinal', '/api/lab-log', '/api/health-alerts/context', '/api/care/plans', '/api/lab-log/shares',
]

// Lapisan bersama "rekam diri": pasien membaca rekam medisnya sendiri (hak akses pasien). Bukan permukaan For You;
// For You hanya memakainya sebagai pemicu muat ulang, tidak menampilkan isinya (ForYouHub.tsx). Pemirsa lain: nol.
const REKAM_DIRI = new Set(['/api/keadaan-longitudinal'])

const ownerEmail = 'fy-owner@localhost.test'
const running = await startIsolatedServer('fy-firewall', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: `Account ${email.split('@')[0]}` })
    assert.equal(r.status, 200); return r.body as { token: string; user: { id: string; email: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const pasien = await login('fy-patient@localhost.test', 'pasien')
  const pasienLain = await login('fy-other@localhost.test', 'pasien')
  const dokter = await login('fy-doc@localhost.test', 'dokter')
  const dokterLain = await login('fy-doc2@localhost.test', 'dokter')
  for (const d of [dokter, dokterLain]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const patientId = `self-u-${pasien.user.id}`
  await assignCareTeam(call, owner.token, dokter.user.id, [patientId])

  // ── Isi klinis sintetis oleh dokter tim perawatan ─────────────────────────────────────────────────
  assert.equal((await call('POST', '/api/clinical/patient', dokter.token, { patient: { id: patientId, name: M.emrName, sex: 'P', dob: '1990-01-01', mrn: M.mrn, allergies: [M.allergy], chronicConditions: [], riskFlags: [] } })).status, 200)
  const record = { id: 'fy-record', patientId, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    anamnesis: { keluhanUtama: M.complaint, rps: M.history }, physicalExam: { general: M.exam }, problems: [], plan: [], references: [], clinically_reviewed: false }
  assert.equal((await call('POST', '/api/clinical/record', dokter.token, { patientId, record })).status, 200)
  assert.equal((await call('POST', '/api/lab-results', dokter.token, { patientId, item: { name: 'Synthetic observation', valueText: M.lab, collectedAt: '2026-01-01' }, source: 'lab-intake' })).status, 201)
  assert.equal((await call('POST', '/api/referrals', dokter.token, { patientId, kind: 'specialist', reason: M.referral, toFacility: 'Synthetic facility' })).status, 201)

  // Penanda memang tersimpan dan terbaca lewat jalur klinis yang sah (kalau tidak, uji di bawah kosong maknanya).
  const klinis = JSON.stringify((await call('GET', `/api/clinical/records/${patientId}`, dokter.token)).body)
  for (const m of [M.complaint, M.history, M.exam]) assert.ok(klinis.includes(m), 'the clinical path really holds the synthetic record')

  // Pasien juga memakai For You seperti biasa: satu unggahan sosial.
  // Kontrol positif: penanda kontrol di caption HARUS terlihat oleh perayap (bukti perayap memang membaca isi).
  const KONTROL = `SYNTH-CONTROL-${tag}`
  assert.equal((await call('POST', '/api/posts', pasien.token, { kind: 'image', activity: 'Jalan pagi', caption: `Synthetic morning walk ${KONTROL}` })).status, 200)

  // ── Perayapan permukaan For You ───────────────────────────────────────────────────────────────────
  const pemirsa: Array<[string, string | undefined]> = [
    ['anonymous', undefined], ['another patient', pasienLain.token], ['off-team doctor', dokterLain.token],
    ['the patient', pasien.token], ['care-team doctor', dokter.token],
  ]
  let diperiksa = 0, ok200 = 0, kontrolTerlihat = 0, rekamDiriSendiri = 0
  const temuan: string[] = []
  for (const [siapa, token] of pemirsa) {
    for (const path of PERMUKAAN(pasien.user.email)) {
      const r = await call('GET', path, token)
      diperiksa++; if (r.status === 200) ok200++
      const teks = JSON.stringify(r.body ?? '')
      if (teks.includes(KONTROL)) kontrolTerlihat++
      if (siapa === 'the patient' && REKAM_DIRI.has(path)) { if (teks.includes(M.complaint)) rekamDiriSendiri++; continue }
      for (const m of semuaPenanda) if (teks.includes(m)) temuan.push(`${siapa} ${path} → ${Object.entries(M).find(([, v]) => v === m)![0]}`)
    }
  }
  assert.ok(kontrolTerlihat >= pemirsa.length, `positive control: every viewer's crawl saw the control post (${kontrolTerlihat})`)
  assert.ok(ok200 >= diperiksa / 2, `most surfaces answered 200, so the crawl read real content (${ok200}/${diperiksa})`)
  assert.equal(rekamDiriSendiri, 1, 'the patient can read their own record on the self-record path')
  assert.deepEqual(temuan, [], `clinical markers leaked into For You / social surfaces:\n${temuan.join('\n')}`)

  // Rekam medis tetap tertutup bagi pemirsa di luar tim pada jalur klinis itu sendiri.
  for (const [siapa, token] of [['another patient', pasienLain.token], ['off-team doctor', dokterLain.token], ['anonymous', undefined]] as const) {
    const r = await call('GET', `/api/clinical/records/${patientId}`, token)
    assert.ok([401, 403, 404].includes(r.status), `${siapa} cannot read the record (got ${r.status})`)
    assert.ok(!semuaPenanda.some((m) => JSON.stringify(r.body ?? '').includes(m)), `${siapa}: refusal body carries no clinical content`)
  }
  console.log(`forYouClinicalFirewallHttp: ${diperiksa} For You/social responses (${ok200} with 200; control marker seen ${kontrolTerlihat}x) across 5 viewers carry none of ${semuaPenanda.length} synthetic clinical markers (EMR name, MRN, allergy, complaint, history, exam, lab, referral); the patient alone reads their own record on the self-record path; off-team and anonymous readers refused on the clinical path; passed`)
} finally {
  await running.stop()
}

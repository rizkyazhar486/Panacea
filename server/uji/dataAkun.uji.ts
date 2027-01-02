// E4: hapus akun, salinan data, dan penarikan persetujuan. Data sintetis; server nyata pada berkas terpisah.
// Bagian 1 aturan murni, bagian 2 penyimpanan MongoDB tiruan, bagian 3 HTTP dengan restart dan waktu yang dimundurkan di berkas.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hapusDataAkun, hapusDataKesehatan, hitungDitahan, KOLEKSI_KESEHATAN, kumpulkanEkspor, perluIdentitas, PETA_DATA_AKUN } from '../src/modules/accountData/domain/petaData.js'
import { jatuhTempo, kabarDataDihapus, MASA_TUNGGU, yangJatuhTempo } from '../src/modules/accountData/domain/jadwal.js'
import { menambahDataKesehatan } from '../src/modules/accountData/http/routes.js'
import { DAY_MS, validatePolicy } from '../src/modules/retention/domain/retentionPolicy.js'
import { simpanIrisan } from '../src/irisanPenyimpanan.js'
import { startIsolatedServer } from './support/isolatedServer.ts'

// ── 1. Gerbang kebijakan dan kelengkapan ────────────────────────────────────
{
  const kebijakan = JSON.parse(readFileSync(new URL('../../governance/RETENTION_POLICY.json', import.meta.url), 'utf8'))
  assert.ok(validatePolicy(kebijakan).ok)
  assert.deepEqual({ ...MASA_TUNGGU }, kebijakan.accountDeletion, 'angka di kode harus sama persis dengan berkas kebijakan')
  assert.equal(kebijakan.status, 'approved')
  for (const k of ['clinical-records', 'self-recorded-health', 'account-data', 'financial-records']) assert.equal(kebijakan.rules[k].maxAgeDays, null, `${k} disimpan tanpa batas waktu`)

  // Setiap koleksi di `interface DB` wajib punya keputusan; koleksi baru tanpa keputusan menggagalkan uji ini.
  const store = readFileSync(new URL('../src/store.ts', import.meta.url), 'utf8')
  const isi = store.slice(store.indexOf('interface DB {'), store.indexOf('\n}\n', store.indexOf('interface DB {')))
  const kunci = [...isi.matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => m[1])
  assert.ok(kunci.length > 45, `hanya ${kunci.length} koleksi terbaca`)
  const pemeriksa = (daftar: string[]) => daftar.filter((k) => !PETA_DATA_AKUN[k])
  assert.deepEqual(pemeriksa(kunci), [])
  assert.deepEqual(pemeriksa([...kunci, 'koleksiBaruTanpaKeputusan']), ['koleksiBaruTanpaKeputusan'], 'kontrol negatif')
  assert.deepEqual(Object.keys(PETA_DATA_AKUN).filter((k) => k !== 'audit' && !kunci.includes(k)), [], 'peta tidak boleh menyebut koleksi yang tidak ada')
  for (const k of ['clinical', 'carePlans', 'labReviews', 'secondOpinions', 'orders', 'audit']) assert.equal(PETA_DATA_AKUN[k].nasib, 'tahan', k)
}

const A = { id: 'aaa', email: 'pasien.a@contoh.test' }, B = { id: 'bbb', email: 'pasien.b@contoh.test' }
const keadaan = (): Record<string, any> => {
  const perSurel = (isi: (e: string) => unknown) => ({ [A.email]: isi(A.email), [B.email]: isi(B.email) })
  const perId = (isi: (e: string) => unknown) => ({ [A.id]: isi(A.id), [B.id]: isi(B.id) })
  return {
    users: [{ ...A, name: 'Sintetis A', role: 'pasien', createdAt: '2026-01-01T00:00:00.000Z' }, { ...B, name: 'Sintetis B', role: 'pasien', createdAt: '2026-01-01T00:00:00.000Z' }],
    healthProfiles: perSurel((e) => ({ catatan: e })), hrSeries: perSurel(() => [{ t: 1, bpm: 60, kind: 'avg' }]), sleepSeries: perSurel(() => [{ date: '2026-01-01' }]),
    deviceWorkouts: perSurel(() => [{ id: 'w' }]), hrNotifications: perSurel(() => [{ id: 'n' }]), webhookDeliveries: perSurel(() => [{ at: 'x' }]),
    healthWebhookTokens: { tokA: A.email, tokB: B.email }, ringkasan: perId(() => ({ kkal: 1 })), labLogs: perSurel(() => ({ log: {}, diperbaruiPada: 'x' })),
    settings: perId((i) => ({ dari: i })), pushSubs: perId(() => [1]), notifications: perId(() => [1]), reminders: perId(() => [{ id: 'r' }]), sportsFavorites: perId(() => ['epl:X']),
    feedback: [{ id: 'f1', userId: A.id }, { id: 'f2', userId: B.id }],
    posts: [{ id: 'p1', authorEmail: A.email, caption: 'a' }, { id: 'p2', authorEmail: B.email, caption: 'b', reactions: { '👍': [A.email, B.email] } }],
    meets: [{ id: 'm1', hostEmail: A.email, hostName: 'Sintetis A', participants: [B.email], maybes: [] }, { id: 'm2', hostEmail: B.email, hostName: 'Sintetis B', participants: [A.email], maybes: [] }],
    clubs: [{ id: 'c1', hostEmail: B.email, hostName: 'Sintetis B', members: [A.email, B.email] }],
    facilityPrices: [{ id: 'h1', submittedByEmail: A.email, submittedByName: 'Sintetis A', low: 1 }],
    clinical: { patients: [{ id: `self-u-${A.id}`, name: 'Sintetis A' }, { id: `self-u-${B.id}` }], vitals: { [`self-u-${A.id}`]: [{ sys: 120 }] }, supportive: {}, records: {}, education: {} },
    labShares: [], labReviews: [], labAudit: [], carePlans: [{ izinId: 'i', pasienEmail: A.email, dokterEmail: 'dr@contoh.test', rencana: {} }], careReports: [], secondOpinions: [],
    wallets: { [A.id]: 25, [B.id]: 25 }, txs: [{ id: 't1', userId: A.id }, { id: 't2', userId: B.id }], orders: [], manualTopups: [],
    audit: [{ id: 'j1', userId: A.id, userEmail: A.email }],
  }
}
const sebut = (x: unknown, p: { id: string; email: string }) => { const t = JSON.stringify(x); return t.includes(p.email) || t.includes(p.id) }

{
  const db = keadaan(), sebelumB = structuredClone(db)
  const ditahanDulu = hitungDitahan(db, A)
  assert.equal(ditahanDulu.clinical, 1); assert.equal(ditahanDulu.carePlans, 1); assert.equal(perluIdentitas(ditahanDulu), true)
  hapusDataAkun(db, A)
  for (const [k, v] of Object.entries(PETA_DATA_AKUN)) {
    if (!(k in db)) continue
    if (v.nasib === 'hapus' || v.nasib === 'anonim') assert.equal(sebut(db[k], A), false, `${k} masih menyebut akun yang dihapus`)
    if (v.nasib === 'tahan') assert.deepEqual(db[k], sebelumB[k], `${k} harus utuh`)
  }
  // Milik orang lain utuh: hanya jejak A yang boleh berbeda.
  for (const k of ['healthProfiles', 'hrSeries', 'labLogs']) assert.deepEqual(db[k], { [B.email]: sebelumB[k][B.email] })
  for (const k of ['settings', 'reminders', 'notifications']) assert.deepEqual(db[k], { [B.id]: sebelumB[k][B.id] })
  assert.deepEqual(db.posts.map((p: any) => [p.id, p.reactions]), [['p2', { '👍': [B.email] }]])
  assert.deepEqual(db.meets.map((m: any) => m.id), ['m1', 'm2'], 'pertemuan bersama tidak ikut hilang')
  assert.deepEqual(db.meets[0].participants, [B.email])
  assert.equal(db.meets[0].hostName, 'Akun dihapus')
  assert.equal(db.meets[1].hostEmail, B.email)
  assert.deepEqual(hapusDataAkun(db, A), {}, 'aman diulang')
}
{ // Surel yang sama sudah dipakai akun baru: data berkunci surel milik akun baru tidak disentuh.
  const db = keadaan()
  db.users = [{ ...A, id: 'baru', role: 'pasien' }]
  hapusDataAkun(db, A, false)
  assert.ok(db.healthProfiles[A.email] && db.hrSeries[A.email] && db.posts.some((p: any) => p.id === 'p1'))
  assert.equal(db.settings[A.id], undefined)
  assert.equal(db.users.length, 1)
}
{ // Penarikan persetujuan: hanya data kesehatan mandiri; akun, pengingat, dan rekam klinis tetap ada.
  const db = keadaan(), asli = structuredClone(db)
  const n = hapusDataKesehatan(db, A)
  assert.deepEqual(Object.keys(n).sort(), [...KOLEKSI_KESEHATAN].sort())
  for (const k of Object.keys(asli)) if (!KOLEKSI_KESEHATAN.includes(k)) assert.deepEqual(db[k], asli[k], k)
  const dibagikan = keadaan()
  dibagikan.labShares = [{ id: 's', pasienEmail: A.email, dokterEmail: 'dr@contoh.test' }]
  assert.equal(hapusDataKesehatan(dibagikan, A).labLogs, undefined, 'riwayat lab yang pernah dibagikan ke dokter ditahan')
  assert.ok(dibagikan.labLogs[A.email])
}
{ // Ekspor: milik sendiri lengkap, tanpa token, tanpa orang lain, tanpa draf AI yang belum disahkan.
  const db = keadaan()
  db.secondOpinions = [{ id: 'o', patientEmail: A.email, status: 'pending_doctor', aiDraft: 'DRAF-RAHASIA' }]
  const e = kumpulkanEkspor(db, A), t = JSON.stringify(e)
  assert.equal(sebut(e, B), false); assert.ok(!t.includes('tokA')); assert.ok(!t.includes('DRAF-RAHASIA'))
  assert.equal((e.pos as any[]).length, 1); assert.deepEqual((e.kesehatanMandiri as any).profil, { catatan: A.email })
}
{ // Masa tunggu: tepat 30 hari belum, 1 ms lewat sudah; tanggal rusak tidak pernah; akun mendahului kesehatan.
  const pada = '2026-12-01T00:00:00.000Z', batas = Date.parse(pada) + 30 * DAY_MS
  const p = (dimintaPada: string) => ({ dimintaPada, email: 'x' })
  assert.equal(jatuhTempo(p(pada)), new Date(batas).toISOString())
  assert.deepEqual(yangJatuhTempo({ a: { akun: p(pada) } }, new Date(batas)), [])
  assert.deepEqual(yangJatuhTempo({ a: { akun: p(pada) } }, new Date(batas + 1)), [{ userId: 'a', jenis: 'akun' }])
  assert.deepEqual(yangJatuhTempo({ a: { akun: p('rusak') } }, new Date(batas * 2)), [])
  assert.deepEqual(yangJatuhTempo({ a: { akun: p(pada), kesehatan: p(pada) } }, new Date(batas + 1)), [{ userId: 'a', jenis: 'akun' }])
  assert.deepEqual(yangJatuhTempo({ a: { kesehatan: { ...p(pada), dijalankanPada: pada } } }, new Date(batas + 1)), [])
}
{
  for (const [m, j] of [['PUT', '/api/health-profile'], ['put', '/x'], ['PUT', '/api/health-series/diary'], ['PUT', '/API/Lab-Log/'], ['POST', '/api/lab-log/shares'], ['PUT', '/api/ringkasan'], ['POST', '/api/health-profile/webhook-token/rotate']] as const) assert.equal(menambahDataKesehatan(m, j), j !== '/x', `${m} ${j}`)
  assert.equal(menambahDataKesehatan('GET', '/api/health-profile/webhook-token'), true)
  assert.equal(menambahDataKesehatan('GET', '/api/health-profile/webhook-token', false), false)
  for (const [m, j] of [['GET', '/api/health-profile'], ['DELETE', '/api/health-series'], ['GET', '/api/lab-log/fhir'], ['PUT', '/api/health-profilex'], ['PUT', '/api/settings']] as const) assert.equal(menambahDataKesehatan(m, j), false, `${m} ${j}`)
}

{
  for (const jenis of ['akun', 'kesehatan'] as const) assert.match(kabarDataDihapus(jenis).isi, /Rekam medis.*tetap disimpan/)
}

// ── 2. MongoDB: yang dihapus dari memori juga hilang dari koleksi ────────────
{
  const koleksi = new Map<string, Map<string, any>>()
  const ambil = (n: string) => koleksi.get(n) ?? koleksi.set(n, new Map()).get(n)!
  const mongo = { collection: (n: string) => ({
    bulkWrite: async (ops: any[]) => { for (const { updateOne: o } of ops) ambil(n).set(String(o.filter._id), { ...ambil(n).get(String(o.filter._id)), _id: o.filter._id, ...o.update.$set }) },
    deleteMany: async (f: any) => { for (const id of [...ambil(n).keys()]) if (!f._id.$nin.map(String).includes(id)) ambil(n).delete(id) },
    find: () => ({ toArray: async () => [...ambil(n).values()] }),
  }) }
  const db = keadaan()
  await simpanIrisan(mongo as never, db)
  assert.ok(sebut([...ambil('profil_kesehatan').values()], A) && sebut([...ambil('akun').values()], A))
  hapusDataAkun(db, A)
  await simpanIrisan(mongo as never, db)
  const klinisDanBukti = new Set(['rekam_pasien', 'butir_rekam', 'rekam_objek', 'care_plans', 'dompet', 'transaksi', 'jejak_audit'])
  for (const [n, isi] of koleksi) if (!klinisDanBukti.has(n)) assert.equal(sebut([...isi.values()], A), false, `koleksi ${n} masih memuat akun yang dihapus`)
  assert.ok(sebut([...ambil('rekam_pasien').values(), ...ambil('butir_rekam').values()], A), 'rekam klinis tetap tersimpan')
  assert.ok(sebut([...ambil('profil_kesehatan').values()], B))
}

// ── 3. HTTP pada server nyata ───────────────────────────────────────────────
const OWNER = 'pemilik@contoh.test'
const s = await startIsolatedServer('data-akun', OWNER, { captureLogs: true })
try {
  const masuk = async (email: string) => (await s.call('POST', '/api/auth/dev-login', undefined, { email, name: 'Akun Sintetis', role: 'pasien' })).body as { token: string; user: { id: string } }
  const a = await masuk(A.email), b = await masuk(B.email), pemilik = await masuk(OWNER)
  for (const x of [a, b]) {
    assert.equal((await s.call('PUT', '/api/health-profile', x.token, { profile: { catatan: `sintetis-${x.user.id}` } })).status, 200)
    assert.equal((await s.call('PUT', '/api/settings', x.token, { settings: { tema: x.user.id } })).status, 200)
  }
  const kirim = (await s.call('GET', '/api/health-profile/webhook-token', a.token)).body.token as string

  // Tanpa sesi ditolak; tanpa konfirmasi ditolak; pemilik tidak dapat mengunci dirinya keluar.
  for (const [m, j] of [['GET', '/api/account/data'], ['GET', '/api/account/export'], ['POST', '/api/account/deletion'], ['DELETE', '/api/account/deletion'], ['POST', '/api/account/health-consent/withdraw'], ['POST', '/api/account/health-consent/restore']] as const) assert.equal((await s.call(m, j, undefined, m === 'GET' ? undefined : {})).status, 401, j)
  assert.equal((await s.call('POST', '/api/account/deletion', a.token, {})).status, 400)
  assert.equal((await s.call('POST', '/api/account/deletion', pemilik.token, { konfirmasi: 'HAPUS' })).body.error, 'owner_account')
  assert.equal((await s.call('DELETE', '/api/account/deletion', a.token)).status, 404)

  const e = (await s.call('GET', '/api/account/export', a.token)).body
  assert.equal(e.kesehatanMandiri.profil.catatan, `sintetis-${a.user.id}`)
  assert.ok(!JSON.stringify(e).includes(B.email) && !JSON.stringify(e).includes(b.user.id) && !JSON.stringify(e).includes(kirim))

  // Penarikan persetujuan berlaku seketika dan bertahan setelah restart.
  assert.equal((await s.call('POST', '/api/account/health-consent/withdraw', a.token, {})).status, 202)
  await s.restart()
  assert.equal((await s.call('PUT', '/api/health-profile', a.token, { profile: { catatan: 'baru' } })).body.error, 'health_consent_withdrawn')
  assert.equal((await s.call('PUT', '/api/ringkasan', a.token, { ringkasan: {} })).status, 403)
  assert.equal((await s.call('GET', '/api/health-profile/webhook-token', a.token)).status, 403, 'token kiriman baru tidak boleh lahir')
  assert.equal((await s.call('POST', `/api/health-webhook/${kirim}`, undefined, { data: { metrics: [] } })).status, 404, 'kiriman perangkat berhenti')
  assert.equal((await s.call('GET', '/api/health-profile', a.token)).body.profile.catatan, `sintetis-${a.user.id}`, 'pemilik masih dapat membaca dan mengunduh')
  assert.equal((await s.call('PUT', '/api/health-profile', b.token, { profile: { catatan: 'b2' } })).status, 200, 'akun lain tidak terpengaruh')
  assert.equal((await s.call('POST', '/api/account/health-consent/restore', a.token, {})).status, 200)
  assert.equal((await s.call('PUT', '/api/health-profile', a.token, { profile: { catatan: 'lanjut' } })).status, 200)

  // Hapus akun: dapat dibatalkan, permintaan ulang tidak menggeser tenggat, dan akun tetap bekerja selama menunggu.
  const pertama = await s.call('POST', '/api/account/deletion', a.token, { konfirmasi: 'HAPUS' })
  assert.equal(pertama.status, 202)
  const kedua = await s.call('POST', '/api/account/deletion', a.token, { konfirmasi: 'HAPUS' })
  assert.equal(kedua.status, 200); assert.equal(kedua.body.hapusAkun.jatuhTempo, pertama.body.hapusAkun.jatuhTempo)
  assert.equal((await s.call('DELETE', '/api/account/deletion', a.token)).status, 200)
  assert.equal((await s.call('GET', '/api/account/data', a.token)).body.hapusAkun, null)
  await s.call('POST', '/api/account/deletion', a.token, { konfirmasi: 'HAPUS' })

  const mundurkan = (hari: number) => s.restart((db: any) => {
    db.penghapusanAkun[a.user.id].akun.dimintaPada = new Date(Date.now() - hari * DAY_MS - 60_000).toISOString()
    db.clinical.patients.push({ id: `self-u-${a.user.id}`, name: 'Pasien Sintetis' })
    db.clinical.vitals[`self-u-${a.user.id}`] = [{ sys: 120, tanda: 'KLINIS-SINTETIS' }]
  })
  await mundurkan(29)
  assert.equal((await s.call('GET', '/api/account/data', a.token)).status, 200, 'hari ke-29 akun masih ada')
  // Lewat 30 hari: server nyata menjalankannya sendiri saat menyala, tanpa campur tangan uji.
  await mundurkan(30)
  assert.equal((await s.call('GET', '/api/auth/me', a.token)).body.user ?? null, null, 'sesi lama tidak berlaku lagi')
  assert.equal((await s.call('GET', '/api/health-profile', a.token)).status, 401)
  const disk = JSON.parse(readFileSync(s.dataFile, 'utf8')) as any
  for (const k of ['users', 'healthProfiles', 'settings', 'notifications', 'penghapusanAkun']) assert.equal(sebut(disk[k], { id: a.user.id, email: A.email }), false, k)
  assert.ok(JSON.stringify(disk.clinical).includes('KLINIS-SINTETIS'), 'rekam klinis tidak ikut terhapus')
  assert.equal(disk.akunDihapus.length, 1)
  assert.equal(disk.akunDihapus[0].ditahan.clinical, 1)
  assert.equal(disk.akunDihapus[0].identitas.email, A.email, 'identitas disimpan hanya karena rekam klinis masih ditahan')
  assert.ok(disk.audit.some((x: any) => x.action === 'account.deleted' && x.userId === a.user.id))
  assert.equal((await s.call('GET', '/api/health-profile', b.token)).body.profile.catatan, 'b2')

  // Mendaftar lagi dengan surel yang sama: akun baru dan kosong, bukan akun lama yang hidup kembali.
  const lagi = await masuk(A.email)
  assert.notEqual(lagi.user.id, a.user.id)
  assert.deepEqual((await s.call('GET', '/api/health-profile', lagi.token)).body.profile, {})

  // Menarik persetujuan saja: data kesehatan hilang setelah 30 hari, akun tetap ada, dan orangnya diberi tahu.
  assert.equal((await s.call('POST', '/api/account/health-consent/withdraw', b.token, {})).status, 202)
  await s.restart((db: any) => { db.penghapusanAkun[b.user.id].kesehatan.dimintaPada = new Date(Date.now() - 31 * DAY_MS).toISOString() })
  assert.deepEqual((await s.call('GET', '/api/health-profile', b.token)).body.profile, {})
  const milikB = (await s.call('GET', '/api/account/data', b.token)).body
  assert.equal(milikB.penghapusanAktif, true)
  assert.ok(milikB.persetujuanKesehatanDitarik.dijalankanPada)
  assert.ok(JSON.stringify((await s.call('GET', '/api/notifications', b.token)).body).includes(kabarDataDihapus('kesehatan').judul), 'kabar setelah penghapusan')
  assert.ok(!s.logs().includes(A.email), 'log tidak memuat surel')
} finally { await s.stop() }
console.log('dataAkun.uji: ok')

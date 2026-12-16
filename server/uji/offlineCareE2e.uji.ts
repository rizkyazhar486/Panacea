// Project Nusantara — alur ujung ke ujung dengan KODE KLIEN ASLI (brankas, antrean, runner, transport HTTP) melawan
// SERVER HTTP ASLI yang terisolasi: offline -> simpan -> restart perangkat -> sambung lagi -> sinkron, termasuk unggahan
// terputus, kiriman ganda, konflik dengan edit daring, pemisahan akun, dan perangkat dicabut.
// Semua data sintetis. Lulus di sini = berfungsi secara teknis di Node, BUKAN tervalidasi klinis atau di peramban/HP nyata.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'
import { EncryptedVault } from '../../src/domains/offline-care/adapters/encryptedVault.ts'
import { memoryStore } from '../../src/domains/offline-care/adapters/keyValueStore.ts'
import { OfflineCareRepository } from '../../src/domains/offline-care/adapters/offlineCareRepository.ts'
import { runSync } from '../../src/domains/offline-care/adapters/syncRunner.ts'
import { createHttpTransport } from '../../src/domains/offline-care/adapters/httpTransport.ts'
import { webCryptoSha256 } from '../../src/domains/offline-care/engine/canonical.ts'
import { summarize } from '../../src/domains/offline-care/engine/outbox.ts'
import { emptySoapDraft } from '../../src/domains/offline-care/model/validation.ts'

const PIN = '482915'
const ITER = 1_000 // uji saja; produksi memakai iterasi bawaan brankas

const running = await startIsolatedServer('offline-care-e2e', 'e2e-owner@localhost.test')
try {
  const { call } = running
  const origin: string = (running as any).origin
  assert.ok(typeof origin === 'string' && origin.startsWith('http'), 'server terisolasi punya origin HTTP')
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body
  const owner = await login('e2e-owner@localhost.test', 'pasien')
  const dokterA = await login('e2e-dokter-a@localhost.test', 'dokter')
  const dokterB = await login('e2e-dokter-b@localhost.test', 'dokter')
  for (const d of [dokterA, dokterB]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // Jam klien yang bisa dimajukan, supaya jeda backoff antrean tidak membuat uji menunggu sungguhan.
  let offset = 0
  const clock = () => new Date(Date.now() + offset).toISOString()
  const maju = (ms: number) => { offset += ms }

  // Jaringan yang bisa dikendalikan di depan fetch asli.
  const net = { mode: 'online' as 'online' | 'offline' | 'drop-batch-response' }
  const fetchKendali: typeof fetch = async (input, init) => {
    if (net.mode === 'offline') throw new TypeError('fetch failed (sintetis: tanpa sinyal)')
    const res = await fetch(input, init)
    if (net.mode === 'drop-batch-response' && String(input).endsWith('/api/offline-sync/batch')) {
      await res.text() // server SUDAH menerapkan; jawabannya hilang di jalan
      throw new TypeError('connection reset (sintetis)')
    }
    return res
  }
  let tokenAktif: string | null = dokterA.token
  const transport = createHttpTransport({ apiBase: origin, fetchImpl: fetchKendali, token: () => tokenAktif, baseTimeoutMs: 15_000 })

  // Daftarkan perangkat sekali saat ada sinyal.
  const enrol = await transport.enroll('Tablet Pustu E2E (sintetis)')
  assert.ok(enrol.ok, 'perangkat terdaftar')
  const device = (enrol as any).device

  // ---------- 1. OFFLINE: buat brankas, daftar pasien, simpan kunjungan ----------
  const store = memoryStore()
  let vault = EncryptedVault.open(store)
  await vault.initialize(PIN, clock(), ITER)
  let n = 0
  let repo = new OfflineCareRepository(vault, () => `e2e${String(++n).padStart(6, '0')}`)
  await repo.bindDevice({ deviceId: device.id, label: device.label, enrolledAt: device.enrolledAt })
  net.mode = 'offline'
  const pasien = await repo.registerPatient({ name: 'Pasien Sintetis E2E', sex: 'L', birthYearEstimate: 1980, village: 'Desa Sintetis' }, clock())
  assert.ok(!('error' in pasien), 'pasien terdaftar tanpa jaringan')
  const pid = (pasien as any).id as string
  const d = emptySoapDraft()
  d.subjective = { ...d.subjective, chiefComplaint: 'Batuk 3 minggu (sintetis)', history: 'Riwayat sintetis versi lapangan' }
  d.objective.vitals = { systolicMmHg: 128, diastolicMmHg: 82, heartRateBpm: 88, temperatureC: 37.9 }
  const simpan = await repo.saveEncounter({ patientId: pid, draft: d }, clock())
  assert.equal(simpan.ok, true, 'kunjungan tersimpan tanpa jaringan')
  const eid = (simpan as any).encounter.id as string
  assert.equal((await runSync(repo, transport, clock, webCryptoSha256)).outcome, 'offline', 'tanpa sinyal: tertunda, bukan gagal')
  assert.ok(![...store.raw.values()].some((v) => JSON.stringify(v).includes('Batuk 3 minggu')), 'isi klinis tidak tersimpan sebagai teks biasa')

  // ---------- 2. RESTART PERANGKAT: buka ulang brankas dari penyimpanan yang sama ----------
  vault.lock()
  vault = EncryptedVault.open(store)
  await vault.unlock(PIN)
  repo = new OfflineCareRepository(vault, () => `e2e${String(++n).padStart(6, '0')}`)
  let ws = await repo.load()
  assert.equal(ws.patients.length, 1, 'pasien bertahan setelah restart')
  assert.equal(ws.encounters.length, 1, 'kunjungan bertahan setelah restart')
  assert.equal(summarize(ws.queue).pending, 2, 'antrean bertahan setelah restart')

  // ---------- 3. SAMBUNG LAGI dengan unggahan terputus: server menerapkan, jawaban hilang ----------
  maju(60 * 60_000)
  net.mode = 'drop-batch-response'
  assert.equal((await runSync(repo, transport, clock, webCryptoSha256)).outcome, 'offline')
  net.mode = 'online'
  maju(60 * 60_000)
  const lengkap = await runSync(repo, transport, clock, webCryptoSha256)
  assert.equal(lengkap.outcome, 'complete', JSON.stringify(lengkap))
  ws = await repo.load()
  assert.equal(ws.encounters.find((e) => e.id === eid)?.status, 'synced')
  let rekamServer = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records as any[]
  assert.equal(rekamServer.filter((r) => r.id === eid).length, 1, 'tidak ada duplikat setelah unggahan terputus')
  assert.equal(rekamServer.find((r) => r.id === eid).signedAt, undefined, 'tidak ada tanda tangan dari lapangan')
  assert.equal(rekamServer.find((r) => r.id === eid).physicalExam.doctorVerified, false)

  // ---------- 4. KIRIMAN GANDA: operasi yang sama dikirim ulang ----------
  const ulang = await runSync(repo, transport, clock, webCryptoSha256)
  assert.equal(ulang.sent, 0, 'tidak ada yang dikirim ulang setelah selesai')
  rekamServer = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records
  assert.equal(rekamServer.filter((r) => r.id === eid).length, 1)

  // ---------- 5. KONFLIK: dokter mengubah rekam daring, lapangan mengubah bidang yang sama ----------
  const daring = structuredClone(rekamServer.find((r) => r.id === eid))
  daring.anamnesis.rps = 'Riwayat diubah daring (sintetis)'
  assert.equal((await call('POST', '/api/clinical/record', dokterA.token, { patientId: pid, record: daring })).status, 200)
  const d2 = structuredClone(ws.encounters.find((e) => e.id === eid)!.draft)
  d2.subjective.history = 'Riwayat diubah di lapangan (sintetis)'
  assert.equal((await repo.saveEncounter({ id: eid, patientId: pid, draft: d2 }, clock())).ok, true)
  maju(60_000)
  const konflik = await runSync(repo, transport, clock, webCryptoSha256)
  assert.equal(konflik.conflicts, 1, JSON.stringify(konflik))
  ws = await repo.load()
  assert.equal(ws.encounters.find((e) => e.id === eid)?.status, 'conflict')
  rekamServer = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records
  assert.equal(rekamServer.find((r) => r.id === eid).anamnesis.rps, 'Riwayat diubah daring (sintetis)', 'konflik tidak menimpa versi daring')
  // Manusia memilih: simpan versi lapangan.
  assert.equal((await repo.resolveConflict(eid, 'keep-mine', clock())).ok, true)
  maju(60_000)
  assert.equal((await runSync(repo, transport, clock, webCryptoSha256)).outcome, 'complete')
  rekamServer = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records
  assert.equal(rekamServer.find((r) => r.id === eid).anamnesis.rps, 'Riwayat diubah di lapangan (sintetis)', 'pilihan manusia diterapkan')

  // ---------- 6. PEMISAHAN AKUN: akun lain masuk di peramban yang sama ----------
  const d3 = structuredClone((await repo.load()).encounters.find((e) => e.id === eid)!.draft)
  d3.plan.items = [{ id: 'pl-e2e-1', category: 'Follow-up', text: 'Kontrol 1 minggu (sintetis)' }]
  assert.equal((await repo.saveEncounter({ id: eid, patientId: pid, draft: d3 }, clock())).ok, true)
  tokenAktif = dokterB.token
  maju(60_000)
  const akunLain = await runSync(repo, transport, clock, webCryptoSha256)
  assert.equal(akunLain.outcome, 'wrong_account', 'akun lain: sinkron berhenti')
  assert.equal(akunLain.sent, 0, 'akun lain tidak mengirim rekam milik akun pertama')
  ws = await repo.load()
  assert.equal(ws.encounters.length, 1, 'brankas TIDAK dihapus karena akun lain masuk')
  assert.equal(summarize(ws.queue).pending, 1, 'perubahan belum tersinkron tetap menunggu akun pemiliknya')
  assert.equal((await call('GET', `/api/offline-sync/snapshot/${pid}`, dokterB.token)).status, 403, 'akun lain tidak bisa mengambil rekam pasien di luar timnya')
  tokenAktif = dokterA.token
  maju(60_000)
  assert.equal((await runSync(repo, transport, clock, webCryptoSha256)).outcome, 'complete', 'akun pemilik kembali: antrean terkirim')
  rekamServer = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records
  assert.equal(rekamServer.find((r) => r.id === eid).plan.length, 1)

  // ---------- 7. PERANGKAT DICABUT: brankas dihapus saat tersambung ----------
  assert.equal((await call('POST', `/api/offline-sync/devices/${device.id}/revoke`, owner.token)).status, 200)
  const dicabut = await runSync(repo, transport, clock, webCryptoSha256)
  assert.equal(dicabut.outcome, 'device_revoked_wiped')
  assert.equal(await vault.isInitialized(), false, 'brankas kosong setelah perangkat dicabut')

  console.log('offlineCareE2e: offline, simpan, restart, sambung lagi, unggahan terputus, kiriman ganda, konflik, pemisahan akun, perangkat dicabut: lulus (kode klien asli + server HTTP asli, data sintetis)')
} finally {
  await running.stop()
}

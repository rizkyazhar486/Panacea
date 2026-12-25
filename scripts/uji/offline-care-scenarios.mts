// Project Nusantara — skenario lapangan sintetis dari directive Invictus Omega (§VII), dijalankan ujung ke ujung:
// klien offline (brankas terenkripsi + antrean + runner) melawan logika sinkron server yang ASLI
// (server/src/modules/offlineSync) dan aturan simpan rekam yang asli (rekamKlinis.ts), tanpa jaringan.
// Semua data sintetis. Lulus di sini = berfungsi secara teknis, BUKAN tervalidasi klinis atau siap pilot.
import assert from 'node:assert/strict'
import { EncryptedVault, VaultError, MAX_FAILED_UNLOCKS } from '../../src/domains/offline-care/adapters/encryptedVault.ts'
import { memoryStore } from '../../src/domains/offline-care/adapters/keyValueStore.ts'
import { OfflineCareRepository } from '../../src/domains/offline-care/adapters/offlineCareRepository.ts'
import { runSync, type SyncTransport, type TransportResponse } from '../../src/domains/offline-care/adapters/syncRunner.ts'
import { webCryptoSha256 } from '../../src/domains/offline-care/engine/canonical.ts'
import { emptySoapDraft } from '../../src/domains/offline-care/model/validation.ts'
import { summarize } from '../../src/domains/offline-care/engine/outbox.ts'
import { terapkanBatch, type Perangkat, type RepoSinkron } from '../../server/src/modules/offlineSync/service/layananSinkron.ts'
import { dasarSinkronDari, type HasilOperasi } from '../../server/src/modules/offlineSync/domain/sinkronOffline.ts'
import { pemeriksaanTetapSama, terapkanSimpanRekam } from '../../server/src/domains/clinical-records/rekamKlinis.ts'

const ITER = 1_000 // uji saja; produksi memakai DEFAULT_PBKDF2_ITERATIONS
const PIN = '482915'

// ---------- jam & id deterministik ----------
function clockFrom(startIso: string) {
  let t = Date.parse(startIso)
  return { now: () => new Date(t).toISOString(), advance: (ms: number) => { t += ms } }
}
function ids(prefix: string) { let n = 0; return () => `${prefix}${String(++n).padStart(6, '0')}` }

// ---------- server palsu yang memakai logika server asli ----------
function fakeServer(clock: { now: () => string }) {
  const rekam = new Map<string, Record<string, any>>()
  const pasien = new Set<string>()
  const hasil = new Map<string, { digest: string; hasil: HasilOperasi; at: string }>()
  const perangkat = new Map<string, Perangkat>()
  let writes = 0
  const repo: RepoSinkron = {
    ambilRekam: (pid, rid) => { const r = rekam.get(`${pid}/${rid}`); return r ? structuredClone(r) : undefined },
    simpanRekam: (pid, r) => { writes++; rekam.set(`${pid}/${r.id}`, structuredClone(r)) },
    pasienAda: (pid) => pasien.has(pid),
    tambahPasien: (p) => { pasien.add(String(p.id)) },
    ambilHasil: (k) => hasil.get(k),
    simpanHasil: (k, v) => { hasil.set(k, v) },
    ambilPerangkat: (id) => perangkat.get(id),
    simpanPerangkat: (p) => { perangkat.set(p.id, p) },
  }
  const user = { id: 'u-dokter-sintetis', nama: 'dr. Sintetis', klinisi: true }
  perangkat.set('dev-pustu-01', { id: 'dev-pustu-01', userId: user.id, label: 'Tablet Pustu Sintetis', enrolledAt: '2026-12-01T00:00:00.000Z' })
  const apply = (deviceId: string, ops: unknown[]): TransportResponse => {
    const r = terapkanBatch({ repo, aturan: { pemeriksaanTetapSama, terapkanSimpanRekam }, bolehPasien: () => true, bolehBuatPasienBaru: () => false, masukkanPembuatKeTim: () => {}, audit: () => {}, kini: new Date(clock.now()) }, user, deviceId, ops)
    if (!r.ok) return { kind: 'http', status: r.error === 'batch_too_large' ? 413 : 403, error: r.error }
    return { kind: 'ok', results: r.results as any }
  }
  return { repo, rekam, pasien, perangkat, apply, writes: () => writes, user }
}

type Net = 'online' | 'offline' | 'drop-response' | 'timeout-above-2' | 'server-500'
function transportFor(server: ReturnType<typeof fakeServer>, net: { mode: Net }): SyncTransport & { calls: number } {
  const t = {
    calls: 0,
    async deviceStatus(deviceId: string) {
      if (net.mode === 'offline') return { kind: 'network' as const }
      const p = server.perangkat.get(deviceId)
      return { kind: 'ok' as const, revoked: !p || Boolean(p.revokedAt) }
    },
    async sendBatch(deviceId: string, ops: Record<string, unknown>[]): Promise<TransportResponse> {
      t.calls++
      if (net.mode === 'offline') return { kind: 'network' }
      if (net.mode === 'server-500') return { kind: 'http', status: 500 }
      // Bandwidth sangat sempit: batch besar habis waktu sebelum sampai.
      if (net.mode === 'timeout-above-2' && ops.length > 2) return { kind: 'timeout' }
      const res = server.apply(deviceId, ops)
      // Unggahan terputus: server menerapkan, jawaban hilang di jalan.
      if (net.mode === 'drop-response') return { kind: 'network' }
      return res
    },
  }
  return t
}

async function newClinic(clock: { now: () => string }, store = memoryStore()) {
  const vault = EncryptedVault.open(store)
  await vault.initialize(PIN, clock.now(), ITER)
  const repo = new OfflineCareRepository(vault, ids('loc'))
  await repo.bindDevice({ deviceId: 'dev-pustu-01', label: 'Tablet Pustu Sintetis', enrolledAt: '2026-12-01T00:00:00.000Z' })
  return { vault, repo, store }
}
function draft(cc: string, extra: Partial<ReturnType<typeof emptySoapDraft>['subjective']> = {}) {
  const d = emptySoapDraft()
  d.subjective = { ...d.subjective, chiefComplaint: cc, ...extra }
  return d
}

const sha = webCryptoSha256

// Ciphertext is random base64; a short word can occur by chance. The storage
// invariant checks complete synthetic plaintext markers, the exact envelope
// shape, and decoded bytes. This is supplemental to the actual vault roundtrip
// and locked-device tests, not proof of cryptography by string matching alone.
function assertEncryptedStorage(raw: ReadonlyMap<string, unknown>, markers: readonly string[]) {
  assert.ok(raw.size > 1 && raw.has('vault:meta'), 'brankas dan rekam sintetis benar-benar tersimpan')
  for (const [key, value] of raw) {
    assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'bentuk amplop penyimpanan')
    const serialized = JSON.stringify(value)
    for (const marker of markers) assert.equal(key.includes(marker) || serialized.includes(marker), false, 'penanda klinis lengkap tidak boleh polos')
    const record = value as Record<string, unknown>
    if (key === 'vault:meta') {
      assert.deepEqual(Object.keys(record).sort(), ['createdAt', 'failedUnlocks', 'iterations', 'saltB64', 'version', 'wrapIvB64', 'wrappedKeyB64'], 'metadata hanya berisi medan brankas')
      continue
    }
    assert.ok(key.startsWith('data:'), 'rekam hanya dalam ruang brankas')
    assert.deepEqual(Object.keys(record).sort(), ['ctB64', 'ivB64'], 'rekam hanya berisi amplop ciphertext')
    assert.ok(typeof record.ivB64 === 'string' && typeof record.ctB64 === 'string')
    const iv = Buffer.from(record.ivB64, 'base64')
    const ct = Buffer.from(record.ctB64, 'base64')
    assert.equal(iv.length, 12, 'nonce AES-GCM')
    assert.ok(ct.length > 16, 'ciphertext dan tag autentikasi')
    assert.equal(iv.toString('base64'), record.ivB64, 'nonce base64 kanonis')
    assert.equal(ct.toString('base64'), record.ctB64, 'ciphertext base64 kanonis')
    for (const marker of markers) assert.equal(ct.includes(Buffer.from(marker)), false, 'penanda klinis lengkap tidak boleh hanya dikodekan')
  }
}

// ===== Skenario 1: Puskesmas tanpa internet sama sekali — alur klinis minimal tetap jalan =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const net = { mode: 'offline' as Net }
  const { repo } = await newClinic(clock)
  const p = await repo.registerPatient({ name: 'Ibu Sintetis A', sex: 'P', birthYearEstimate: 1995, village: 'Desa Sintetis' }, clock.now())
  assert.ok(!('error' in p))
  const d = draft('Hamil 34 minggu, sakit kepala (sintetis)')
  d.objective.vitals = { systolicMmHg: 150, diastolicMmHg: 100, heartRateBpm: 96 }
  d.plan.items = [{ id: 'pl-1', category: 'Follow-up', text: 'Rujuk ke RS kabupaten; dokumentasi rujukan terlampir (sintetis)' }]
  const saved = await repo.saveEncounter({ patientId: (p as any).id, draft: d }, clock.now())
  assert.equal(saved.ok, true, 'kunjungan tersimpan tanpa jaringan')
  const r = await runSync(repo, transportFor(server, net), clock.now, sha)
  assert.equal(r.outcome, 'offline', 'tanpa internet: sinkron tertunda, bukan gagal')
  const ws = await repo.load()
  assert.equal(ws.encounters.length, 1)
  assert.equal(summarize(ws.queue).pending, 2, 'registrasi + kunjungan menunggu di antrean')
  assert.equal(server.writes(), 0)
  // Sinyal kembali: semuanya terkirim berurutan (pasien dulu, lalu kunjungan).
  net.mode = 'online'
  const r2 = await runSync(repo, transportFor(server, net), clock.now, sha)
  assert.deepEqual([r2.outcome, r2.applied, r2.conflicts, r2.rejected], ['complete', 2, 0, 0])
  assert.equal(server.pasien.has((p as any).id), true)
  const tersimpan = server.repo.ambilRekam((p as any).id, saved.ok ? saved.encounter.id : '')!
  assert.equal(tersimpan.physicalExam.vitalsNote, 'BP 150/100 mmHg, HR 96 /min', 'vital terstruktur ditulis apa adanya')
  assert.equal(tersimpan.signedAt, undefined, 'tidak ada tanda tangan dari lapangan')
  assert.equal(tersimpan.plan[0].status, 'usulan', 'rencana tetap usulan sampai klinisi memverifikasi daring')
  const after = await repo.load()
  assert.equal(after.encounters[0]!.status, 'synced')
}

// ===== Skenario 2: unggahan terputus + transaksi duplikat =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const net = { mode: 'drop-response' as Net }
  const { repo } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Anak Sintetis B', sex: 'L', dob: '2023-05-01' }, clock.now())) as any
  await repo.saveEncounter({ patientId: p.id, draft: draft('Kontrol gizi, BB tidak naik 2 bulan (sintetis)') }, clock.now())
  const r1 = await runSync(repo, transportFor(server, net), clock.now, sha)
  assert.equal(r1.outcome, 'offline')
  assert.equal(server.writes(), 1, 'server sudah menulis kunjungan walau jawaban hilang')
  net.mode = 'online'
  clock.advance(60 * 60_000)
  const r2 = await runSync(repo, transportFor(server, net), clock.now, sha)
  assert.equal(r2.outcome, 'complete')
  assert.equal(server.writes(), 1, 'kiriman ulang diputar ulang server, tidak ditulis dua kali')
  assert.equal([...server.rekam.keys()].length, 1, 'tidak ada rekam ganda')
}

// ===== Skenario 3: perangkat restart di tengah unggahan (entri inflight) =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const store = memoryStore()
  const { repo } = await newClinic(clock, store)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis C', sex: 'L' }, clock.now())) as any
  await repo.saveEncounter({ patientId: p.id, draft: draft('Batuk >2 minggu (sintetis)') }, clock.now())
  // Transport yang "mati" di tengah: menerapkan di server lalu proses aplikasi berhenti (tidak ada jawaban, tidak ada penyimpanan sesudahnya).
  const crashing: SyncTransport = {
    deviceStatus: async () => ({ kind: 'ok', revoked: false }),
    sendBatch: async (d, ops) => { server.apply(d, ops); throw new Error('device powered off') },
  }
  await assert.rejects(runSync(repo, crashing, clock.now, sha))
  // Hidupkan ulang: buka brankas dari penyimpanan yang sama dengan PIN.
  const vault2 = EncryptedVault.open(store)
  await vault2.unlock(PIN)
  const repo2 = new OfflineCareRepository(vault2, ids('loc2'))
  const ws = await repo2.load()
  assert.equal(summarize(ws.queue).inflight >= 1, true, 'entri yang sedang dikirim tetap tercatat setelah restart')
  clock.advance(3 * 60_000) // lease habis
  const r = await runSync(repo2, transportFor(server, { mode: 'online' }), clock.now, sha)
  assert.equal(r.outcome, 'complete')
  assert.equal(server.writes(), 1, 'isi beku dikirim ulang dengan opId sama: tidak ada tulisan ganda')
  assert.equal(summarize((await repo2.load()).queue).inflight, 0)
}

// ===== Skenario 4: bandwidth sangat sempit — batch mengecil sampai muat =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const { repo } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis D', sex: 'P' }, clock.now())) as any
  for (let i = 0; i < 9; i++) await repo.saveEncounter({ patientId: p.id, draft: draft(`Kunjungan ${i + 1} (sintetis)`) }, clock.now())
  const net = { mode: 'timeout-above-2' as Net }
  const ukuranTerkirim: number[] = []
  let timeouts = 0
  const dasar = transportFor(server, net)
  const terukur: SyncTransport = {
    deviceStatus: (d) => dasar.deviceStatus(d),
    sendBatch: async (d, ops) => { const r = await dasar.sendBatch(d, ops); if (r.kind === 'timeout') timeouts++; else ukuranTerkirim.push(ops.length); return r },
  }
  let rounds = 0
  while (rounds < 30) {
    rounds++
    const r = await runSync(repo, terukur, clock.now, sha)
    if (r.outcome === 'complete' && summarize((await repo.load()).queue).pending === 0) break
    clock.advance(60 * 60_000)
  }
  const ws = await repo.load()
  assert.equal(summarize(ws.queue).pending, 0, 'semua terkirim walau hanya ≤2 operasi per batch yang muat')
  assert.ok(timeouts >= 1 && Math.max(...ukuranTerkirim) <= 2, 'batch mengecil setelah timeout sampai muat di bandwidth sempit')
  assert.equal(ws.encounters.filter((e) => e.status === 'synced').length, 9)
}

// ===== Skenario 5: rekam lokal rusak — dikarantina, yang lain tetap terbaca =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const { repo, store } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis E' }, clock.now())) as any
  const a = await repo.saveEncounter({ patientId: p.id, draft: draft('Demam (sintetis)') }, clock.now())
  const b = await repo.saveEncounter({ patientId: p.id, draft: draft('Diare (sintetis)') }, clock.now())
  assert.ok(a.ok && b.ok)
  const key = `data:encounters/${a.ok ? a.encounter.id : ''}`
  const rec = store.raw.get(key) as { ivB64: string; ctB64: string }
  const bytes = Buffer.from(rec.ctB64, 'base64'); bytes[0] = bytes[0]! ^ 0xff
  store.raw.set(key, { ...rec, ctB64: bytes.toString('base64') })
  const ws = await repo.load()
  assert.deepEqual(ws.corrupt, [`encounters/${a.ok ? a.encounter.id : ''}`], 'rekam rusak terdeteksi oleh autentikasi AES-GCM')
  assert.equal(ws.encounters.length, 1, 'rekam lain tetap terbaca')
  assert.deepEqual(await repo.vault.quarantined(), [`encounters/${a.ok ? a.encounter.id : ''}`], 'disimpan di karantina, tidak dihapus diam-diam')
  // Ciphertext yang ditukar ke id lain juga ditolak (AAD mengikat ke koleksi/id).
  const kb = `data:encounters/${b.ok ? b.encounter.id : ''}`
  store.raw.set('data:encounters/emr-off-swapped', store.raw.get(kb))
  const ws2 = await repo.load()
  assert.ok(ws2.corrupt.includes('encounters/emr-off-swapped'))
}

// ===== Skenario 6: pembaruan bersamaan (dua tablet, satu rekam) =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  server.perangkat.set('dev-pustu-02', { id: 'dev-pustu-02', userId: server.user.id, label: 'Tablet 2', enrolledAt: '2026-12-01T00:00:00.000Z' })
  const net = { mode: 'online' as Net }
  const A = await newClinic(clock)
  const p = (await A.repo.registerPatient({ name: 'Pasien Sintetis F' }, clock.now())) as any
  const e = await A.repo.saveEncounter({ patientId: p.id, draft: draft('TB paru dalam pengobatan bulan ke-2 (sintetis)') }, clock.now())
  assert.ok(e.ok)
  await runSync(A.repo, transportFor(server, net), clock.now, sha)
  const serverRec = server.repo.ambilRekam(p.id, e.ok ? e.encounter.id : '')!
  // Tablet B mengunduh snapshot yang sama.
  const B = await newClinic(clock)
  await B.repo.bindDevice({ deviceId: 'dev-pustu-02', label: 'Tablet 2', enrolledAt: '2026-12-01T00:00:00.000Z' })
  await B.repo.importSnapshot({ id: p.id, name: p.name, registeredOffline: false, createdAt: clock.now() }, [{ record: serverRec, syncBase: dasarSinkronDari(serverRec) as any }], clock.now())
  // A menyunting riwayat; B menyunting alergi -> keduanya masuk.
  const encA = (await A.repo.getEncounter(serverRec.id))!
  await A.repo.saveEncounter({ id: encA.id, patientId: p.id, draft: { ...encA.draft, subjective: { ...encA.draft.subjective, history: 'Minum OAT teratur (sintetis)' } } }, clock.now())
  const encB = (await B.repo.getEncounter(serverRec.id))!
  await B.repo.saveEncounter({ id: encB.id, patientId: p.id, draft: { ...encB.draft, subjective: { ...encB.draft.subjective, allergies: 'Tidak ada (sintetis)' } } }, clock.now())
  assert.equal((await runSync(A.repo, transportFor(server, net), clock.now, sha)).applied, 1)
  assert.equal((await runSync(B.repo, transportFor(server, net), clock.now, sha)).applied, 1)
  const merged = server.repo.ambilRekam(p.id, serverRec.id)!
  assert.deepEqual([merged.anamnesis.rps, merged.anamnesis.riwayatAlergi], ['Minum OAT teratur (sintetis)', 'Tidak ada (sintetis)'], 'suntingan kolom berbeda digabung')
  // Kini keduanya menyunting kolom yang sama: B mendapat konflik eksplisit, server tidak tertimpa.
  const encA2 = (await A.repo.getEncounter(serverRec.id))!
  await A.repo.saveEncounter({ id: encA2.id, patientId: p.id, draft: { ...encA2.draft, subjective: { ...encA2.draft.subjective, history: 'Versi A (sintetis)' } } }, clock.now())
  await runSync(A.repo, transportFor(server, net), clock.now, sha)
  const encB2 = (await B.repo.getEncounter(serverRec.id))!
  await B.repo.saveEncounter({ id: encB2.id, patientId: p.id, draft: { ...encB2.draft, subjective: { ...encB2.draft.subjective, history: 'Versi B (sintetis)' } } }, clock.now())
  const rB = await runSync(B.repo, transportFor(server, net), clock.now, sha)
  assert.equal(rB.conflicts, 1)
  assert.equal(server.repo.ambilRekam(p.id, serverRec.id)!.anamnesis.rps, 'Versi A (sintetis)', 'konflik tidak menimpa')
  const konflik = (await B.repo.getEncounter(serverRec.id))!
  assert.equal(konflik.status, 'conflict')
  assert.deepEqual(konflik.conflict!.fields, ['anamnesis.rps'])
  // Manusia memilih: pertahankan versi B di atas versi server terbaru.
  const pilih = await B.repo.resolveConflict(serverRec.id, 'keep-mine', clock.now())
  assert.equal(pilih.ok, true)
  assert.equal((await runSync(B.repo, transportFor(server, net), clock.now, sha)).applied, 1)
  assert.equal(server.repo.ambilRekam(p.id, serverRec.id)!.anamnesis.rps, 'Versi B (sintetis)', 'pilihan manusia diterapkan setelah melihat kedua versi')
  assert.equal(server.repo.ambilRekam(p.id, serverRec.id)!.anamnesis.riwayatAlergi, 'Tidak ada (sintetis)', 'kolom lain tidak ikut tertimpa')
}

// ===== Skenario 7: perangkat hilang/dicuri =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const { repo, store } = await newClinic(clock)
  const nama = 'Pasien Sintetis G'
  const keluhan = 'Rahasia klinis sintetis: HIV reaktif'
  const p = await repo.registerPatient({ name: nama }, clock.now())
  assert.ok(!('error' in p))
  const saved = await repo.saveEncounter({ patientId: p.id, draft: draft(keluhan) }, clock.now())
  assert.ok(saved.ok, 'rekam sintetis tersimpan')
  assert.equal((await repo.getPatient(p.id))?.name, nama, 'nama terbaca kembali melalui brankas')
  assert.equal((await repo.getEncounter(saved.encounter.id))?.draft.subjective.chiefComplaint, keluhan, 'keluhan terbaca kembali melalui brankas')
  // (a) Penyimpanan mentah tidak berisi penanda klinis lengkap, baik polos
  // maupun sekadar base64. Tiga huruf 'HIV' saja bukan bukti kebocoran:
  // ciphertext acak dapat mengandung rangkaian tersebut secara kebetulan.
  const markers = [nama, keluhan, 'HIV reaktif']
  assertEncryptedStorage(store.raw, markers)
  // Kontrol negatif untuk pemeriksa (salinan sintetis, bukan brankas aktif).
  const [recordKey, record] = [...store.raw.entries()].find(([k]) => k.startsWith('data:'))!
  const plaintext = new Map(store.raw)
  plaintext.set(recordKey, { ...(record as object), plaintext: keluhan })
  assert.throws(() => assertEncryptedStorage(plaintext, markers), /penanda klinis lengkap tidak boleh polos/)
  const plaintextKey = new Map(store.raw)
  plaintextKey.set(`data:${nama}`, record)
  assert.throws(() => assertEncryptedStorage(plaintextKey, markers), /penanda klinis lengkap tidak boleh polos/)
  const encoded = new Map(store.raw)
  encoded.set(recordKey, { ...(record as object), ctB64: Buffer.from(keluhan).toString('base64') })
  assert.throws(() => assertEncryptedStorage(encoded, markers), /penanda klinis lengkap tidak boleh hanya dikodekan/)
  // (b) Pencuri menebak PIN: setelah batas, brankas dihapus.
  const thief = EncryptedVault.open(store)
  for (let i = 1; i < MAX_FAILED_UNLOCKS; i++) await assert.rejects(thief.unlock('111222'), (e: any) => e instanceof VaultError && e.code === 'wrong_pin')
  await assert.rejects(thief.unlock('111222'), (e: any) => e instanceof VaultError && e.code === 'wiped_after_failed_unlocks')
  assert.equal(store.raw.size, 0, 'brankas dihapus setelah tebakan PIN berulang')
  // (c) Perangkat dicabut dari jarak jauh: data dihapus saat tersambung lagi.
  const C = await newClinic(clock)
  await C.repo.saveEncounter({ patientId: ((await C.repo.registerPatient({ name: 'Pasien Sintetis H' }, clock.now())) as any).id, draft: draft('Keluhan (sintetis)') }, clock.now())
  server.perangkat.set('dev-pustu-01', { ...server.perangkat.get('dev-pustu-01')!, revokedAt: clock.now(), revokedById: 'u-owner' })
  const r = await runSync(C.repo, transportFor(server, { mode: 'online' }), clock.now, sha)
  assert.equal(r.outcome, 'device_revoked_wiped')
  assert.equal(C.store.raw.size, 0, 'perangkat yang dicabut menghapus seluruh data lokal')
  assert.equal(server.writes(), 0, 'perangkat yang dicabut tidak menulis ke server')
}

// ===== Skenario 8: operasi terputus lama (30 hari, 120 kunjungan) lalu sekali sinkron =====
{
  const clock = clockFrom('2026-11-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const { repo } = await newClinic(clock)
  const pasien: string[] = []
  for (let i = 0; i < 12; i++) pasien.push(((await repo.registerPatient({ name: `Warga Sintetis ${i + 1}` }, clock.now())) as any).id)
  for (let hari = 0; hari < 30; hari++) {
    for (let k = 0; k < 4; k++) await repo.saveEncounter({ patientId: pasien[(hari + k) % pasien.length]!, draft: draft(`Kunjungan hari ${hari + 1} #${k + 1} (sintetis)`) }, clock.now())
    clock.advance(24 * 3600_000)
    assert.equal((await runSync(repo, transportFor(server, { mode: 'offline' }), clock.now, sha)).outcome, 'offline')
  }
  const sebelum = await repo.load()
  assert.equal(sebelum.encounters.length, 120)
  const r = await runSync(repo, transportFor(server, { mode: 'online' }), clock.now, sha)
  assert.equal(r.outcome, 'complete')
  assert.equal(r.applied, 132, '12 pasien + 120 kunjungan diterapkan')
  assert.equal(server.rekam.size, 120)
}

// ===== Skenario 9: pemulihan sinkron yang gagal (server 500, lalu pulih) =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const { repo } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis I' }, clock.now())) as any
  await repo.saveEncounter({ patientId: p.id, draft: draft('Stroke onset 2 jam, perlu rujukan cepat (sintetis)') }, clock.now())
  const net = { mode: 'server-500' as Net }
  const t = transportFor(server, net)
  assert.equal((await runSync(repo, t, clock.now, sha)).outcome, 'server_error')
  const q1 = (await repo.load()).queue
  const tunda = summarize(q1).nextAttemptAt!
  assert.ok(Date.parse(tunda) > Date.parse(clock.now()), 'mundur bertahap: tidak langsung membanjiri server')
  const panggilan = t.calls
  assert.equal((await runSync(repo, t, clock.now, sha)).sent, 0, 'sebelum jeda habis tidak ada pengiriman ulang')
  assert.equal(t.calls, panggilan)
  net.mode = 'online'
  clock.advance(60 * 60_000)
  assert.equal((await runSync(repo, t, clock.now, sha)).outcome, 'complete')
  assert.equal(summarize((await repo.load()).queue).pending, 0)
}

// ===== Skenario 11: petugas menyimpan lagi selagi unggahan berjalan (sinyal lambat) =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const { repo } = await newClinic(clock)
  const p = await repo.registerPatient({ name: 'Pasien Sintetis K' }, clock.now())
  const s = await repo.saveEncounter({ patientId: (p as any).id, draft: draft('Demam (sintetis)') }, clock.now())
  const eid = (s as any).encounter.id as string
  const dasar = transportFor(server, { mode: 'online' })
  let pasienBaru = ''
  let sekali = true
  const lambat: SyncTransport = {
    deviceStatus: dasar.deviceStatus,
    sendBatch: async (d, ops) => {
      const res = await dasar.sendBatch(d, ops)
      if (sekali) {
        sekali = false
        // Jawaban server belum tiba; petugas mengoreksi kunjungan yang sama dan mendaftarkan pasien lain.
        assert.equal((await repo.saveEncounter({ id: eid, patientId: (p as any).id, draft: draft('Demam 5 hari, ruam (sintetis)') }, clock.now())).ok, true)
        pasienBaru = ((await repo.registerPatient({ name: 'Pasien Sintetis L' }, clock.now())) as any).id
      }
      return res
    },
  }
  const r = await runSync(repo, lambat, clock.now, sha)
  assert.equal(r.outcome, 'complete')
  const ws = await repo.load()
  assert.equal(server.rekam.get(`${(p as any).id}/${eid}`)?.anamnesis.keluhanUtama, 'Demam 5 hari, ruam (sintetis)', 'koreksi selama unggahan sampai ke server')
  assert.equal(server.pasien.has(pasienBaru), true, 'pasien yang didaftarkan selama unggahan sampai ke server')
  assert.equal(ws.encounters.find((e) => e.id === eid)?.status, 'synced')
  assert.equal(summarize(ws.queue).pending + summarize(ws.queue).inflight, 0)
}

// ===== Skenario 12: unggahan gagal, sinyal kembali, petugas menekan Sinkronkan =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const server = fakeServer(clock)
  const net = { mode: 'drop-response' as Net }
  const { repo } = await newClinic(clock)
  const p = await repo.registerPatient({ name: 'Pasien Sintetis M' }, clock.now())
  await repo.saveEncounter({ patientId: (p as any).id, draft: draft('Batuk (sintetis)') }, clock.now())
  const t = transportFor(server, net)
  assert.equal((await runSync(repo, t, clock.now, sha)).outcome, 'offline')
  net.mode = 'online'
  clock.advance(1_000) // jauh di bawah jeda mundur 5 detik
  assert.equal((await runSync(repo, t, clock.now, sha)).sent, 0, 'percobaan otomatis tetap menghormati jeda mundur')
  const r = await runSync(repo, t, clock.now, sha, { ignoreBackoff: true })
  assert.equal(r.outcome, 'complete')
  assert.ok(r.sent > 0, 'permintaan petugas atau sinyal kembali tidak menunggu jeda mundur')
  assert.equal(summarize((await repo.load()).queue).pending, 0)
  assert.equal(server.rekam.size, 1, 'kiriman ulang tidak menggandakan rekam')
}

// ===== Skenario 13: layar terkunci saat catatan belum disimpan =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const { repo, vault, store } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis N' }, clock.now())) as any
  assert.equal(await repo.getWorkingDraft(), undefined, 'tanpa isian tertunda tidak ada yang dipulihkan')
  const isian = { patientId: p.id, draft: draft('Belum disimpan (sintetis)'), vitalText: { heartRateBpm: '9' }, updatedAt: clock.now() }
  const antreanSebelum = (await repo.load()).queue
  await repo.setWorkingDraft(isian)
  assert.ok(![...store.raw.values()].some((v) => JSON.stringify(v).includes('Belum disimpan')), 'isian tertunda terenkripsi')
  vault.lock()
  assert.equal(await repo.getWorkingDraft(), undefined, 'terkunci: isian tertunda tidak terbaca')
  await assert.rejects(repo.setWorkingDraft(isian), (e: any) => e instanceof VaultError && e.code === 'locked')
  await vault.unlock(PIN)
  assert.deepEqual(await repo.getWorkingDraft(), isian, 'isian tertunda pulih utuh, termasuk angka yang belum lengkap')
  const ws = await repo.load()
  assert.equal(ws.encounters.length, 0, 'isian tertunda belum menjadi kunjungan')
  assert.deepEqual(ws.queue, antreanSebelum, 'isian tertunda tidak masuk antrean sinkron')
  await repo.setWorkingDraft(null)
  assert.equal(await repo.getWorkingDraft(), undefined)
}

// ===== Skenario 10: validasi entri & kunci =====
{
  const clock = clockFrom('2026-12-14T00:00:00.000Z')
  const { repo, vault } = await newClinic(clock)
  const p = (await repo.registerPatient({ name: 'Pasien Sintetis J' }, clock.now())) as any
  const salah = draft('Demam (sintetis)'); salah.objective.vitals = { temperatureC: 370 }
  const r = await repo.saveEncounter({ patientId: p.id, draft: salah }, clock.now())
  assert.equal(r.ok, false, 'salah ketik suhu 370 ditolak')
  assert.equal((await repo.load()).encounters.length, 0, 'penolakan tidak menulis apa pun')
  assert.equal((await repo.saveEncounter({ patientId: p.id, draft: draft('   ') }, clock.now())).ok, false, 'keluhan utama wajib')
  assert.equal((await repo.saveEncounter({ patientId: 'pt-tidak-ada', draft: draft('Demam (sintetis)') }, clock.now())).ok, false, 'pasien harus ada di perangkat')
  vault.lock()
  await assert.rejects(repo.load(), (e: any) => e instanceof VaultError && e.code === 'locked', 'brankas terkunci tidak bisa dibaca')
  assert.equal((await runSync(repo, transportFor(fakeServer(clock), { mode: 'online' }), clock.now, sha)).outcome, 'locked')
  await assert.rejects(EncryptedVault.open(memoryStore()).initialize('123456', clock.now(), ITER), (e: any) => e.code === 'weak_pin')
  await assert.rejects(EncryptedVault.open(memoryStore()).initialize('111111', clock.now(), ITER), (e: any) => e.code === 'weak_pin')
}

console.log('offline-care-scenarios: tanpa internet, unggahan terputus, duplikat, restart, bandwidth sempit, rekam rusak, pembaruan bersamaan, perangkat hilang/dicabut, 30 hari offline, pemulihan gagal sinkron, simpan selama unggahan, kirim ulang atas permintaan, isian tertunda: lulus (sintetis, bukan validasi klinis)')

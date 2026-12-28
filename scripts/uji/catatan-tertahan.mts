// Tulisan klinis yang tertahan berangkat HANYA bila penulisnya sendiri mengirimnya: satu per satu, setelah dibaca ulang.
// Dokter lain di perangkat yang sama dan tulisan tanpa penulis terverifikasi tidak pernah mendapat jalan kirim.
import assert from 'node:assert/strict'
import { antrekan, bacaAntrean, bacaGalat, daftarTertahan, kirimTertahan, kurasAntrean, ringkasAntrean, type JenisOperasi, type OperasiKlinis } from '../../src/lib/antreanKlinis.ts'
import { isiTerbaca, peringatanKirim } from '../../src/domains/offline-care/model/heldClinicalNote.ts'
import { GalatApi, SesiBerubah } from '../../src/lib/galatApi.ts'

const toko = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
const op = (opId: string, jenis: JenisOperasi = 'record', akun: string | undefined = 'dokter-a', patientId = 'p1'): OperasiKlinis => ({ opId, jenis, patientId, payload: { n: opId }, dibuat: '2026-12-26T01:00:00Z', akun })
/** Antrean yang ditulis sebelum aplikasi ditutup lalu dibuka lagi. */
const dariKemarin = (...a: OperasiKlinis[]) => { const s = toko(); s.setItem('pmd_antrean_klinis_v1', JSON.stringify(a.map((x) => ({ ...x, runtime: 'halaman-lama' })))); return s }
const catat = () => { const tiba: string[] = []; return { tiba, kirim: async (o: OperasiKlinis) => { tiba.push(o.opId) } } }
const tolak = (status: number) => async () => { throw new GalatApi(`HTTP ${status}`, status, null) }
const urutan = (s: ReturnType<typeof toko>, akun = 'dokter-a') => daftarTertahan(s, akun).map((x) => `${x.op.opId}:${x.bisaDikirim}`)

// Penulis mengirim catatannya sendiri; sebelum itu tidak ada yang berangkat otomatis.
{ const s = dariKemarin(op('v1', 'vital'), op('r1')); const { tiba, kirim } = catat()
  await kurasAntrean(s, kirim, undefined, 'dokter-a'); assert.deepEqual(tiba, [], 'catatan lama berangkat tanpa dibaca penulisnya')
  assert.deepEqual(urutan(s), ['v1:true', 'r1:true'])
  assert.equal(await kirimTertahan(s, 'r1', kirim, undefined, 'dokter-a'), 'terkirim')
  assert.deepEqual(tiba, ['r1'], 'mengirim satu catatan ikut mengirim yang lain'); assert.deepEqual(urutan(s), ['v1:true']) }

// Ketukan ganda hanya mengirim sekali.
{ const s = dariKemarin(op('r1')); const { tiba, kirim } = catat()
  assert.deepEqual(await Promise.all([kirimTertahan(s, 'r1', kirim, undefined, 'dokter-a'), kirimTertahan(s, 'r1', kirim, undefined, 'dokter-a')]), ['terkirim', 'tidak-ada']); assert.deepEqual(tiba, ['r1']) }

// Dokter lain, sesi tanpa akun, dan sesi lokal: tidak melihat isinya dan tidak bisa mengirimnya.
for (const lain of ['dokter-b', undefined, '', 'local:dokter-a%40example.com']) {
  const s = dariKemarin(op('r1')); const { tiba, kirim } = catat()
  assert.deepEqual(daftarTertahan(s, lain), [], `${lain} melihat tulisan dokter A`)
  assert.equal(await kirimTertahan(s, 'r1', kirim, undefined, lain), 'tidak-ada'); assert.deepEqual(tiba, []); assert.equal(bacaAntrean(s).length, 1)
}
// Tulisan tanpa penulis, atau dari sesi lokal, tetap tidak diatributkan kepada siapa pun.
for (const penulis of [undefined, '', 'local:dokter-a%40example.com']) {
  const s = dariKemarin({ ...op('x'), akun: penulis }); const { tiba, kirim } = catat()
  assert.deepEqual(daftarTertahan(s, 'dokter-a'), []); assert.equal(await kirimTertahan(s, 'x', kirim, undefined, 'dokter-a'), 'tidak-ada')
  assert.deepEqual(tiba, []); assert.equal(bacaAntrean(s)[0].akun, penulis, 'penulis diisi tanpa bukti')
}

// Urutan: pasien baru lebih dulu; versi lama catatan yang sama lebih dulu, jadi versi lama tidak pernah menimpa versi baru.
{ const s = dariKemarin(op('p', 'patient'), op('v', 'vital'), op('r1'), op('r2'), op('lain', 'vital', 'dokter-a', 'p2')); const { tiba, kirim } = catat()
  assert.deepEqual(urutan(s), ['p:true', 'v:false', 'r1:false', 'r2:false', 'lain:true'])
  assert.equal(await kirimTertahan(s, 'r2', kirim, undefined, 'dokter-a'), 'tidak-ada')
  await kirimTertahan(s, 'p', kirim, undefined, 'dokter-a'); assert.deepEqual(urutan(s), ['v:true', 'r1:true', 'r2:false', 'lain:true'])
  await kirimTertahan(s, 'r1', kirim, undefined, 'dokter-a'); await kirimTertahan(s, 'r2', kirim, undefined, 'dokter-a'); assert.deepEqual(tiba, ['p', 'r1', 'r2']) }

// Jaringan putus atau sesi berganti: catatan tetap di perangkat dan masih bisa dikirim.
for (const e of [new TypeError('Failed to fetch'), new SesiBerubah('Session changed'), new GalatApi('HTTP 503', 503, null)]) {
  const s = dariKemarin(op('r1')); assert.equal(await kirimTertahan(s, 'r1', async () => { throw e }, undefined, 'dokter-a'), 'diantre'); assert.deepEqual(urutan(s), ['r1:true'])
}

// Ditolak server: tetap ada dan terlihat. Perbaikannya boleh dikirim; setelah itu versi yang ditolak hanya bisa dibaca.
{ const s = dariKemarin(op('salah')); const { tiba, kirim } = catat()
  assert.equal(await kirimTertahan(s, 'salah', tolak(400), undefined, 'dokter-a'), 'ditolak'); assert.match(bacaGalat(s)?.pesan ?? '', /HTTP 400/)
  antrekan(s, op('benar')); assert.deepEqual(urutan(s), ['salah:true', 'benar:true'])
  assert.equal(await kirimTertahan(s, 'benar', kirim, undefined, 'dokter-a'), 'terkirim')
  assert.deepEqual(urutan(s), ['salah:false']); assert.equal(await kirimTertahan(s, 'salah', kirim, undefined, 'dokter-a'), 'tidak-ada', 'versi lama menimpa perbaikannya')
  await kurasAntrean(s, kirim, undefined, 'dokter-a'); assert.deepEqual(tiba, ['benar'])
  const r = ringkasAntrean(s, { id: 'dokter-a', email: 'a@example.com' }); assert.deepEqual(r, { milik: 0, karantina: 0, tinjau: 0, digantikan: 1, akunLain: 0 })
  assert.equal(ringkasAntrean(s, { id: 'dokter-b', email: 'b@example.com' }).akunLain, 1)
  // Tulisan baru untuk pasien itu tidak lagi tertahan.
  antrekan(s, op('v2', 'vital')); await kurasAntrean(s, kirim, undefined, 'dokter-a'); assert.deepEqual(tiba, ['benar', 'v2']) }

// Server sudah menerima tetapi antrean gagal dibersihkan: tidak dilaporkan gagal, dan tidak berangkat lagi sendiri.
{ const s = dariKemarin(op('r1')); const { tiba, kirim } = catat(); const simpan = s.setItem; let penuh = false
  s.setItem = (k, v) => { if (penuh && k === 'pmd_antrean_klinis_v1') throw new Error('QuotaExceededError'); simpan(k, v) }
  assert.equal(await kirimTertahan(s, 'r1', async (o) => { await kirim(o); penuh = true }, undefined, 'dokter-a'), 'terkirim')
  assert.equal(bacaGalat(s)?.status, 'confirmed_cleanup'); penuh = false; await kurasAntrean(s, kirim, undefined, 'dokter-a'); assert.deepEqual(tiba, ['r1']) }

// Yang dibaca penulis adalah seluruh isinya, termasuk angka nol dan jawaban "tidak".
assert.deepEqual(isiTerbaca({ id: 'x', anamnesis: { rps: 'nyeri dada' }, spo2: 0, demam: false, problems: [{ title: 'Angina' }], alergi: ['A', 'B'], kosong: '', foto: 'data:image/png;base64,AAAA' }), [
  { label: 'Anamnesis · Rps', nilai: 'nyeri dada' }, { label: 'Spo2', nilai: '0' }, { label: 'Demam', nilai: 'false' }, { label: 'Problems 1 · Title', nilai: 'Angina' }, { label: 'Alergi', nilai: 'A, B' }, { label: 'Foto', nilai: '[attached file]' }])

// Peringatan dibandingkan dengan isi server saat ini.
{ const isi = { id: 'emr-1', updatedAt: '2026-12-26T01:00:00Z', signedAt: '2026-12-26T01:00:00Z' }; const o = { ...op('r1'), payload: isi }
  const p = (server: Parameters<typeof peringatanKirim>[1]) => peringatanKirim(o, server).map((t) => t.split('.')[0])
  assert.deepEqual(p({}), ['You signed this note'])
  assert.deepEqual(p({ records: { p1: { id: 'emr-1', updatedAt: '2026-12-26T02:00:00Z' } } }), ['This record was changed on the server after you wrote this', 'You signed this note'])
  assert.deepEqual(p({ records: { p1: { id: 'emr-1', updatedAt: '2026-12-26T00:30:00Z' } } }), ['You signed this note'])
  assert.deepEqual(p({ records: { p1: { id: 'emr-2', updatedAt: '2026-12-26T02:00:00Z' } }, recordEncounters: { p1: [{ id: 'emr-1', updatedAt: '2026-12-26T03:00:00Z' }] } }),
    ['This record was changed on the server after you wrote this', 'The server shows a different visit for this patient', 'You signed this note'])
  assert.deepEqual(peringatanKirim({ ...op('e', 'education'), payload: { generatedAt: '2026-12-26T01:00:00Z' } }, { education: { p1: { generatedAt: '2026-12-26T02:00:00Z' } } }).length, 1)
  assert.deepEqual(peringatanKirim(op('v', 'vital'), { records: { p1: { id: 'z' } } }), []) }

console.log('catatan-tertahan: hanya penulisnya yang membaca dan mengirim, satu per satu, tanpa menimpa versi baru')

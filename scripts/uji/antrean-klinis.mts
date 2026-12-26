import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kirimAtauAntre, kurasAntrean, bacaAntrean, bacaGalat, antrekan, ringkasAntrean, type OperasiKlinis } from '../../src/lib/antreanKlinis.ts'
import { GalatApi, SesiBerubah } from '../../src/lib/galatApi.ts'

const toko = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
const op = (jenis: OperasiKlinis['jenis'], pid: string, n: string): OperasiKlinis => ({ opId: n, jenis, patientId: pid, payload: { n }, dibuat: 'x' })
const putus = async () => { throw new TypeError('Failed to fetch') }
const tolak = async () => { throw new Error('no access to this patient record') }

{ const s = toko(); assert.equal(await kirimAtauAntre(s, op('record', 'p1', 'a'), putus), 'diantre'); assert.equal(bacaAntrean(s).length, 1) }
{ const s = toko(); assert.equal(await kirimAtauAntre(s, op('record', 'p1', 'a'), tolak), 'ditolak'); assert.equal(bacaAntrean(s).length, 0, 'penolakan server diantre')
  assert.match(bacaGalat(s)?.pesan ?? '', /no access/, 'penolakan server tidak dicatat untuk ditampilkan') }
// Upsert rekam untuk pasien sama menggantikan versi antre lama; tambah vital tidak.
{ const s = toko(); antrekan(s, op('record', 'p1', 'r1')); antrekan(s, op('record', 'p1', 'r2')); antrekan(s, op('vital', 'p1', 'v1')); antrekan(s, op('vital', 'p1', 'v2'))
  assert.deepEqual(bacaAntrean(s).map((o) => o.opId), ['r2', 'v1', 'v2']) }
// Kuras: berhenti saat offline; online mengirim semua, penolakan dibuang & dicatat.
{ const s = toko(); antrekan(s, op('vital', 'p1', 'v1')); antrekan(s, op('record', 'p2', 'r1'))
  assert.deepEqual(await kurasAntrean(s, putus), { terkirim: 0, ditolak: 0, sisa: 2 })
  assert.deepEqual(await kurasAntrean(s, async (o) => { if (o.patientId === 'p2') throw new Error('refused') }), { terkirim: 1, ditolak: 1, sisa: 0 }) }

// Balasan canonical server harus dapat direkonsiliasi tanpa mengubah semantik transport.
{ const s = toko(); let canonical = ''; const operasi = op('record', 'p1', 'r1')
  assert.equal(await kirimAtauAntre(s, operasi, async () => ({ record: { patientId: 'p1', signedBy: 'Server Doctor' } }), (_op, hasil) => {
    canonical = String((hasil as { record?: { signedBy?: string } }).record?.signedBy ?? '')
  }), 'terkirim')
  assert.equal(canonical, 'Server Doctor', 'balasan canonical server tidak diteruskan setelah kirim langsung') }
{ const s = toko(); antrekan(s, op('record', 'p1', 'r1')); const seen: string[] = []
  assert.deepEqual(await kurasAntrean(s, async () => ({ record: { patientId: 'p1', signedBy: 'Server Doctor' } }), (_op, hasil) => {
    seen.push(String((hasil as { record?: { signedBy?: string } }).record?.signedBy ?? ''))
  }), { terkirim: 1, ditolak: 0, sisa: 0 })
  assert.deepEqual(seen, ['Server Doctor'], 'balasan canonical server hilang saat antrean offline dikuras') }

// Belum ada putusan server atas ISI tulisan (sesi habis, server sibuk/mati, portal WiFi menjawab HTML): tulisan tetap diantre.
const http = (status: number) => async () => { throw new GalatApi(`HTTP ${status}`, status, null) }
for (const status of [401, 408, 425, 429, 500, 502, 503, 504]) {
  const s = toko()
  assert.equal(await kirimAtauAntre(s, op('vital', 'p1', 'a'), http(status)), 'diantre', `HTTP ${status} membuang tulisan klinis`)
  assert.deepEqual(bacaAntrean(s).map((o) => o.opId), ['a'])
  assert.equal(bacaGalat(s), null, `HTTP ${status} dilaporkan sebagai penolakan`)
}
// Pasangan negatif: putusan atas isi tetap penolakan, dibuang dan ditampilkan.
for (const status of [400, 403, 404, 409, 413, 422]) {
  const s = toko()
  assert.equal(await kirimAtauAntre(s, op('vital', 'p1', 'a'), http(status)), 'ditolak', `HTTP ${status}`)
  assert.equal(bacaAntrean(s).length, 0)
  assert.match(bacaGalat(s)?.pesan ?? '', new RegExp(`HTTP ${status}`))
}
for (const galat of [new SesiBerubah('Session changed; reload before retrying.'), new SyntaxError('Unexpected token <')]) {
  const s = toko()
  assert.equal(await kirimAtauAntre(s, op('record', 'p1', 'a'), async () => { throw galat }), 'diantre', galat.name)
  assert.equal(bacaAntrean(s).length, 1)
}

// Server mencap tanda tangan dari sesi pengirim: tulisan dokter A tidak pernah dikirim di bawah sesi dokter B.
const milik = (o: OperasiKlinis, akun: string): OperasiKlinis => ({ ...o, akun })
const akunDari = (id: string) => ({ id, email: `${id}@example.com` })
{ const s = toko(); const terkirim: string[] = []
  const kirim = async (o: OperasiKlinis) => { terkirim.push(o.opId) }
  antrekan(s, milik(op('record', 'p1', 'catatan-a'), 'dokter-a'))
  assert.deepEqual(await kurasAntrean(s, kirim, undefined, 'dokter-b'), { terkirim: 0, ditolak: 0, sisa: 0 })
  assert.deepEqual(terkirim, [], 'tulisan dokter A dikirim sebagai dokter B')
  assert.deepEqual(ringkasAntrean(s, akunDari('dokter-b')), { milik: 0, akunLain: 1, karantina: 0 })
  assert.deepEqual(ringkasAntrean(s, null), { milik: 0, akunLain: 1, karantina: 0 })
  // Simpanan dokter B untuk pasien yang sama tidak menggantikan catatan dokter A yang tertunda.
  assert.equal(await kirimAtauAntre(s, milik(op('record', 'p1', 'catatan-b'), 'dokter-b'), kirim), 'terkirim')
  assert.deepEqual(bacaAntrean(s).map((o) => o.opId), ['catatan-a'], 'catatan dokter A hilang')
  assert.deepEqual(await kurasAntrean(s, kirim, undefined, 'dokter-a'), { terkirim: 1, ditolak: 0, sisa: 0 })
  assert.deepEqual(terkirim, ['catatan-b', 'catatan-a']) }
// Antrean lama tanpa penulis dan tulisan sesi lokal: dikarantina, tidak pernah dikirim atas nama akun yang masuk.
{ const s = toko(); const terkirim: string[] = []; const kirim = async (o: OperasiKlinis) => { terkirim.push(`${o.opId}:${o.akun}`) }
  antrekan(s, op('vital', 'p1', 'lama'))
  await kurasAntrean(s, kirim, undefined, 'dokter-a')
  assert.deepEqual(terkirim, [], 'tulisan tanpa penulis dikirim atas nama siapa pun yang masuk')
  assert.deepEqual(ringkasAntrean(s, akunDari('dokter-a')), { milik: 0, akunLain: 0, karantina: 1 })
  // Sesi lokal dengan email yang sama tidak diverifikasi server, jadi tetap dikarantina; email lain bukan urusannya.
  antrekan(s, milik(op('vital', 'p1', 'sesi-lokal'), 'local:dokter-a%40example.com'))
  antrekan(s, milik(op('vital', 'p1', 'lokal-lain'), 'local:dokter-b%40example.com'))
  antrekan(s, milik(op('vital', 'p1', 'orang-lain'), 'dokter-b'))
  await kurasAntrean(s, kirim, undefined, 'dokter-a')
  assert.deepEqual(terkirim, [], 'tulisan sesi lokal dikirim atas nama akun terverifikasi')
  assert.deepEqual(ringkasAntrean(s, akunDari('dokter-a')), { milik: 0, akunLain: 2, karantina: 2 })
  // Simpanan baru dokter A terkirim seperti biasa dan tidak membawa atau menimpa isi karantina.
  assert.equal(await kirimAtauAntre(s, milik(op('vital', 'p1', 'baru'), 'dokter-a'), kirim), 'terkirim')
  assert.deepEqual(terkirim, ['baru:dokter-a'])
  assert.deepEqual(bacaAntrean(s).map((o) => `${o.opId}:${o.akun ?? '-'}`), ['lama:-', 'sesi-lokal:local:dokter-a%40example.com', 'lokal-lain:local:dokter-b%40example.com', 'orang-lain:dokter-b'], 'isi karantina berubah atau hilang') }

// Versi lama yang tertunda tidak boleh menimpa versi baru yang sudah tersimpan.
{ const s = toko(); const server: Record<string, string> = {}
  const kirim = async (o: OperasiKlinis) => { server[o.patientId] = (o.payload as { n: string }).n }
  await kirimAtauAntre(s, op('record', 'p1', 'versi-1'), putus)
  assert.equal(await kirimAtauAntre(s, op('record', 'p1', 'versi-2'), kirim), 'terkirim')
  await kurasAntrean(s, kirim)
  assert.equal(server.p1, 'versi-2', 'versi lama menimpa versi baru') }
{ // Versi 1 masih di jalan saat versi 2 disimpan: keduanya tiba berurutan.
  const s = toko(); const tiba: string[] = []; let lepas = () => {}
  const kirim = (o: OperasiKlinis) => o.opId === 'v1' ? new Promise<void>((r) => { lepas = () => { tiba.push('v1'); r() } }) : (tiba.push(o.opId), Promise.resolve())
  const satu = kirimAtauAntre(s, op('record', 'p1', 'v1'), kirim); await new Promise((r) => setImmediate(r))
  const dua = kirimAtauAntre(s, op('record', 'p1', 'v2'), kirim); await new Promise((r) => setImmediate(r))
  assert.deepEqual(tiba, [], 'versi 2 mendahului versi 1'); lepas()
  assert.deepEqual([await satu, await dua], ['terkirim', 'terkirim']); assert.deepEqual(tiba, ['v1', 'v2']); assert.equal(bacaAntrean(s).length, 0) }
// Pasien baru yang belum sampai ke server harus dibuat dulu; tanpa itu server menolak vitalnya (403).
{ const s = toko(); const ada = new Set<string>(); const kirim = async (o: OperasiKlinis) => {
    if (o.jenis === 'patient') ada.add(o.patientId); else if (!ada.has(o.patientId)) throw new GalatApi('no access to this patient record', 403, null) }
  await kirimAtauAntre(s, op('patient', 'baru', 'buat'), putus)
  assert.equal(await kirimAtauAntre(s, op('vital', 'baru', 'tensi'), kirim), 'terkirim', 'vital dikirim sebelum pasiennya ada')
  assert.equal(bacaAntrean(s).length, 0); assert.equal(bacaGalat(s), null) }

// Satu tulisan yang selalu 500 tidak menahan pasien lain, tetapi tulisan berikutnya untuk pasien itu menunggu urutannya.
{ const s = toko(); const dicoba: string[] = []
  for (const o of [op('patient', 'p1', 'macet'), op('vital', 'p1', 'susulan'), op('vital', 'p2', 'lancar')]) antrekan(s, o)
  const kirim = async (o: OperasiKlinis) => { dicoba.push(o.opId); if (o.opId === 'macet') throw new GalatApi('HTTP 500', 500, null) }
  assert.deepEqual(await kurasAntrean(s, kirim), { terkirim: 1, ditolak: 0, sisa: 2 })
  assert.deepEqual(dicoba, ['macet', 'lancar']); assert.deepEqual(bacaAntrean(s).map((o) => o.opId), ['macet', 'susulan']) }
// Server mati: berhenti setelah dua kegagalan, bukan menembaki seluruh antrean.
{ const s = toko(); let coba = 0; for (let i = 0; i < 9; i++) antrekan(s, op('vital', `p${i}`, `v${i}`))
  await kurasAntrean(s, async () => { coba++; throw new GalatApi('HTTP 503', 503, null) })
  assert.equal(coba, 2); assert.equal(bacaAntrean(s).length, 9) }

// Penyimpanan penuh: tanpa cadangan lokal, tulisan dikirim langsung; bila gagal, kegagalannya terlihat.
{ const penuh = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > 300) throw new Error('QuotaExceededError'); m.set(k, v) } } }
  const besar = { ...op('record', 'p1', 'besar'), payload: 'x'.repeat(400) }; let terkirim = 0; const s = penuh()
  assert.equal(await kirimAtauAntre(s, besar, async () => { terkirim++ }), 'terkirim'); assert.equal(terkirim, 1)
  assert.equal(await kirimAtauAntre(s, besar, putus), 'ditolak'); assert.match(bacaGalat(s)?.pesan ?? '', /not saved on this device/)
  // Versi lama yang masih tertunda ikut gugur, supaya tidak menimpa versi yang baru saja dikirim langsung.
  antrekan(s, op('record', 'p1', 'versi-lama')); assert.equal(await kirimAtauAntre(s, besar, async () => {}), 'terkirim'); assert.equal(bacaAntrean(s).length, 0) }
// Galat menyimpan penulisnya, supaya tidak tampil pada akun lain.
{ const s = toko(); await kirimAtauAntre(s, milik(op('vital', 'p1', 'x'), 'dokter-a'), http(403)); assert.equal(bacaGalat(s)?.akun, 'dokter-a') }

// Tidak ada tulisan klinis yang ditelan diam-diam.
const store = readFileSync('src/lib/store.tsx', 'utf8')
for (const f of ['addPatientRemote', 'addVitalRemote', 'addSupportiveRemote', 'saveRecordRemote', 'saveEducationRemote']) {
  assert.doesNotMatch(store, new RegExp(`api\\.${f}\\([^)]*\\)\\.catch\\(\\(\\) => \\{\\}\\)`), `${f} kembali ditelan diam-diam`)
}
assert.match(store, /kurasSinkronKlinis\([^)]*\)\n\s*const on = \(\) => void kurasSinkronKlinis\([^)]*\)[\s\S]{0,120}window\.addEventListener\('online', on\)/, 'antrean klinis tidak dikuras saat muat/online')
for (const hal of ['src/pages/clinical/EMR.tsx', 'src/pages/dashboard/Dashboard.tsx']) assert.match(readFileSync(hal, 'utf8'), /<StatusSinkronKlinis \/>/, `${hal} tidak menampilkan status sinkron klinis`)
const api = readFileSync('src/lib/api.ts', 'utf8')
const emr = readFileSync('src/pages/clinical/EMR.tsx', 'utf8')
assert.match(api, /saveRecordRemote:[\s\S]{0,180}record:\s*EMRRecord/, 'API belum mengetik balasan record canonical server')
assert.match(store, /sinkronKlinis\('record',[\s\S]{0,180}terimaBalasanKlinis/, 'saveRecord tidak merekonsiliasi balasan canonical server')
assert.match(store, /record\.patientId !== op\.patientId/, 'balasan canonical server tidak dibatasi ke pasien operasi yang sama')
assert.match(emr, /Server-confirmed signature by \{draft\.signedBy\}/, 'UI tanda tangan masih menampilkan nama lokal, bukan signer canonical')
assert.doesNotMatch(emr, /Server-confirmed signature by \{state\.settings\.doctorName\}/, 'UI kembali percaya nama penandatangan dari setting lokal')
assert.doesNotMatch(emr, /Certified by \{draft\.signedBy\}/, 'UI kembali mengklaim sertifikasi hanya dari tanda tangan klinisi')
// Penulis berasal dari akun yang masuk, dan antrean dikuras lagi saat akun berganti.
assert.match(store, /if \(!backendEnabled \|\| !akun\) return Promise\.resolve\(\)/, 'antrean dikuras tanpa akun yang masuk')
assert.equal([...store.matchAll(/sinkronKlinis\('[a-z]+',/g)].length, [...store.matchAll(/sinkronKlinis\('[a-z]+', [^\n]*, state\.account\?\.id/g)].length, 'ada tulisan klinis tanpa penulis')
console.log('antrean-klinis: jaringan→antre, penolakan→galat tampil, upsert menggantikan, kuras online, tanpa .catch(() => {}) klinis')

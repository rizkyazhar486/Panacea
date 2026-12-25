// Project Nusantara: logika sinkron offline (murni) dengan aturan simpan rekam yang ASLI.
// Data sintetis saja. Tidak menyatakan validasi klinis apa pun.
import assert from 'node:assert/strict'
import {
  ambilBidangSoap, dasarSinkronDari, hashBidang, jsonKanonik, kunciIdempoten, putuskanUpsert, sha256Hex, validasiOperasi,
  type HasilOperasi,
} from '../src/modules/offlineSync/domain/sinkronOffline.ts'
import { terapkanBatch, type KonteksSinkron, type Perangkat, type RepoSinkron } from '../src/modules/offlineSync/service/layananSinkron.ts'
import { pemeriksaanTetapSama, terapkanSimpanRekam } from '../src/domains/clinical-records/rekamKlinis.ts'

const KINI = new Date('2026-12-14T08:00:00.000Z')
const PID = 'pasien-sintetis-001'

function rekamDasar(over: Record<string, any> = {}): Record<string, any> {
  return {
    id: 'emr-off-dev1-0001', patientId: PID, createdAt: '2026-12-10T01:00:00.000Z', updatedAt: '2026-12-10T01:00:00.000Z',
    anamnesis: { keluhanUtama: 'Demam 3 hari (sintetis)', rps: '', rpd: '', riwayatPengobatan: '', riwayatAlergi: '' },
    physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false },
    problems: [], plan: [], references: [], ...over,
  }
}
function opUpsert(record: Record<string, any>, base: ReturnType<typeof dasarSinkronDari> | null, opId = 'dev1:emr-off-dev1-0001:1') {
  return { opId, kind: 'encounter.upsert', patientId: record.patientId, record, recordDigest: sha256Hex(jsonKanonik(record)), base: base ? { hash: base.hash, fields: base.fields } : null }
}

function repoMemori() {
  const rekam = new Map<string, Record<string, any>>()
  const pasien = new Set<string>([PID])
  const hasil = new Map<string, { digest: string; hasil: HasilOperasi; at: string }>()
  const perangkat = new Map<string, Perangkat>()
  let tulisRekam = 0
  const repo: RepoSinkron = {
    ambilRekam: (pid, rid) => { const r = rekam.get(`${pid}/${rid}`); return r ? structuredClone(r) : undefined },
    simpanRekam: (pid, r) => { tulisRekam++; rekam.set(`${pid}/${r.id}`, structuredClone(r)) },
    pasienAda: (pid) => pasien.has(pid),
    tambahPasien: (p) => { pasien.add(String(p.id)) },
    ambilHasil: (k) => hasil.get(k),
    simpanHasil: (k, v) => { hasil.set(k, v) },
    ambilPerangkat: (id) => perangkat.get(id),
    simpanPerangkat: (p) => { perangkat.set(p.id, p) },
  }
  perangkat.set('dev-1', { id: 'dev-1', userId: 'u-dokter', label: 'Tablet Pustu A', enrolledAt: '2026-12-01T00:00:00.000Z' })
  return { repo, rekam, pasien, hasil, perangkat, tulis: () => tulisRekam }
}

function konteks(m: ReturnType<typeof repoMemori>, boleh = true, bolehBaru = false): KonteksSinkron & { auditLog: string[]; tim: string[] } {
  const auditLog: string[] = []
  const tim: string[] = []
  return {
    repo: m.repo, aturan: { pemeriksaanTetapSama, terapkanSimpanRekam }, bolehPasien: () => boleh,
    bolehBuatPasienBaru: (pid) => bolehBaru && !m.pasien.has(pid), masukkanPembuatKeTim: (pid) => { tim.push(pid) },
    audit: (a) => { auditLog.push(a) }, kini: KINI, auditLog, tim,
  }
}
const DOKTER = { id: 'u-dokter', nama: 'dr. Sintetis', klinisi: true }
const PERAWAT = { id: 'u-dokter', nama: 'Perawat Sintetis', klinisi: false }

// --- kanonik & integritas ---
assert.equal(jsonKanonik({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}', 'kunci diurutkan rekursif')
assert.equal(jsonKanonik({ a: undefined, b: 1 }), '{"b":1}', 'undefined dibuang seperti JSON.stringify')
assert.equal(ambilBidangSoap({})['problems'], '[]', 'kolom daftar kosong = []')
assert.equal(ambilBidangSoap({})['anamnesis.rps'], '""', 'kolom teks kosong = ""')

// --- validasi operasi: positif + negatif berpasangan ---
{
  const ok = validasiOperasi(opUpsert(rekamDasar(), null))
  assert.equal(ok.ok, true, 'operasi valid diterima')
  const rusak = { ...opUpsert(rekamDasar(), null), recordDigest: 'a'.repeat(64) }
  assert.deepEqual(validasiOperasi(rusak), { ok: false, error: 'digest_mismatch', opId: rusak.opId }, 'digest tidak cocok = rekam rusak ditolak')
  assert.deepEqual(validasiOperasi({ ...opUpsert(rekamDasar(), null), opId: 'x' }), { ok: false, error: 'invalid_op_id' }, 'opId terlalu pendek ditolak')
  const bertanda = rekamDasar({ signedAt: '2026-12-10T02:00:00.000Z' })
  assert.equal((validasiOperasi(opUpsert(bertanda, null)) as any).error, 'offline_cannot_sign', 'perangkat offline tidak bisa menandatangani')
  const verif = rekamDasar({ physicalExam: { general: 'x', vitalsNote: '', perSystem: '', doctorVerified: true } })
  assert.equal((validasiOperasi(opUpsert(verif, null)) as any).error, 'offline_cannot_sign', 'klaim verifikasi pemeriksaan ditolak')
  const planVerif = rekamDasar({ plan: [{ id: 'p1', category: 'Edukasi', text: 'x', source: 'Dokter', status: 'diverifikasi' }] })
  assert.equal((validasiOperasi(opUpsert(planVerif, null)) as any).error, 'offline_cannot_sign', 'klaim butir rencana terverifikasi ditolak')
  const planUsulan = rekamDasar({ plan: [{ id: 'p1', category: 'Edukasi', text: 'x', source: 'Dokter', status: 'usulan' }] })
  assert.equal(validasiOperasi(opUpsert(planUsulan, null)).ok, true, 'pasangan: butir usulan diterima')
  const asing = rekamDasar({ careEpisodes: [] })
  assert.equal((validasiOperasi(opUpsert(asing, null)) as any).error, 'unexpected_record_field', 'kolom di luar SOAP ditolak')
  const salahPasien = { ...opUpsert(rekamDasar(), null), patientId: 'pasien-sintetis-999' }
  assert.equal((validasiOperasi(salahPasien) as any).error, 'record_patient_mismatch')
  const besar = rekamDasar({ anamnesis: { keluhanUtama: 'x'.repeat(70_000) } })
  assert.equal((validasiOperasi(opUpsert(besar, null)) as any).error, 'record_too_large')
  const base = dasarSinkronDari(rekamDasar())
  const basePalsu = { ...opUpsert(rekamDasar(), base), base: { hash: base.hash, fields: { ...base.fields, 'anamnesis.rps': '"diubah"' } } }
  assert.equal((validasiOperasi(basePalsu) as any).error, 'base_integrity', 'dasar yang tidak cocok hash-nya ditolak')
  assert.equal((validasiOperasi({ opId: 'dev1:x:00000001', kind: 'record.delete' }) as any).error, 'invalid_kind')
  // Butir rencana terverifikasi yang tidak disentuh boleh dikirim kembali (gema); yang diubah tetapi membawa cap ditolak.
  const itemVerif = { id: 'p1', category: 'Edukasi', text: 'Minum obat teratur (sintetis)', source: 'Dokter', status: 'diverifikasi', verifiedById: 'u-dokter', verifiedAt: '2026-12-10T03:00:00.000Z' }
  const serverPlan = rekamDasar({ plan: [itemVerif] })
  const basePlan = dasarSinkronDari(serverPlan)
  const gema = rekamDasar({ plan: [itemVerif], anamnesis: { keluhanUtama: 'Demam 3 hari (sintetis)', rps: 'Tambahan (sintetis)' } })
  assert.equal(validasiOperasi(opUpsert(gema, basePlan)).ok, true, 'gema butir terverifikasi diterima')
  const ubahVerif = rekamDasar({ plan: [{ ...itemVerif, text: 'Diubah offline (sintetis)' }] })
  assert.equal((validasiOperasi(opUpsert(ubahVerif, basePlan)) as any).error, 'offline_cannot_sign', 'butir diubah dengan cap lama ditolak')
}

// --- keputusan tiga arah ---
{
  const server = rekamDasar()
  const base = dasarSinkronDari(server)
  // hanya lokal berubah -> tulis kolom itu saja
  const lokal = rekamDasar({ anamnesis: { ...server.anamnesis, rps: 'Demam naik turun (sintetis)' } })
  const k1 = putuskanUpsert(validasiOperasi(opUpsert(lokal, base)).ok ? (validasiOperasi(opUpsert(lokal, base)) as any).op : null, server)
  assert.equal(k1.aksi, 'tulis'); assert.deepEqual((k1 as any).bidangDiubah, ['anamnesis.rps'])
  // server berubah di kolom lain -> digabung, perubahan server dipertahankan
  const serverBaru = { ...server, anamnesis: { ...server.anamnesis, riwayatAlergi: 'Tidak ada (sintetis)' } }
  const k2 = putuskanUpsert((validasiOperasi(opUpsert(lokal, base)) as any).op, serverBaru)
  assert.equal(k2.aksi, 'tulis')
  assert.equal((k2 as any).rekam.anamnesis.riwayatAlergi, 'Tidak ada (sintetis)', 'perubahan server di kolom lain dipertahankan')
  assert.equal((k2 as any).rekam.anamnesis.rps, 'Demam naik turun (sintetis)', 'perubahan lokal diterapkan')
  // kedua sisi mengubah kolom sama ke nilai berbeda -> konflik, tidak ada yang ditulis
  const serverBentrok = { ...server, anamnesis: { ...server.anamnesis, rps: 'Versi server (sintetis)' } }
  const k3 = putuskanUpsert((validasiOperasi(opUpsert(lokal, base)) as any).op, serverBentrok)
  assert.deepEqual([k3.aksi, (k3 as any).alasan, (k3 as any).bidang], ['konflik', 'concurrent_edit', ['anamnesis.rps']])
  // kedua sisi mengubah ke nilai SAMA -> tanpa perubahan (bukan konflik palsu)
  const serverSama = { ...server, anamnesis: { ...server.anamnesis, rps: 'Demam naik turun (sintetis)' } }
  assert.equal(putuskanUpsert((validasiOperasi(opUpsert(lokal, base)) as any).op, serverSama).aksi, 'tanpa-perubahan')
  // rekam server bertanda tangan -> terkunci
  const serverTtd = { ...server, signedAt: '2026-12-11T00:00:00.000Z', signedById: 'u-lain', signedBy: 'dr. Lain' }
  const k4 = putuskanUpsert((validasiOperasi(opUpsert(lokal, base)) as any).op, serverTtd)
  assert.deepEqual([k4.aksi, (k4 as any).alasan], ['konflik', 'signed_record_locked'])
  // kunjungan baru offline, server belum punya -> dibuat, pemeriksaan tidak terverifikasi
  const k5 = putuskanUpsert((validasiOperasi(opUpsert(rekamDasar(), null)) as any).op, undefined)
  assert.equal(k5.aksi, 'tulis'); assert.equal((k5 as any).dibuatBaru, true); assert.equal((k5 as any).rekam.physicalExam.doctorVerified, false)
  // punya dasar tetapi server kehilangan rekam -> konflik, bukan membuat ulang diam-diam
  assert.equal((putuskanUpsert((validasiOperasi(opUpsert(lokal, base)) as any).op, undefined) as any).alasan, 'base_record_missing')
  // id baru bentrok dengan rekam server yang berbeda -> konflik
  assert.equal((putuskanUpsert((validasiOperasi(opUpsert(lokal, null)) as any).op, server) as any).alasan, 'record_already_exists')
}

// --- batch lewat service + aturan simpan asli ---
{
  const m = repoMemori()
  const k = konteks(m)
  const rekam = rekamDasar()
  const op = opUpsert(rekam, null)
  const r1 = terapkanBatch(k, DOKTER, 'dev-1', [op])
  assert.equal(r1.ok, true)
  assert.equal((r1 as any).results[0].status, 'applied')
  assert.equal(m.tulis(), 1)
  // Unggahan terputus: server sudah menerapkan, klien tidak menerima jawaban, lalu kirim ulang -> diputar ulang, tidak ditulis dua kali.
  const r2 = terapkanBatch(k, DOKTER, 'dev-1', [op])
  assert.equal((r2 as any).results[0].replayed, true, 'transaksi duplikat diputar ulang')
  assert.equal((r2 as any).results[0].status, 'applied')
  assert.equal(m.tulis(), 1, 'transaksi duplikat tidak menulis lagi')
  // opId sama, isi berbeda -> ditolak
  const palsu = opUpsert(rekamDasar({ anamnesis: { keluhanUtama: 'Lain (sintetis)' } }), null)
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [palsu]) as any).results[0].error, 'op_id_reused')
  assert.equal(m.tulis(), 1)
  // Tanda tangan tidak dicap dari offline walau penulis klinisi.
  const tersimpan = m.repo.ambilRekam(PID, rekam.id)!
  assert.equal(tersimpan.signedAt, undefined, 'tidak ada tanda tangan dari perangkat offline')
  assert.equal(tersimpan.clinically_reviewed ?? false, false)
}
{
  // Pembaca yang draf-nya ditahan: dasar sinkron dan salinan konflik tidak membawa isi yang ditahan.
  const m = repoMemori()
  const k = { ...konteks(m), rekamUntukPembaca: (_p: string, r: any) => ({ ...r, problems: [] }), pulihkanYangDitahan: (_p: string, _l: any, r: any) => r }
  m.rekam.set(`${PID}/rec-draf`, rekamDasar({ id: 'rec-draf', problems: [{ id: 'm', title: 'RAHASIA-DRAF' }] }) as any)
  const hasil = terapkanBatch(k, DOKTER, 'dev-1', [opUpsert(rekamDasar({ id: 'rec-draf', anamnesis: { keluhanUtama: 'lain' } }), null)])
  assert.equal((hasil as any).results[0].status, 'conflict')
  assert.ok(!JSON.stringify(hasil).includes('RAHASIA-DRAF'), 'balasan sinkron membocorkan draf')
}
{
  // Perangkat tak dikenal / milik orang lain / dicabut -> batch ditolak tanpa efek samping.
  const m = repoMemori()
  const k = konteks(m)
  const op = opUpsert(rekamDasar(), null)
  assert.deepEqual(terapkanBatch(k, DOKTER, 'dev-x', [op]), { ok: false, error: 'device_unknown' })
  assert.deepEqual(terapkanBatch(k, { ...DOKTER, id: 'u-lain' }, 'dev-1', [op]), { ok: false, error: 'device_unknown' }, 'perangkat orang lain ditolak')
  m.perangkat.set('dev-1', { ...m.perangkat.get('dev-1')!, revokedAt: '2026-12-13T00:00:00.000Z', revokedById: 'u-owner' })
  assert.deepEqual(terapkanBatch(k, DOKTER, 'dev-1', [op]), { ok: false, error: 'device_revoked' }, 'perangkat hilang/dicuri yang dicabut ditolak')
  assert.equal(m.tulis(), 0, 'penolakan perangkat tidak menulis apa pun')
}
{
  // Batas batch & bentuk.
  const m = repoMemori(); const k = konteks(m)
  assert.deepEqual(terapkanBatch(k, DOKTER, 'dev-1', 'bukan-larik'), { ok: false, error: 'invalid_batch' })
  const ops = Array.from({ length: 51 }, (_, i) => opUpsert(rekamDasar({ id: `emr-off-dev1-${String(i).padStart(4, '0')}` }), null, `dev1:x:${String(i).padStart(8, '0')}`))
  assert.deepEqual(terapkanBatch(k, DOKTER, 'dev-1', ops), { ok: false, error: 'batch_too_large' })
  assert.equal(terapkanBatch(k, DOKTER, 'dev-1', ops.slice(0, 50)).ok, true, 'pasangan: tepat 50 operasi diterima')
}
{
  // Tanpa akses pasien -> ditolak dan TIDAK disimpan sebagai hasil idempoten (izin bisa diberikan kemudian).
  const m = repoMemori()
  const op = opUpsert(rekamDasar(), null)
  const ditolak = terapkanBatch(konteks(m, false), DOKTER, 'dev-1', [op])
  assert.equal((ditolak as any).results[0].error, 'forbidden')
  assert.equal(m.tulis(), 0)
  assert.equal(m.hasil.size, 0, 'penolakan akses tidak dibekukan sebagai hasil')
  const lalu = terapkanBatch(konteks(m, true), DOKTER, 'dev-1', [op])
  assert.equal((lalu as any).results[0].status, 'applied', 'setelah akses diberikan, operasi yang sama diterapkan')
}
{
  // Non-klinisi tidak boleh mengisi pemeriksaan fisik (aturan sama dengan rute daring).
  const m = repoMemori()
  const periksa = rekamDasar({ physicalExam: { general: 'Tampak sakit sedang (sintetis)', vitalsNote: '', perSystem: '', doctorVerified: false } })
  const r = terapkanBatch(konteks(m), PERAWAT, 'dev-1', [opUpsert(periksa, null)])
  assert.equal((r as any).results[0].error, 'clinician_required_for_examination')
  assert.equal(m.tulis(), 0)
  const anamnesisSaja = terapkanBatch(konteks(m), PERAWAT, 'dev-1', [opUpsert(rekamDasar(), null, 'dev1:emr-off-dev1-0001:2')])
  assert.equal((anamnesisSaja as any).results[0].status, 'applied', 'pasangan: non-klinisi boleh mengisi anamnesis')
}
{
  // Pembaruan bersamaan: dua perangkat menyunting kolom berbeda -> keduanya masuk; kolom sama -> konflik atomik.
  const m = repoMemori()
  m.perangkat.set('dev-2', { id: 'dev-2', userId: 'u-dokter', label: 'Tablet Pustu B', enrolledAt: '2026-12-01T00:00:00.000Z' })
  const k = konteks(m)
  const awal = rekamDasar()
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [opUpsert(awal, null)]) as any).results[0].status, 'applied')
  const base = dasarSinkronDari(m.repo.ambilRekam(PID, awal.id)!)
  const a = rekamDasar({ anamnesis: { ...awal.anamnesis, rps: 'Perangkat A (sintetis)' } })
  const b = rekamDasar({ anamnesis: { ...awal.anamnesis, riwayatAlergi: 'Perangkat B (sintetis)' } })
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [opUpsert(a, base, 'dev1:emr-off-dev1-0001:2')]) as any).results[0].status, 'applied')
  assert.equal((terapkanBatch(k, DOKTER, 'dev-2', [opUpsert(b, base, 'dev2:emr-off-dev1-0001:1')]) as any).results[0].status, 'applied')
  const gabung = m.repo.ambilRekam(PID, awal.id)!
  assert.deepEqual([gabung.anamnesis.rps, gabung.anamnesis.riwayatAlergi], ['Perangkat A (sintetis)', 'Perangkat B (sintetis)'])
  const sebelum = jsonKanonik(gabung)
  const c = rekamDasar({ anamnesis: { ...awal.anamnesis, rps: 'Perangkat B menimpa? (sintetis)' } })
  const kon = (terapkanBatch(k, DOKTER, 'dev-2', [opUpsert(c, base, 'dev2:emr-off-dev1-0001:2')]) as any).results[0]
  assert.deepEqual([kon.status, kon.reason, kon.fields], ['conflict', 'concurrent_edit', ['anamnesis.rps']])
  assert.equal(kon.server['anamnesis.rps'], '"Perangkat A (sintetis)"', 'versi server dikembalikan untuk dipilih manusia')
  assert.equal(jsonKanonik(m.repo.ambilRekam(PID, awal.id)), sebelum, 'konflik tidak mengubah rekam server')
  assert.equal(typeof kon.serverBase.hash, 'string', 'dasar baru dikirim agar klinik bisa menyelesaikan konflik')
}
{
  // Registrasi pasien offline: idempoten, digest diperiksa.
  const m = repoMemori(); const k = konteks(m)
  const p = { id: 'pasien-offline-dev1-0002', name: 'Pasien Sintetis Dua' }
  const op = { opId: 'dev1:pasien-offline-dev1-0002:1', kind: 'patient.register', patient: p, recordDigest: sha256Hex(jsonKanonik(p)) }
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [op]) as any).results[0].status, 'applied')
  assert.equal(m.pasien.has(p.id), true)
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [op]) as any).results[0].replayed, true)
  assert.equal((terapkanBatch(k, DOKTER, 'dev-1', [{ ...op, opId: 'dev1:pasien-offline-dev1-0002:9', recordDigest: '0'.repeat(64) }]) as any).results[0].error, 'digest_mismatch')
}
{
  // Tim perawatan (#3323): klinisi tanpa akses boleh membuat pasien praktik BARU dan otomatis masuk timnya,
  // tetapi tidak bisa "mengklaim" pasien yang sudah ada lewat sinkron offline.
  const p = { id: 'pasien-offline-dev1-0003', name: 'Pasien Sintetis Tiga' }
  const op = { opId: 'dev1:pasien-offline-dev1-0003:1', kind: 'patient.register', patient: p, recordDigest: sha256Hex(jsonKanonik(p)) }
  const m1 = repoMemori(); const k1 = konteks(m1, false, true)
  assert.equal((terapkanBatch(k1, DOKTER, 'dev-1', [op]) as any).results[0].status, 'applied', 'pasien baru oleh klinisi diterima')
  assert.deepEqual(k1.tim, [p.id], 'pembuat masuk tim perawatan')
  assert.ok(k1.auditLog.includes('care_team.self_assign_on_create'))

  const m2 = repoMemori(); m2.pasien.add(p.id); const k2 = konteks(m2, false, true)
  assert.equal((terapkanBatch(k2, DOKTER, 'dev-1', [op]) as any).results[0].error, 'forbidden', 'pasien yang sudah ada tidak bisa diklaim')
  assert.deepEqual(k2.tim, [])

  const m3 = repoMemori(); const k3 = konteks(m3, false, false)
  assert.equal((terapkanBatch(k3, PERAWAT, 'dev-1', [op]) as any).results[0].error, 'forbidden', 'tanpa hak membuat pasien baru dan tanpa akses = ditolak')
  assert.equal(m3.pasien.has(p.id), false)
}
assert.notEqual(kunciIdempoten('u1', 'd1', 'op'), kunciIdempoten('u2', 'd1', 'op'), 'kunci idempoten terpisah per pengguna')
assert.equal(hashBidang(ambilBidangSoap(rekamDasar())), dasarSinkronDari(rekamDasar()).hash)
console.log('offlineSync: validasi, integritas, idempoten, perangkat dicabut, konflik tiga arah, aturan pemeriksaan & tanda tangan: lulus')

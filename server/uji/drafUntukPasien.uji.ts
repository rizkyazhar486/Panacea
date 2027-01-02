import assert from 'node:assert/strict'
import { edukasiBolehDilihatPasien, klinisUntukPasien, pulihkanYangDitahan, rekamUntukPasien, rekamYangDitunggu, temuanBolehDilihatPasien } from '../src/domains/clinical-records/drafUntukPasien.js'
import { persetujuanDitolak, terapkanSimpanRekam, tutupKunjungan } from '../src/domains/clinical-records/rekamKlinis.js'
// Data sintetis. Tidak ada persetujuan klinis yang dinyatakan di sini.
const kini = new Date('2026-12-22T08:00:00Z')
const pasien = { id: 'p1', nama: 'Pasien Uji', klinisi: false, pasienSendiri: true }
const dokter = { id: 'd1', nama: 'Dr. Uji', klinisi: true }
const tahap = (agreed: boolean) => [{ stage: 'Tindakan/Operasi', agreed, at: '1999-01-01T00:00:00Z' }]
const dasar = { id: 'r1', patientId: 'self-u-p1', updatedAt: '2026-12-22T07:00:00Z', anamnesis: { keluhanUtama: 'keluhan sintetis' }, physicalExam: {}, problems: [] as any[], plan: [] as any[], references: [] }
const simpan = (lama: any, baru: any, penulis: any, t = kini) => terapkanSimpanRekam(lama, baru, penulis, t)

// 1. Isi tulisan pasien sendiri tetap terlihat; draf klinisi (termasuk yang berlabel AI) ditahan.
const awal = simpan(undefined, { ...dasar, problems: [{ id: 'm0', title: 'dari pasien', source: 'AI' }] }, pasien).rekam
assert.deepEqual(rekamUntukPasien(awal, 'p1'), awal)
const draf = simpan(awal, {
  ...awal, prognosis: 'draf prognosis', primaryDiagnosis: { code: 'X', title: 'draf dx', source: 'AI' },
  problems: [...awal.problems, { id: 'm1', title: 'draf AI di sesi dokter', source: 'AI' }],
  plan: [{ id: 'b1', category: 'Definitif', text: 'usulan', source: 'AI', status: 'usulan' }, { id: 'b2', category: 'Edukasi', text: 'sudah ditinjau', source: 'Dokter', status: 'diverifikasi' }],
  surgery: { recommended: true, procedure: 'sintetis', consent: tahap(false) },
}, dokter).rekam
const lihat = rekamUntukPasien(draf, 'p1')
assert.deepEqual(lihat.problems.map((x: any) => x.id), ['m0'])
assert.deepEqual(lihat.plan.map((x: any) => x.id), ['b2'], 'hanya butir yang diverifikasi klinisi yang keluar sebelum tanda tangan')
for (const k of ['prognosis', 'primaryDiagnosis', 'surgery']) assert.equal(lihat[k], undefined, `${k} draf bocor`)
assert.deepEqual([...lihat.menungguTandaTangan].sort(), ['plan', 'primaryDiagnosis', 'problems', 'prognosis', 'surgery'])
assert.equal(lihat.anamnesis.keluhanUtama, 'keluhan sintetis')

// 2. Simpan ulang identik oleh dokter tidak mengambil alih tulisan pasien.
assert.equal(rekamUntukPasien(simpan(awal, structuredClone(awal), dokter).rekam, 'p1').problems.length, 1)

// 3. Data lama tanpa cap: gagal tertutup bila ada klinisi pernah menulis.
assert.equal(rekamUntukPasien({ ...dasar, problems: [{ id: 'x', source: 'Dokter' }] }, 'p1').problems.length, 0)
assert.equal(rekamUntukPasien({ ...dasar, problems: [{ id: 'x', source: 'AI' }], asalIsian: { 'anamnesis.rps': { asal: 'Dokter', olehId: 'd1' } } }, 'p1').problems.length, 0)
const tanpaCap = { ...dasar, prognosis: 'lama', problems: [{ id: 'x', source: 'AI' }] }
assert.equal(rekamUntukPasien(tanpaCap, 'p1', [], true).problems.length, 1, 'rekam diri tanpa jejak orang lain')
assert.equal(rekamUntukPasien(tanpaCap, 'p1').problems.length, 0, 'rekam praktik tanpa cap ditahan')
assert.equal(rekamUntukPasien(tanpaCap, 'p1', [{ ...tanpaCap, asalIsian: { 'anamnesis.rps': { asal: 'Dokter', olehId: 'd1' } } }], true).prognosis, undefined, 'jejak di riwayat cukup untuk menahan')
// 3b. Pasien menyunting satu-satunya kolom bercap dokter: penilaian lama tetap ditahan dan tidak tertimpa.
const jejak = { ...tanpaCap, anamnesis: { keluhanUtama: 'k', rps: 'tulisan dokter' }, asalIsian: { 'anamnesis.rps': { asal: 'Dokter', olehId: 'd1' } } }
const salinan = rekamUntukPasien(jejak, 'p1', [], true)
const sunting = simpan(jejak, pulihkanYangDitahan(jejak, { ...salinan, anamnesis: { keluhanUtama: 'k', rps: 'suntingan pasien' } }, 'p1', [], true), pasien).rekam
assert.equal(sunting.prognosis, 'lama'); assert.equal(sunting.problems.length, 1)
assert.equal(rekamUntukPasien(sunting, 'p1', [], true).prognosis, undefined); assert.equal(rekamUntukPasien(sunting, 'p1', [], true).problems.length, 0)

// 3c. Episode perawatan menyalin judul/kode diagnosis: ikut ditahan, dan kembali utuh setelah pasien menyimpan.
const berEpisode = simpan(awal, { ...awal, primaryDiagnosis: { code: 'C50', title: 'RAHASIA' }, anthropometry: 'RAHASIA', careEpisodes: [{ id: 'ce1', title: 'RAHASIA', diagnosisCode: 'C50' }] }, dokter).rekam
const tanpaEpisode = rekamUntukPasien(berEpisode, 'p1', [], true)
assert.ok(!JSON.stringify(tanpaEpisode).includes('RAHASIA') && !JSON.stringify(tanpaEpisode).includes('C50'))
assert.deepEqual(simpan(berEpisode, pulihkanYangDitahan(berEpisode, { ...tanpaEpisode, careEpisodes: [] }, 'p1', [], true), pasien).rekam.careEpisodes, berEpisode.careEpisodes)
assert.equal(rekamUntukPasien(simpan(awal, { ...awal, careEpisodes: [{ id: 'ce2', title: 'milik pasien' }] }, pasien).rekam, 'p1', [], true).careEpisodes.length, 1)

// 4. Simpanan pasien tidak menghapus, mengubah atau mengklaim bagian yang ditahan.
const kirim = { ...lihat, anamnesis: { keluhanUtama: 'diperbarui pasien' }, prognosis: 'palsu', plan: [...lihat.plan, { id: 'b1', category: 'Definitif', text: 'ditimpa', source: 'AI', status: 'usulan' }, { id: 'b9', category: 'Follow-up', text: 'usul pasien', source: 'AI', status: 'usulan' }],
  asalIsian: { ...lihat.asalIsian, 'plan:b1': { asal: 'Pengguna', olehId: 'p1' } } }
const sesudah = simpan(draf, pulihkanYangDitahan(draf, kirim, 'p1'), pasien).rekam
assert.deepEqual(sesudah.plan.map((x: any) => [x.id, x.text]), [['b1', 'usulan'], ['b2', 'sudah ditinjau'], ['b9', 'usul pasien']])
assert.equal(sesudah.prognosis, 'draf prognosis'); assert.equal(sesudah.problems.length, 2)
assert.equal(sesudah.menungguTandaTangan, undefined)
assert.equal(sesudah.asalIsian['plan:b1'].olehId, 'd1', 'cap penulis tidak bisa dipalsukan klien')
assert.deepEqual(rekamUntukPasien(sesudah, 'p1').plan.map((x: any) => x.id), ['b2', 'b9'])

// 5. Setelah ditandatangani semuanya terlihat; draf berikutnya hanya menahan bagian yang baru.
const ttd = simpan(draf, { ...draf, signedAt: 'niat' }, dokter).rekam
assert.equal(rekamUntukPasien(ttd, 'p1'), ttd)
const revisi = simpan(ttd, { ...ttd, prognosis: 'revisi draf' }, dokter)
assert.equal(revisi.rekam.signedAt, undefined)
const lihatRevisi = rekamUntukPasien(revisi.rekam, 'p1', [revisi.arsip])
assert.equal(lihatRevisi.prognosis, undefined); assert.equal(lihatRevisi.problems.length, 2)
assert.deepEqual(lihatRevisi.menungguTandaTangan, ['prognosis'])

// 5b. Pasien memuat rekam SEBELUM tanda tangan dan menyimpan SESUDAHNYA: yang ditahan di salinannya tidak ia hapus.
const basi = { ...rekamUntukPasien(draf, 'p1'), anamnesis: { keluhanUtama: 'suntingan pasien' } }
const simpanBasi = (kiriman: any) => simpan(ttd, pulihkanYangDitahan(ttd, kiriman, 'p1', [ttd]), pasien)
const usaiBasi = simpanBasi(basi)
for (const k of ['primaryDiagnosis', 'prognosis', 'problems', 'plan']) assert.deepEqual(usaiBasi.rekam[k], ttd[k], `${k} yang sudah ditandatangani hilang`)
assert.equal(usaiBasi.rekam.surgery.procedure, ttd.surgery.procedure)
assert.equal(usaiBasi.rekam.anamnesis.keluhanUtama, 'suntingan pasien', 'suntingan pasien sendiri tetap tersimpan')
assert.equal(usaiBasi.rekam.menungguTandaTangan, undefined)
assert.equal(usaiBasi.rekam.asalIsian['plan:b1'].olehId, 'd1', 'penulis butir yang dikembalikan tetap dokter')
assert.equal(rekamUntukPasien(usaiBasi.rekam, 'p1', [usaiBasi.arsip]).prognosis, ttd.prognosis, 'isi yang pernah ditandatangani tetap terlihat pasien')
// Butir tulisan pasien sendiri boleh ia hapus dari salinan yang sama; butir barunya ikut tersimpan.
assert.deepEqual(simpanBasi({ ...basi, problems: [{ id: 'm9', title: 'baru dari pasien', source: 'AI' }] }).rekam.problems.map((x: any) => x.id), ['m1', 'm9'])
// Pasangan: salinan yang dimuat SESUDAH tanda tangan tidak membawa penanda, jadi penghapusan di sana disengaja dan dihormati.
assert.deepEqual(simpan(ttd, pulihkanYangDitahan(ttd, { ...ttd, problems: ttd.problems.slice(0, 1) }, 'p1', [ttd]), pasien).rekam.problems.map((x: any) => x.id), ['m0'])

// 6. Masalah yang dibawa dari kunjungan bertanda tangan tetap terlihat sampai isinya diubah.
const tutup = tutupKunjungan(ttd, dokter, kini, 'r2'); assert.ok(tutup.ok)
if (tutup.ok) {
  assert.equal(rekamUntukPasien(tutup.rekamBaru, 'p1').problems.length, 2)
  const ubah = simpan(tutup.rekamBaru, { ...tutup.rekamBaru, problems: tutup.rekamBaru.problems.map((m: any, i: number) => (i ? m : { ...m, title: 'diubah' })) }, dokter).rekam
  assert.equal(rekamUntukPasien(ubah, 'p1').problems.length, 1)
}

// 7. Persetujuan operasi: hanya pasien, hanya pada isi yang sudah ditandatangani, dicap server, tanda tangan bertahan.
const setujui = (r: any) => ({ ...r, updatedAt: '2030-01-01T00:00:00Z', surgery: { ...r.surgery, consent: tahap(true) } })
const agreed = (r: any) => r.surgery.consent[0].agreed
assert.equal(agreed(simpan(draf, setujui(draf), pasien).rekam), false, 'persetujuan atas draf tidak sah')
assert.equal(agreed(simpan(ttd, setujui(ttd), dokter).rekam), false, 'dokter tidak dapat menyetujui atas nama pasien')
assert.equal(agreed(simpan(ttd, { ...setujui(ttd), signedAt: 'niat baru' }, dokter).rekam), false)
const sah = simpan(ttd, setujui(ttd), pasien).rekam
assert.deepEqual(sah.surgery.consent[0], { stage: 'Tindakan/Operasi', agreed: true, at: kini.toISOString(), olehId: 'p1' })
assert.equal(sah.signedById, 'd1', 'persetujuan tidak membatalkan tanda tangan')
assert.equal(persetujuanDitolak(setujui(ttd), sah), false); assert.equal(persetujuanDitolak(setujui(draf), draf), true)
assert.equal(agreed(simpan(sah, { ...sah, surgery: { ...sah.surgery, procedure: 'prosedur lain' } }, dokter).rekam), false, 'isi operasi berubah membatalkan persetujuan')
assert.equal(agreed(simpan(sah, { ...sah, surgery: { ...sah.surgery, consent: tahap(false) } }, pasien).rekam), false, 'pasien boleh menarik persetujuan')
assert.equal(agreed(simpan(sah, { ...sah, prognosis: 'x' }, dokter).rekam), true, 'perubahan di luar operasi tidak menghapus persetujuan')

// 7b. Persetujuan lama tanpa pemberi bercap pada draf tidak dibawa ke rekam yang kemudian ditandatangani.
const setujuTanpaBukti = { ...draf, surgery: { ...draf.surgery, consent: tahap(true) } }
assert.equal(agreed(simpan(setujuTanpaBukti, { ...setujuTanpaBukti, signedAt: 'niat' }, dokter).rekam), false)

// 8. Pengesampingan keamanan dicap server dan gugur bila isi butir berubah.
const klaim = { reason: 'alasan klinis sintetis', by: 'Dr. Palsu', at: '1999-01-01T00:00:00Z', findingIds: ['f1'] }
const denganKlaim = (r: any, extra = {}) => ({ ...r, plan: r.plan.map((b: any) => (b.id === 'b1' ? { ...b, ...extra, safetyOverride: klaim } : b)) })
const b1 = (r: any) => r.plan.find((b: any) => b.id === 'b1')
assert.equal(b1(simpan(draf, denganKlaim(draf), pasien).rekam).safetyOverride, undefined)
const kesamping = simpan(draf, denganKlaim(draf), dokter).rekam
assert.deepEqual(b1(kesamping).safetyOverride, { reason: klaim.reason, by: 'Dr. Uji', byId: 'd1', at: kini.toISOString(), findingIds: ['f1'] })
const teksLain = { ...kesamping, plan: kesamping.plan.map((b: any) => (b.id === 'b1' ? { ...b, text: 'obat lain' } : b)) }
assert.equal(b1(simpan(kesamping, teksLain, dokter).rekam).safetyOverride, undefined)

// 9. Penyaring tabel hanya menyentuh rekam yang dibaca sebagai pasien.
const c = klinisUntukPasien({ records: { a: draf, b: draf }, recordEncounters: { a: [draf] }, recordHistory: { a: [draf] } }, 'p1', (pid) => pid === 'a')
assert.equal(c.records.b, draf)
for (const r of [c.records.a, c.recordEncounters!.a[0], c.recordHistory!.a[0]]) assert.equal(r.prognosis, undefined)

// 10. Lembar edukasi dari draf klinisi baru keluar setelah tanda tangan; milik pasien sendiri selalu terlihat.
const lembar = (id: string, pada = '2026-12-22T07:30:00Z', menungguRekam: string[] = [draf.id]) => ({ diagnosis: 'sintetis', dicatatOleh: { id, klinisi: id !== 'p1', pada, menungguRekam } })
assert.equal(edukasiBolehDilihatPasien(lembar('d1'), [draf], [], 'p1', true), false)
assert.equal(edukasiBolehDilihatPasien(lembar('d1'), [ttd], [], 'p1', true), true)
assert.equal(edukasiBolehDilihatPasien(lembar('d1'), [revisi.rekam], [revisi.arsip], 'p1', true), true, 'sudah ada saat ditandatangani')
assert.equal(edukasiBolehDilihatPasien(lembar('d1', '2026-12-22T09:00:00Z'), [revisi.rekam], [revisi.arsip], 'p1', true), false, 'dibuat setelah tanda tangan, dari draf baru')
// Menyimpan ulang kunjungan LAIN yang sudah bertanda tangan tidak melepas lembar; menutup kunjungan tidak menyembunyikannya lagi.
const kunjunganLain = { ...ttd, id: 'lain', signedAt: '2026-12-23T00:00:00Z' }
assert.deepEqual(rekamYangDitunggu([draf, kunjunganLain]), [draf.id])
assert.equal(edukasiBolehDilihatPasien(lembar('d1'), [kunjunganLain, draf], [], 'p1', true), false, 'penunjuk rekam terakhir pindah')
assert.equal(edukasiBolehDilihatPasien(lembar('d1'), [{ id: 'baru' }], [{ ...ttd, encounterId: ttd.id }], 'p1', true), true, 'kunjungan sudah ditutup')
assert.equal(edukasiBolehDilihatPasien(lembar('d1', undefined, []), [{ id: 'baru' }], [{ ...ttd, encounterId: ttd.id }], 'p1', true), true, 'dibuat saat semua rekam bertanda tangan')
// Tidak ada rekam yang ditunggu BUKAN berarti sudah ditandatangani: tanpa satu pun tanda tangan dokter, lembar tetap ditahan.
assert.deepEqual(rekamYangDitunggu([]), [])
assert.equal(edukasiBolehDilihatPasien(lembar('d1', undefined, []), [], [], 'p1', true), false, 'dibuat sebelum ada rekam')
assert.equal(edukasiBolehDilihatPasien(lembar('d1', undefined, []), [draf], [], 'p1', true), false, 'draf menyusul setelah lembar')
assert.equal(edukasiBolehDilihatPasien(lembar('d1', undefined, []), [ttd], [], 'p1', true), true, 'terlihat setelah dokter menandatangani')
assert.equal(edukasiBolehDilihatPasien(lembar('p1', undefined, []), [], [], 'p1', true), true, 'buatan pasien sendiri')
// Judul rujukan bisa membuka diagnosis: ditahan sebagai daftar kosong, dan daftar kosong tidak memicu tanda tunggu.
const berujukan = rekamUntukPasien({ ...draf, references: ['Pedoman TB 2026'], asalIsian: { ...draf.asalIsian, references: { olehId: 'd1' } } }, 'p1')
assert.deepEqual(berujukan.references, []); assert.ok(berujukan.menungguTandaTangan.includes('references'))
assert.equal(rekamUntukPasien({ ...draf, references: [] }, 'p1').menungguTandaTangan.includes('references'), false)
assert.equal(edukasiBolehDilihatPasien(lembar('p1'), [draf], [], 'p1'), true)
assert.equal(edukasiBolehDilihatPasien({ diagnosis: 'x' }, [draf], [], 'p1', true), false, 'tanpa cap di atas draf dokter')
assert.equal(edukasiBolehDilihatPasien({ diagnosis: 'x' }, [], [], 'p1', true), true)
const e = klinisUntukPasien({ records: { a: draf, b: draf }, education: { a: lembar('d1'), b: lembar('d1') } }, 'p1', (pid) => pid === 'a')
assert.deepEqual(Object.keys(e.education!), ['b'])

// 11. Temuan spasial: milik sendiri, atau ditinjau klinisi setelah perubahan terakhir.
const temuan = { createdByUserId: 'd1', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', revisionHistory: [{ authorUserId: 'd1' }] }
const tinjau = (verdict: string, reviewedAt = '2026-01-03T00:00:00Z') => ({ ...temuan, review: { reviewerUserId: 'd1', verdict, reviewedAt } })
assert.equal(temuanBolehDilihatPasien(temuan, 'p1'), false)
assert.equal(temuanBolehDilihatPasien(tinjau('verified'), 'p1'), true)
assert.equal(temuanBolehDilihatPasien(tinjau('rejected'), 'p1'), false)
assert.equal(temuanBolehDilihatPasien(tinjau('verified', '2026-01-01T12:00:00Z'), 'p1'), false, 'diubah setelah ditinjau')
assert.equal(temuanBolehDilihatPasien({ ...temuan, createdByUserId: 'p1', revisionHistory: [{ authorUserId: 'p1' }] }, 'p1'), true)
assert.equal(temuanBolehDilihatPasien({ ...temuan, createdByUserId: 'p1' }, 'p1'), false, 'ditambahi klinisi, belum ditinjau')
console.log('drafUntukPasien: draf tak bertanda tangan ditahan, persetujuan & pengesampingan dicap server: lulus')

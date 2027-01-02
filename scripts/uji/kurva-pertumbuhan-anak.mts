// Kurva pertumbuhan anak di layar klinis: mengunci apa yang sudah dicocokkan ke
// tabel terbit dan apa yang belum, supaya klaim "sesuai WHO/CDC" tidak kembali
// tanpa tabel LMS terbit di belakangnya.
import assert from 'node:assert/strict'
import {
  growthSet,
  lmsAt,
  valueAtZ,
  zscore,
  classifyZ,
  GROWTH_REFERENCE_SOURCE,
} from '../../src/lib/growthData.ts'

// 1. Asal-usul: angka di berkas ini belum ditelusuri ke tabel terbit mana pun.
assert.equal(GROWTH_REFERENCE_SOURCE.tableVerified, false, 'tableVerified hanya boleh true setelah tabel LMS terbit WHO atau CDC benar-benar dimuat dan dibaca')
assert.equal(GROWTH_REFERENCE_SOURCE.verifiedFrom, 'none')
assert.equal(GROWTH_REFERENCE_SOURCE.pmids.includes('18026621'), true, 'jangkar satu-satunya berasal dari makalah WHO 2007')

// 2. Satu jangkar yang memang terbit: makalah WHO 2007 (de Onis dkk.,
//    Bull World Health Organ 2007;85:660-7, PMID 18026621) menyebut, pada umur
//    19 tahun, IMT +1 SD = 25,4 laki-laki dan 25,0 perempuan, +2 SD = 29,7 keduanya.
const JANGKAR_WHO_19 = [
  { sex: 'L' as const, satuSd: 25.4, duaSd: 29.7 },
  { sex: 'P' as const, satuSd: 25.0, duaSd: 29.7 },
]
let selisihTerbesar = 0
for (const { sex, satuSd, duaSd } of JANGKAR_WHO_19) {
  const lms = lmsAt(growthSet(sex), 'bmiForAge', 19, sex)
  for (const [z, who] of [[1, satuSd], [2, duaSd]] as const) {
    const selisih = Math.abs(valueAtZ(z, lms) - who)
    selisihTerbesar = Math.max(selisihTerbesar, selisih)
  }
}
assert.ok(
  Math.abs(selisihTerbesar - GROWTH_REFERENCE_SOURCE.anchorMaxDeviation) < 0.005,
  `selisih jangkar ${selisihTerbesar.toFixed(2)} tidak lagi sama dengan anchorMaxDeviation ${GROWTH_REFERENCE_SOURCE.anchorMaxDeviation}; perbarui keduanya bersama`,
)
assert.ok(selisihTerbesar < 0.5, 'jangkar IMT/U 19 tahun meleset lebih dari 0,5 kg/m2 dari angka WHO')

// 3. Garis -2 SD dan -3 SD memang ekstrapolasi: keduanya jatuh di bawah titik
//    terendah yang ditabelkan (P3 = -1,8808 SD), jadi tidak ada data yang menahannya.
assert.ok(GROWTH_REFERENCE_SOURCE.extrapolatedSdLines.includes(-3))
assert.ok(GROWTH_REFERENCE_SOURCE.extrapolatedSdLines.includes(-2))
for (const metric of ['weightForAge', 'heightForAge', 'bmiForAge'] as const) {
  const set = growthSet('L')
  const lms = lmsAt(set, metric, 10, 'L')
  const p3 = set[metric].find((r) => r[0] === 10)![1]
  const sdTerendahTertabel = zscore(p3, lms)
  assert.ok(Math.abs(sdTerendahTertabel - GROWTH_REFERENCE_SOURCE.lowestTabulatedSd) < 1e-3, `${metric}: P3 harus jatuh di ${GROWTH_REFERENCE_SOURCE.lowestTabulatedSd} SD`)
  assert.ok(valueAtZ(-2, lms) < p3, `${metric}: garis -2 SD harus di bawah P3, yaitu di luar data`)
  assert.ok(valueAtZ(-3, lms) < valueAtZ(-2, lms), `${metric}: garis -3 SD harus di bawah -2 SD`)
}

// 4. Seberapa rapuh garis itu: menggeser P3 sebesar pembulatan 0,5 cm menggeser
//    garis -3 SD lebih jauh lagi, dan memindahkan anak yang tepat di garis itu.
//    Selama angkanya belum bersumber, satu digit menentukan vonis.
const tinggi = growthSet('L')
const digeser = {
  ...tinggi,
  heightForAge: tinggi.heightForAge.map((r) => (r[0] === 10 ? [r[0], r[1] + 0.5, r[2], r[3]] as [number, number, number, number] : r)),
}
const semula = lmsAt(tinggi, 'heightForAge', 10, 'L-semula')
const sesudah = lmsAt(digeser, 'heightForAge', 10, 'L-digeser')
const geserTigaSd = valueAtZ(-3, sesudah) - valueAtZ(-3, semula)
assert.ok(geserTigaSd > 0.5, `P3 bergeser 0,5 cm seharusnya menggeser garis -3 SD lebih dari 0,5 cm, bukan ${geserTigaSd.toFixed(2)} cm`)
const anakDiGarisDuaSd = valueAtZ(-2, semula)
assert.ok(zscore(anakDiGarisDuaSd, sesudah) < -2, 'anak yang tepat di garis -2 SD semula harus jatuh di bawah -2 SD pada kurva yang digeser')

// 5. Vonis gizi harus tetap ditahan. classifyZ sengaja tidak lagi menerima metrik
//    atau z, supaya tidak ada jalan untuk menurunkan vonis dari kurva ini.
const vonis = classifyZ()
assert.equal(vonis.assessed, false, 'vonis gizi hanya boleh dinilai lagi setelah tabel L, M, S terbit dimuat')
assert.equal(vonis.tone, 'neutral', 'nada vonis tidak boleh memberi kesan normal atau gawat')
assert.equal(classifyZ.length, 0, 'classifyZ tidak boleh menerima argumen: itu pintu masuk vonis lama')
for (const kata of ['Stunted', 'Wasted', 'Underweight', 'Normal', 'Obese']) {
  assert.ok(!vonis.kesan.includes(kata), `kesan masih memuat vonis "${kata}"`)
}

// 6. Hasil pembandingan terhadap tabel terbit WHO 2007 dikunci di sini, berikut
//    pendiriannya soal lisensi. Tabelnya GPL (>= 3) dan hak cipta WHO, jadi tidak
//    disalin ke repo ini; menyalinnya keputusan pemilik produk, bukan keputusan uji.
const w = GROWTH_REFERENCE_SOURCE.whoComparison
assert.equal(w.copiedIntoRepo, false, 'tabel WHO berlisensi copyleft; penyalinannya butuh keputusan pemilik produk')
assert.match(w.sourceLicense, /GPL/, 'lisensi sumber pembanding harus tercatat')
// Bentuk kesalahannya: makin jauh diekstrapolasi, makin besar melesetnya.
assert.ok(w.medianWorstCm < w.heightMinusTwoSdWorstCm, 'garis tengah harus lebih dekat daripada garis -2 SD')
assert.ok(w.heightMinusTwoSdWorstCm < w.heightMinusThreeSdWorstCm, 'garis -3 SD harus meleset lebih jauh daripada -2 SD')
assert.ok(w.heightMinusThreeSdWorstCm > 5, 'garis -3 SD tinggi badan meleset lebih dari 5 cm dari tabel WHO')
// Arah salahnya: anak yang tepat di garis -2 SD WHO terbaca lebih ringan di sini.
assert.ok(w.zReadForChildAtWhoMinusTwoSd.heightBoys13y > -2, 'anak di garis -2 SD WHO terbaca di atas -2 SD, jadi stunting diremehkan')
assert.ok(w.zReadForChildAtWhoMinusTwoSd.weightBoys5y > -2, 'anak di garis -2 SD WHO terbaca di atas -2 SD, jadi berat kurang diremehkan')

console.log('lulus: asal-usul kurva, jangkar WHO 19 tahun, sifat ekstrapolasi, kerapuhannya, vonis yang ditahan, dan hasil pembandingan WHO 2007')

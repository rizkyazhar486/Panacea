// Gerbang atribusi aset publik: setiap berkas kredit di public/ harus disebut di
// halaman resmi, dan celah yang tersisa harus dinyatakan apa adanya.
//
// Syarat D8 berbunyi "atribusi terbaca dari HALAMAN RESMI". Sebelum ini jejaknya
// ada di repositori tetapi hanya bodyexposure/provenance.html yang tertaut dari
// aplikasi, jadi tiga belas kelompok aset lain tidak pernah sampai ke pengguna.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  ASSET_CREDIT_FILES,
  ATTRIBUTION_GAPS,
  PROVENANCE_PAGE,
  UNVERIFIED_PERMISSIONS,
} from '../../src/domains/governance/assetAttribution.ts'

// Halaman HTML-nya sendiri bukan berkas data kredit; itu dilacak sebagai PROVENANCE_PAGE.
const POLA = /^(CREDITS|ASSET_SOURCES|PROVENANCE|LICENSE|LICENCE|NOTICE)(?!.*\.html$)/i

function berkasKredit(dir: string, dasar = ''): string[] {
  const keluar: string[] = []
  for (const entri of readdirSync(dir, { withFileTypes: true })) {
    const relatif = dasar ? `${dasar}/${entri.name}` : entri.name
    if (entri.isDirectory()) keluar.push(...berkasKredit(join(dir, entri.name), relatif))
    else if (POLA.test(entri.name)) keluar.push(relatif)
  }
  return keluar
}

// 1. Fail-closed: berkas kredit baru di public/ wajib masuk daftar halaman resmi.
//    Tidak ada batas kedalaman; berkas sedalam apa pun ikut terhitung.
const diDisk = berkasKredit('public').sort()
const didaftar = ASSET_CREDIT_FILES.map((f) => f.path).sort()
const terlewat = diDisk.filter((p) => !didaftar.includes(p))
assert.deepEqual(
  terlewat,
  [],
  `berkas kredit berikut ada di public/ tetapi tidak disebut halaman resmi: ${terlewat.join(', ')} — tambahkan ke ASSET_CREDIT_FILES, jangan hapus berkasnya`,
)

// 2. Sebaliknya: daftar tidak boleh menyebut berkas yang tidak ada, dan tiap
//    berkas harus berisi, memakai ambang 40 byte seperti gerbang inventaris.
for (const { path, label, covers } of ASSET_CREDIT_FILES) {
  const penuh = join('public', path)
  const ukuran = statSync(penuh).size
  assert.ok(ukuran >= 40, `${path} hanya ${ukuran} byte, terlalu kosong untuk dihitung sebagai kredit`)
  assert.ok(label.trim().length > 0 && covers.trim().length > 0, `${path} perlu label dan keterangan`)
  assert.ok(!path.startsWith('/') && !path.includes('..'), `${path} harus relatif terhadap public/`)
}
assert.equal(new Set(didaftar).size, didaftar.length, 'tidak boleh ada jalur ganda')

// 3. Halaman provenance yang berdiri sendiri harus benar-benar ada.
assert.ok(statSync(join('public', PROVENANCE_PAGE)).size > 1000, `${PROVENANCE_PAGE} hilang atau kosong`)

// 4. Celah harus sama banyak dengan baseline inventaris, dan tetap dinyatakan.
const dasarInventaris = JSON.parse(readFileSync('governance/PUBLIC_ASSET_PROVENANCE_BASELINE.json', 'utf8'))
const tanpaJejak: string[] = dasarInventaris.tanpaJejak
assert.ok(Array.isArray(tanpaJejak), 'baseline inventaris harus memuat daftar tanpaJejak')
// Tiap aset tanpa jejak di baseline harus dinyatakan sebagai celah di halaman resmi,
// dan sebaliknya: halaman tidak boleh menyebut celah yang sudah tertutup.
const dinyatakan = ATTRIBUTION_GAPS.map((g) => `public/${g.asset}`).sort()
assert.deepEqual(
  dinyatakan,
  [...tanpaJejak].sort(),
  `halaman resmi menyebut ${dinyatakan.join(', ')} sebagai celah, baseline inventaris mencatat ${tanpaJejak.join(', ')}`,
)
for (const { asset, known, needed } of ATTRIBUTION_GAPS) {
  assert.ok(asset.trim() && known.trim() && needed.trim(), `celah ${asset} harus menyebut yang diketahui dan yang dibutuhkan`)
}

// 5. Izin ICRP tetap dinyatakan belum terbukti. Menyebut persetujuan internal
//    pemilik sebagai lisensi adalah klaim palsu, jadi dikunci di sini.
const icrp = UNVERIFIED_PERMISSIONS.find((p) => p.subject.includes('ICRP'))
assert.ok(icrp, 'izin ICRP harus tetap tercantum sebagai belum terbukti')
assert.match(icrp!.state, /belum terbukti/, 'keadaan izin ICRP harus menyebut bahwa izinnya belum terbukti')
assert.match(icrp!.recorded, /bukan izin yang dikeluarkan ICRP/, 'persetujuan internal pemilik harus dinyatakan bukan izin ICRP')
assert.match(icrp!.policy, /^https:\/\/www\.icrp\.org\//, 'kebijakan resmi ICRP harus ditautkan')

console.log(`atribusi-aset-publik: ${didaftar.length} berkas kredit disebut halaman resmi, ${ATTRIBUTION_GAPS.length} celah dinyatakan, izin ICRP tetap belum terbukti; lulus`)

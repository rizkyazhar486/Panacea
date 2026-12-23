// Menulis src/domains/medstudyhub/data/clinicalIndexCounts.gen.ts: tiga angka katalog untuk ubin "Clinical Index" di beranda.
// Ubin itu dulu mengunduh skdiDiseaseNotes (3,6 MB mentah / ~1,1 MB gzip), skdiTherapyReference dan
// osceUkmppdRiwayat hanya untuk menghitung panjangnya. Angkanya kini dihitung di sini dari data yang sama;
// scripts/qa/clinical-index-counts.test.mjs gagal bila berkas hasil tidak lagi cocok dengan datanya.
// Jalankan: node scripts/bangun/gen-clinical-index-counts.mjs
import '../uji/typescript-resolver.mjs'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export async function hitungIndeksKlinis() {
  const [d, t, o] = await Promise.all([
    import('../../src/lib/skdiDiseaseNotes.ts'),
    import('../../src/lib/skdiTherapyReference.ts'),
    import('../../src/lib/osceUkmppdRiwayat.ts'),
  ])
  return {
    penyakit: Object.keys(d.SKDI_DISEASE_NOTES).length,
    obat: t.SKDI_ENTRIES.length,
    stasiun: o.RIWAYAT_OSCE.length,
  }
}

export function tulisBerkas(n) {
  return `// DIBUAT OTOMATIS oleh scripts/bangun/gen-clinical-index-counts.mjs. Jangan diedit tangan.
// Jumlah entri katalog untuk ubin Clinical Index di beranda, agar beranda tidak mengunduh datanya.
export const CLINICAL_INDEX_COUNTS = {
  penyakit: ${n.penyakit},
  obat: ${n.obat},
  stasiun: ${n.stasiun},
} as const
`
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const n = await hitungIndeksKlinis()
  const tujuan = fileURLToPath(new URL('../../src/domains/medstudyhub/data/clinicalIndexCounts.gen.ts', import.meta.url))
  writeFileSync(tujuan, tulisBerkas(n))
  console.log(`clinical index counts: ${n.penyakit} diseases, ${n.obat} drugs, ${n.stasiun} stations`)
}

#!/usr/bin/env node
// Menghasilkan src/app/petaPrefetchRute.gen.ts dari deklarasi rute di src/main.tsx.
//
// KENAPA DIHASILKAN, BUKAN DITULIS TANGAN. Peta ini memasangkan path rute ke
// pemuat dinamisnya supaya chunk sebuah menu bisa diunduh sebelum jarinya
// mendarat. Peta semacam itu, kalau ditulis tangan, akan melenceng diam-diam:
// rute baru ditambahkan di main.tsx, tidak ada yang ingat menambahkannya ke
// sini, dan menu itu diam-diam kehilangan prefetch-nya tanpa satu pun uji
// menjadi merah. Dihasilkan dari sumber yang sama dengan rutenya sendiri,
// melencengnya menjadi mustahil -- dan `--check` membuat CI yang menegakkannya.
//
//   node scripts/bangun/gen-peta-prefetch.mjs           (tulis)
//   node scripts/bangun/gen-peta-prefetch.mjs --check   (gagal bila usang)
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SUMBER = join(AKAR, 'src', 'main.tsx')
const KELUARAN = join(AKAR, 'src', 'app', 'petaPrefetchRute.gen.ts')

// Murni: tanpa fs/jaringan/jam, supaya bisa diuji langsung.
export function ekstrakPeta(sumber) {
  // const Nama = lazy(() => import('spesifier')...)
  const pemuat = new Map()
  for (const m of sumber.matchAll(/const\s+([A-Za-z0-9_$]+)\s*=\s*lazy\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    pemuat.set(m[1], m[2])
  }

  // <Route path="/x" element={<Nama ... />} />
  // Navigate dilewati: pengalihan tidak punya chunk sendiri.
  const peta = new Map()
  const dilewati = []
  for (const m of sumber.matchAll(/<Route\s+path=["']([^"']+)["']\s+element=\{<\s*([A-Za-z0-9_$]+)/g)) {
    const [, path, komponen] = m
    if (komponen === 'Navigate') continue
    // Rute berparameter tidak bisa dicocokkan dari href secara harfiah.
    if (path.includes(':') || path.includes('*')) { dilewati.push(path); continue }
    const spesifier = pemuat.get(komponen)
    if (!spesifier) { dilewati.push(path); continue }
    // Spesifier relatif terhadap src/main.tsx; berkas keluaran ada di src/app/.
    if (!spesifier.startsWith('./')) { dilewati.push(path); continue }
    peta.set(path, '../' + spesifier.slice(2))
  }
  return { peta, dilewati }
}

export function render(peta) {
  const baris = [...peta.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, spesifier]) => `  ${JSON.stringify(path)}: () => import(${JSON.stringify(spesifier)}),`)
  return [
    '// BERKAS INI DIHASILKAN OTOMATIS -- JANGAN DISUNTING DENGAN TANGAN.',
    '// Sumber: src/main.tsx. Pembangkit: scripts/bangun/gen-peta-prefetch.mjs',
    '// Perbarui dengan: node scripts/bangun/gen-peta-prefetch.mjs',
    '',
    'export type PemuatRute = () => Promise<unknown>',
    '',
    '/** Path rute -> pemuat chunk-nya, dipakai untuk mengunduh menu sebelum dibuka. */',
    'export const PETA_PREFETCH_RUTE: Readonly<Record<string, PemuatRute>> = {',
    ...baris,
    '}',
    '',
  ].join('\n')
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const sumber = readFileSync(SUMBER, 'utf8')
  const { peta, dilewati } = ekstrakPeta(sumber)
  const isi = render(peta)
  const cek = process.argv.includes('--check')
  let lama = null
  try { lama = readFileSync(KELUARAN, 'utf8') } catch { /* belum ada */ }
  if (cek) {
    if (lama !== isi) {
      console.error('gen-peta-prefetch GAGAL: src/app/petaPrefetchRute.gen.ts usang.\n  Jalankan: node scripts/bangun/gen-peta-prefetch.mjs')
      process.exit(1)
    }
    console.log(`gen-peta-prefetch: mutakhir (${peta.size} rute, ${dilewati.length} dilewati)`)
  } else {
    if (lama !== isi) writeFileSync(KELUARAN, isi)
    console.log(`gen-peta-prefetch: ${peta.size} rute ditulis, ${dilewati.length} dilewati (berparameter/pengalihan)`)
  }
}

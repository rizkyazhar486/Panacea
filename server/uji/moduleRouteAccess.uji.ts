// E4 batas akses: routeAccessDecisions.uji.ts hanya membaca src/index.ts. Rute yang didaftarkan di berkas lain diperiksa di sini:
// tanpa sesi semuanya harus menolak, kecuali yang sengaja publik dan tercantum di bawah. Rute baru otomatis ikut diperiksa.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serverRoot, startIsolatedServer } from './support/isolatedServer.ts'

/** Sengaja publik: tanpa data akun atau pasien. Menambah baris di sini adalah keputusan sadar. */
const PUBLIK: readonly string[] = [
  'GET /api/genomics/compute/capabilities', // hanya daftar kemampuan layanan
  // Tinjauan manusia: identitas opsional, tanpa data pasien, ditulis tambah-saja; aturannya diuji di humanReviewHttp.uji.ts
  'GET /api/human-reviews/:taskId', 'POST /api/human-reviews', 'POST /api/human-reviews/:id/withdraw',
  'GET /api/clinical-attestations/:featureId', 'POST /api/clinical-attestations',
]

const berkas = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? berkas(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : [])
const rute: string[] = []
for (const f of berkas(join(serverRoot, 'src'))) {
  if (f.endsWith(join('src', 'index.ts'))) continue
  const isi = readFileSync(f, 'utf8')
  for (const m of isi.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*(['"`])(\/[^'"`]+)\2/g)) {
    if (m[3]!.includes('${')) for (const aksi of ['activate', 'end']) rute.push(`${m[1]!.toUpperCase()} ${m[3]!.replace(/\$\{[^}]+\}/, aksi)}`)
    else rute.push(`${m[1]!.toUpperCase()} ${m[3]}`)
  }
}
assert.equal(new Set(rute).size, rute.length, 'satu rute terdaftar dua kali')
assert.ok(rute.length >= 70, `hanya ${rute.length} rute modul terbaca`)
assert.deepEqual(PUBLIK.filter((k) => !rute.includes(k)), [], 'daftar publik menyebut rute yang tidak ada')

const terbuka = (status: Record<string, number>) => Object.entries(status).filter(([k, v]) => v !== 401 && !PUBLIK.includes(k)).map(([k]) => k)
assert.deepEqual(terbuka({ 'GET /api/bocor': 200, 'GET /api/hilang': 404 }), ['GET /api/bocor', 'GET /api/hilang'], 'kontrol negatif: rute tanpa penjaga harus ketahuan')

const s = await startIsolatedServer('rute-modul', 'pemilik@contoh.test')
try {
  const status: Record<string, number> = {}
  for (const k of rute) {
    const [m, j] = k.split(' ') as [string, string]
    status[k] = (await s.call(m, j.replace(/:[A-Za-z]+/g, 'x'), undefined, ['POST', 'PUT', 'PATCH'].includes(m) ? {} : undefined)).status
  }
  assert.deepEqual(terbuka(status), [], 'rute modul harus menolak pemanggil tanpa sesi')
  console.log(`moduleRouteAccess: ${rute.length} rute modul, ${rute.length - PUBLIK.length} menolak tanpa sesi, ${PUBLIK.length} sengaja publik; lulus`)
} finally { await s.stop() }

// Ganti dokter saat sinyal lambat: server mencap tanda tangan dari sesi pengirim, jadi tulisan dokter A yang masih menunggu
// giliran tidak boleh berangkat dengan token dokter B. Diuji lewat StoreProvider dan api.ts yang asli; hanya fetch yang palsu.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'esbuild'

const simpan = new Map<string, string>()
// Browser sungguhan selalu punya sessionStorage; tanpa itu brankas data per akun (#3559) menolak pergantian akun.
for (const [nama, m] of [['localStorage', simpan], ['sessionStorage', new Map<string, string>()]] as const) Object.defineProperty(globalThis, nama, { configurable: true, value: {
  getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)),
  removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size },
} })
// Ganti pemilik data juga mengosongkan sessionStorage (#3559); tanpa tiruan ini toko menolak akun kedua.
const sesiTab = new Map<string, string>()
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (k: string) => sesiTab.get(k) ?? null, setItem: (k: string, v: string) => void sesiTab.set(k, String(v)),
  removeItem: (k: string) => void sesiTab.delete(k), key: (i: number) => [...sesiTab.keys()][i] ?? null, get length() { return sesiTab.size },
} })
const out = await build({
  stdin: { contents: "export { StoreProvider, useStore, kurasSinkronKlinis } from './src/lib/store.tsx'; export { kirimCatatanTertahan, dataServerPenulis } from './src/components/clinical/CatatanTertahan.tsx'; export { setAuthToken } from './src/lib/api.ts'; export { akhiriSesiRs } from './src/lib/governance/penjagaPenyimpananRs.ts'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'],
  define: { 'import.meta.env': '{"VITE_API_URL":"http://127.0.0.1:1"}' }, loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty' }, logLevel: 'silent',
})
mkdirSync('node_modules/.cache', { recursive: true })
writeFileSync('node_modules/.cache/antrean-klinis-ganti-dokter.uji.mjs', out.outputFiles[0].text)
const { StoreProvider, useStore, kurasSinkronKlinis, kirimCatatanTertahan, dataServerPenulis, setAuthToken, akhiriSesiRs } = await import(pathToFileURL(resolve('node_modules/.cache/antrean-klinis-ganti-dokter.uji.mjs')).href)

const SESI = 'panaceamed.session.v1'
const jeda = () => new Promise((r) => setTimeout(r, 10))
const keluar = () => { simpan.delete(SESI); setAuthToken(null) }
/** Token datang lebih dulu dari server; sesi baru dicatat saat aplikasi menerima akunnya (urutan yang sama dengan Login.tsx). */
const terimaToken = (id: string, ke = 1) => setAuthToken(`token-${id}-${ke}`)
const masuk = (id: string, ke = 1) => {
  terimaToken(id, ke)
  simpan.set(SESI, JSON.stringify({ loginAt: Date.now(), account: { id, email: `${id}@example.com`, name: id, role: 'dokter', patientId: 'p1' } }))
  let toko: any
  renderToStaticMarkup(createElement(StoreProvider, null, createElement(() => { toko = useStore(); return null })))
  return toko
}
let tiba: string[] = []
let tahan: (() => void) | null = null
let lambat = false
let principalOverride: string | null = null
globalThis.fetch = (async (_url: string, init: { body: string; headers: { authorization?: string } }) => {
  if (_url.endsWith('/api/auth/me')) {
    const id = principalOverride ?? init.headers.authorization?.match(/^Bearer token-(.+)-\d+$/)?.[1]
    return new Response(JSON.stringify({ user: { id, email: `${id}@example.test`, name: 'Synthetic', role: 'dokter' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  if (_url.endsWith('/api/clinical')) return new Response(JSON.stringify({ patients: [], records: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
  const isi = JSON.parse(init.body)
  const catat = () => void tiba.push(`${isi.vital?.id ?? isi.record?.assessment} <= ${init.headers.authorization}`)
  if (lambat) { lambat = false; await new Promise<void>((r) => { tahan = r }) }
  catat()
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
}) as unknown as typeof fetch
const antre = () => (JSON.parse(simpan.get('pmd_antrean_klinis_v1') ?? '[]') as { jenis: string; patientId: string; akun: string }[]).map((o) => `${o.jenis}:${o.patientId}:${o.akun}`)
const mulai = () => { tiba = []; tahan = null; lambat = false; principalOverride = null; simpan.clear() }
const rekam = (patientId: string, assessment: string) => ({ patientId, assessment, status: 'signed' })
const denganToken = (id: string) => tiba.filter((t) => t.includes(`Bearer token-${id}`))

// Pasangan positif: tanpa pergantian dokter, kedua tulisan tiba berurutan.
{ mulai(); const a = masuk('dokter-a')
  a.addVital('p1', { id: 'v1' }); a.saveRecord(rekam('p2', 'catatan-a')); await jeda()
  assert.deepEqual(tiba, ['v1 <= Bearer token-dokter-a-1', 'catatan-a <= Bearer token-dokter-a-1']); assert.deepEqual(antre(), []) }

// Dokter A menyimpan dua kali, simpanan pertama masih di jalan, lalu dokter B masuk.
{ mulai(); const a = masuk('dokter-a'); lambat = true
  a.addVital('p1', { id: 'v1' }); a.saveRecord(rekam('p2', 'catatan-a')); await jeda()
  assert.ok(tahan, 'simpanan pertama seharusnya masih di jalan')
  keluar(); const b = masuk('dokter-b'); tahan!(); await jeda()
  assert.deepEqual(denganToken('dokter-b'), [], 'tulisan dokter A berangkat dengan sesi dokter B')
  assert.deepEqual(antre(), ['vital:p1:dokter-a', 'record:p2:dokter-a'], 'tulisan dokter A hilang')
  // Tulisan dokter B tidak ikut tertahan, dan tidak membawa tulisan dokter A.
  b.saveRecord(rekam('p3', 'catatan-b')); await jeda()
  assert.deepEqual(denganToken('dokter-b'), ['catatan-b <= Bearer token-dokter-b-1'])
  // Dokter A masuk lagi: catatannya terkirim atas namanya sendiri.
  keluar(); masuk('dokter-a', 2); await kurasSinkronKlinis('dokter-a')
  assert.ok(tiba.includes('catatan-a <= Bearer token-dokter-a-2'), 'catatan dokter A tidak terkirim setelah ia masuk lagi')
  assert.deepEqual(antre(), []) }

// Layar dokter A yang terlambat selesai (mis. menunggu AI) menyimpan setelah dokter B masuk, atau saat token B sudah ada
// tetapi akunnya belum tercatat: tulisan menunggu dokter A.
for (const siapa of ['sudah masuk', 'sedang masuk']) {
  mulai(); const a = masuk('dokter-a'); keluar()
  if (siapa === 'sudah masuk') masuk('dokter-b'); else terimaToken('dokter-b')
  a.saveRecord(rekam('p2', 'terlambat')); await jeda()
  assert.deepEqual(tiba, [], `dokter B ${siapa}: tulisan dokter A berangkat dengan sesinya`)
  assert.deepEqual(antre(), ['record:p2:dokter-a'], `dokter B ${siapa}: tulisan dokter A hilang`)
}

// Tulisan tanpa penulis terverifikasi (antrean versi lama): dokter mana pun yang masuk tidak mengirimnya, dan isinya tetap ada.
{ mulai(); simpan.set('pmd_antrean_klinis_v1', JSON.stringify([{ opId: 'lama', jenis: 'record', patientId: 'p2', payload: rekam('p2', 'tanpa-penulis'), dibuat: 'x' }]))
  for (const id of ['dokter-a', 'dokter-b']) { const d = masuk(id); await kurasSinkronKlinis(id); d.saveRecord(rekam('p3', `catatan-${id}`)); await jeda(); keluar() }
  assert.deepEqual(tiba, ['catatan-dokter-a <= Bearer token-dokter-a-1', 'catatan-dokter-b <= Bearer token-dokter-b-1'], 'tulisan tanpa penulis berangkat')
  assert.deepEqual(antre(), ['record:p2:undefined'], 'tulisan tanpa penulis hilang') }

// Mode RS: sesi dokter A berakhir saat simpanannya masih di jalan. Isinya hanya di memori dan sudah dikosongkan, jadi sisanya
// tidak berangkat dengan sesi dokter B, tidak menimpa antrean dokter B, dan tidak masuk lagi ke antrean.
{ mulai(); const a = masuk('dokter-a'); lambat = true
  a.addVital('p1', { id: 'v1' }); a.saveRecord(rekam('p2', 'catatan-a')); await jeda()
  assert.ok(tahan, 'RS: simpanan pertama seharusnya masih di jalan')
  keluar(); akhiriSesiRs(); simpan.clear(); const b = masuk('dokter-b')
  b.saveRecord(rekam('p3', 'catatan-b')); tahan!(); await jeda()
  assert.deepEqual(denganToken('dokter-b'), ['catatan-b <= Bearer token-dokter-b-1'], 'RS: tulisan dokter A berangkat dengan sesi dokter B')
  assert.deepEqual(antre(), [], 'RS: tulisan dokter A masuk antrean dokter B') }

// A server principal that is different from the remembered account cannot receive a clinical write.
{ mulai(); const a = masuk('dokter-a'); principalOverride = 'other-synthetic'; a.saveRecord(rekam('p2','pending')); await jeda()
  assert.deepEqual(tiba, []); assert.deepEqual(antre(), ['record:p2:dokter-a'])
  principalOverride = null; await kurasSinkronKlinis('dokter-a'); assert.equal(tiba.length, 1); assert.deepEqual(antre(), []) }

// Catatan dokter A dari sebelum aplikasi dibuka ulang: dokter B (sesi sendiri, atau server melihat akun lain) tidak bisa membukanya
// atau mengirimnya dari perangkat yang sama; dokter A mengirimnya dengan sesinya sendiri.
{ mulai(); const tertahan = JSON.stringify([{ opId: 'lama-a', jenis: 'record', patientId: 'p2', payload: rekam('p2', 'tertahan-a'), dibuat: 'x', akun: 'dokter-a', runtime: 'halaman-lama' }])
  simpan.set('pmd_antrean_klinis_v1', tertahan)
  masuk('dokter-b'); assert.equal(await kirimCatatanTertahan('dokter-b', 'lama-a'), 'tidak-ada')
  // Layar dokter A yang masih terbuka saat dokter B sudah masuk.
  assert.equal(await kirimCatatanTertahan('dokter-a', 'lama-a'), 'diantre'); await assert.rejects(dataServerPenulis('dokter-a'), 'isi terbuka tanpa sesi penulisnya')
  keluar(); masuk('dokter-a', 2); principalOverride = 'dokter-b'
  await assert.rejects(dataServerPenulis('dokter-a'), 'isi terbuka padahal server melihat akun lain'); assert.equal(await kirimCatatanTertahan('dokter-a', 'lama-a'), 'diantre')
  assert.deepEqual(tiba, []); assert.equal(simpan.get('pmd_antrean_klinis_v1'), tertahan, 'catatan tertahan berubah')
  principalOverride = null; await kurasSinkronKlinis('dokter-a'); assert.deepEqual(tiba, [], 'catatan lama berangkat tanpa dibaca penulisnya')
  await dataServerPenulis('dokter-a'); assert.equal(await kirimCatatanTertahan('dokter-a', 'lama-a'), 'terkirim')
  assert.deepEqual(tiba, ['tertahan-a <= Bearer token-dokter-a-2']); assert.deepEqual(antre(), []) }

console.log('antrean-klinis-ganti-dokter: tulisan yang menunggu giliran tidak pernah berangkat dengan sesi dokter lain')
process.exit(0)

// Banner sinkron klinis dirender NYATA lewat StoreProvider: tiap akun hanya melihat tulisannya sendiri, tulisan akun lain
// hanya dihitung (tanpa id pasien), dan antrean tanpa penulis terverifikasi tetap di perangkat tanpa tombol kirim.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'esbuild'

const simpan = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => simpan.get(k) ?? null, setItem: (k: string, v: string) => void simpan.set(k, String(v)),
  removeItem: (k: string) => void simpan.delete(k), key: (i: number) => [...simpan.keys()][i] ?? null, get length() { return simpan.size },
} })
const out = await build({
  stdin: { contents: "export { StoreProvider } from './src/lib/store.tsx'; export { StatusSinkronKlinis } from './src/components/clinical/StatusSinkronKlinis.tsx'; export { antrekan } from './src/lib/antreanKlinis.ts'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'],
  define: { 'import.meta.env': '{"VITE_API_URL":"http://127.0.0.1:1"}' }, loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty' }, logLevel: 'silent',
})
mkdirSync('node_modules/.cache', { recursive: true })
writeFileSync('node_modules/.cache/status-sinkron-klinis.uji.mjs', out.outputFiles[0].text)
const { StoreProvider, StatusSinkronKlinis, antrekan } = await import(pathToFileURL(resolve('node_modules/.cache/status-sinkron-klinis.uji.mjs')).href)

const op = (opId: string, akun?: string) => ({ opId, jenis: 'record', patientId: `pasien-rahasia-7-${opId}`,  payload: { catatan: 'isi klinis' }, dibuat: 'x', akun })
function tampil(akunMasuk: string, antrean: unknown[], galat?: unknown, priorRuntime = false): string {
  simpan.clear()
  simpan.set('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: { id: akunMasuk, email: `${akunMasuk}@example.com`, name: akunMasuk, role: 'dokter', patientId: `self-u-${akunMasuk}` } }))
  if (priorRuntime) simpan.set('pmd_antrean_klinis_v1', JSON.stringify(antrean))
  else for (const item of antrean) antrekan(localStorage, item)
  if (galat) simpan.set('pmd_galat_klinis_v1', JSON.stringify(galat))
  return renderToStaticMarkup(createElement(StoreProvider, null, createElement(StatusSinkronKlinis)))
}

const milikku = tampil('dokter-a', [op('1', 'dokter-a'), op('2', 'dokter-a')])
assert.match(milikku, /2 clinical changes are saved on this device and not yet on the server/)
assert.match(milikku, />Retry now</)

const punyaLain = tampil('dokter-b', [op('1', 'dokter-a')])
assert.match(punyaLain, /1 clinical change from another account cannot be sent from this session/)
assert.doesNotMatch(punyaLain, /Retry now|I wrote/, 'dokter B dapat mengirim tulisan dokter A')
assert.doesNotMatch(punyaLain, /pasien-rahasia-7|isi klinis|dokter-a/, 'isi atau penulis tulisan akun lain bocor ke layar')

const lama = tampil('dokter-a', [op('1')])
assert.match(lama, /1 clinical change on this device has no verified author\. It stays on this device and will not be sent/)
assert.doesNotMatch(lama, /Retry now|I wrote|, send</, 'tulisan tanpa penulis terverifikasi dapat dikirim')

const galatMilikku = tampil('dokter-a', [], { pesan: 'record for pasien-rahasia-7: HTTP 403', waktu: 'x', akun: 'dokter-a' })
assert.match(galatMilikku, /A previous clinical change requires review/)
assert.doesNotMatch(galatMilikku, /pasien-rahasia-7|record for/, 'legacy error details must not render')
const review = tampil('dokter-a', [{ ...op('1', 'dokter-a'), reviewRequired: true }])
assert.match(review, /1 clinical change you wrote has not reached the server and will not be sent automatically/)
assert.doesNotMatch(review, /Retry now/, 'review-only record must not be sent automatically')
const prior = tampil('dokter-a', [op('older', 'dokter-a')], undefined, true)
assert.match(prior, /you wrote has not reached the server/); assert.doesNotMatch(prior, /Retry now/)
// Penulisnya mendapat jalan untuk membaca; isinya baru tampil setelah server memastikan sesinya, dan belum ada tombol kirim.
assert.match(prior, />Read held notes</); assert.doesNotMatch(prior, /isi klinis|pasien-rahasia-7|send it</, 'isi tampil atau dapat dikirim sebelum penulisnya diverifikasi server')
const priorLain = tampil('dokter-b', [op('older', 'dokter-a')], undefined, true)
assert.match(priorLain, /1 clinical change from another account/); assert.doesNotMatch(priorLain, /Read held notes|send it|isi klinis|pasien-rahasia-7/, 'dokter B mendapat jalan ke catatan dokter A')
const priorTanpa = tampil('dokter-a', [op('older')], undefined, true)
assert.match(priorTanpa, /no verified author/); assert.doesNotMatch(priorTanpa, /Read held notes|send it/, 'catatan tanpa penulis dapat dikirim')

assert.equal(tampil('dokter-b', [], { pesan: 'record for pasien-rahasia-7: HTTP 403', waktu: 'x', akun: 'dokter-a' }), '', 'penolakan milik dokter A tampil pada dokter B')
assert.equal(tampil('dokter-a', []), '', 'banner memakan tempat saat tidak ada yang tertunda')

console.log('status-sinkron-klinis: tulisan sendiri dapat dikirim ulang, akun lain hanya dihitung, tanpa penulis terverifikasi dikarantina')
process.exit(0)

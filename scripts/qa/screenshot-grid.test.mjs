import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gridDari, bandingkanGrid, bandingkanSemua, tangkapDenganUlang, bacaDiagnostik, barisDiagnostik, SHOT_TIMEOUT_MS, SHOT_MAKS_PERCOBAAN, KOLOM, BARIS, TOL_SEL, MAKS_SEL_MENYIMPANG, TOL_RATA } from './screenshot-grid.mjs'

const rata = (w, h, v) => { const a = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < a.length; i += 4) { a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255 } return a }
const grid = (v) => new Array(KOLOM * BARIS).fill(v)

test('grid_dari_gambar_rata_bernilai_sama', () => {
  assert.deepEqual(gridDari(rata(80, 120, 100), 80, 120), grid(100))
})
test('grid_menolak_ukuran_tak_cocok_dan_terlalu_kecil', () => {
  assert.equal(gridDari(rata(80, 120, 100), 80, 119), null)
  assert.equal(gridDari(rata(4, 4, 1), 4, 4), null)
  assert.equal(gridDari(null, 80, 120), null)
  assert.equal(gridDari(rata(80, 120, 0), 80.5, 120), null)
})
test('grid_membedakan_separuh_atas_dan_bawah', () => {
  const a = rata(80, 120, 0); for (let i = 80 * 60 * 4; i < a.length; i += 4) { a[i] = a[i + 1] = a[i + 2] = 255 }
  const g = gridDari(a, 80, 120)
  assert.equal(g[0], 0); assert.equal(g[g.length - 1], 255)
})
test('lulus_untuk_grid_identik_dan_derau_kecil', () => {
  assert.deepEqual(bandingkanGrid(grid(100), grid(100)), [])
  assert.deepEqual(bandingkanGrid(grid(110), grid(100)), [])
})
test('menolak_layar_kosong_vs_halaman_berisi', () => {
  const g = bandingkanGrid(grid(255), grid(30))
  assert.equal(g.length, 2); assert.match(g[0], /sel menyimpang/); assert.match(g[1], /rata-rata/)
})
test('batas_sel_menyimpang_tepat_dan_satu_di_atas', () => {
  const base = grid(100)
  const ukur = (n) => grid(100).map((v, i) => (i < n ? v + TOL_SEL + 1 : v))
  assert.deepEqual(bandingkanGrid(ukur(MAKS_SEL_MENYIMPANG), base), [])
  assert.match(bandingkanGrid(ukur(MAKS_SEL_MENYIMPANG + 1), base)[0], /sel menyimpang/)
})
test('batas_selisih_rata_tepat_dan_di_atas', () => {
  const base = grid(100)
  assert.deepEqual(bandingkanGrid(grid(100 + TOL_RATA), base), [])
  assert.match(bandingkanGrid(grid(100 + TOL_RATA + 1), base).join(), /rata-rata/)
})
test('fail_closed_untuk_grid_tak_sahih', () => {
  assert.match(bandingkanGrid(grid(1), null)[0], /baseline/)
  assert.match(bandingkanGrid(grid(1), [1, 2])[0], /baseline/)
  assert.match(bandingkanGrid([...grid(1).slice(1), NaN], grid(1))[0], /terukur/)
  assert.match(bandingkanGrid(grid(300), grid(1))[0], /terukur/)
})
test('semua_menolak_baseline_kosong_kunci_hilang_dan_kunci_baru', () => {
  assert.match(bandingkanSemua({ a: grid(1) }, null)[0], /fail-closed/)
  assert.match(bandingkanSemua({ a: grid(1) }, { grid: {} })[0], /fail-closed/)
  assert.deepEqual(bandingkanSemua({ a: grid(1) }, { grid: { a: grid(1) } }), [])
  assert.match(bandingkanSemua({}, { grid: { a: grid(1) } })[0], /a: tidak terukur/)
  assert.match(bandingkanSemua({ a: grid(1), b: grid(1) }, { grid: { a: grid(1) } })[0], /b: tidak ada di baseline/)
})
test('deterministik', () => {
  const a = rata(80, 120, 77)
  assert.deepEqual(gridDari(a, 80, 120), gridDari(a, 80, 120))
})

import { readFileSync } from 'node:fs'
test('baseline_repo_berbentuk_sah_dan_mencakup_semua_kombinasi', () => {
  const b = JSON.parse(readFileSync(new URL('../../governance/SCREENSHOT_GRID_BASELINE.json', import.meta.url), 'utf8'))
  assert.equal(b.kolom, KOLOM); assert.equal(b.baris, BARIS)
  const kunci = Object.keys(b.grid)
  assert.equal(kunci.length, 36, '9 halaman x 2 viewport x 2 tema')
  for (const k of kunci) assert.deepEqual(bandingkanGrid(b.grid[k], b.grid[k]), [], `${k}: grid baseline harus sahih dan lulus terhadap dirinya sendiri`)
  // negatif: satu kombinasi dihapus = gerbang menolak (fail-closed), bukan diam-diam menurunkan cakupan
  const {[kunci[0]]: _, ...kurang} = b.grid
  assert.match(bandingkanSemua(b.grid, { grid: kurang }).join(), /tidak ada di baseline/)
  // negatif: layar kosong (putih) pada satu kombinasi gelap ditolak dengan nama kuncinya
  const putih = { ...b.grid, [kunci.find((k) => k.includes('|dark|'))]: grid(255) }
  assert.match(bandingkanSemua(putih, b).join(), /\|dark\|.*sel menyimpang/)
})

// --- tangkapDenganUlang: a stalled capture is retried once and reported; nothing else is retried ---
const galatWaktu = () => Object.assign(new Error('page.screenshot: Timeout 60000ms exceeded.\nCall log:\n  - taking page screenshot'), { name: 'TimeoutError' })
const halamanPalsu = (...hasil) => { const opsi = []; return { opsi, screenshot: async (o) => { opsi.push(o); const h = hasil[opsi.length - 1]; if (h instanceof Error) throw h; return h } } }

test('tangkap_berhasil_pada_percobaan_pertama_dan_memakai_batas_waktu_yang_lebih_panjang', async () => {
  const p = halamanPalsu(Buffer.from('png'))
  const r = await tangkapDenganUlang(p, 'k1', { catat: () => assert.fail('no retry expected') })
  assert.equal(r.percobaan, 1); assert.equal(p.opsi.length, 1); assert.deepEqual(p.opsi[0], { timeout: SHOT_TIMEOUT_MS })
  assert.ok(SHOT_TIMEOUT_MS > 30000, 'budget must exceed the 30 s Playwright default')
})
test('tangkap_mengulang_satu_kali_setelah_TimeoutError_dan_mencatat_rutenya', async () => {
  const log = []
  const p = halamanPalsu(galatWaktu(), Buffer.from('png'))
  const r = await tangkapDenganUlang(p, 'mobile|dark|#/profile', { catat: (m) => log.push(m) })
  assert.equal(r.percobaan, 2); assert.equal(p.opsi.length, 2)
  assert.equal(log.length, 1); assert.match(log[0], /mobile\|dark\|#\/profile.*percobaan 1\/2/)
})
test('tangkap_gagal_dengan_nama_rute_setelah_batas_percobaan_habis', async () => {
  const p = halamanPalsu(galatWaktu(), galatWaktu(), Buffer.from('never reached'))
  await assert.rejects(() => tangkapDenganUlang(p, 'desktop|light|#/fitness-hub', { catat: () => {} }), /desktop\|light\|#\/fitness-hub.*percobaan 2\/2.*Timeout/)
  assert.equal(p.opsi.length, SHOT_MAKS_PERCOBAAN, 'must stop at the attempt limit, not retry forever')
})
test('tangkap_tidak_mengulang_galat_selain_TimeoutError', async () => {
  const p = halamanPalsu(new Error('Target page, context or browser has been closed'), Buffer.from('never'))
  await assert.rejects(() => tangkapDenganUlang(p, 'k', { catat: () => assert.fail('must not log a retry') }), /percobaan 1\/2.*closed/)
  assert.equal(p.opsi.length, 1)
})
test('tangkap_dengan_batas_satu_percobaan_tidak_mengulang_sama_sekali', async () => {
  const p = halamanPalsu(galatWaktu(), Buffer.from('never'))
  await assert.rejects(() => tangkapDenganUlang(p, 'k', { percobaan: 1, catat: () => {} }), /percobaan 1\/1/)
  assert.equal(p.opsi.length, 1)
})

// --- diagnostics: counts only, and never able to fail or hang the gate ---
test('diagnostik_dibaca_dan_diformat_tanpa_isi_halaman', async () => {
  const d = { canvas: 3, node: 1204, heapMB: 87, state: 'complete' }
  const baca = await bacaDiagnostik({ evaluate: async (fn) => { assert.equal(typeof fn, 'function'); return d } })
  assert.deepEqual(baca, d)
  assert.equal(barisDiagnostik('mobile|dark|#/profile', d, 1234.6, 1), 'screenshot-regresi: mobile|dark|#/profile | canvas=3 node=1204 heapMB=87 state=complete | tangkap=1235ms percobaan=1')
  assert.match(barisDiagnostik('k', { ...d, heapMB: null }, 5, 2), /heapMB=n\/a/)
})
test('diagnostik_halaman_yang_macet_menghasilkan_null_setelah_batas_dan_tidak_menggantung', async () => {
  const mulai = Date.now()
  const hasil = await bacaDiagnostik({ evaluate: () => new Promise(() => {}) }, 60)
  assert.equal(hasil, null); assert.ok(Date.now() - mulai < 2000, 'must return near the limit, not hang')
  assert.match(barisDiagnostik('k', null, 61000, 2), /diagnostik tak tersedia/)
})
test('diagnostik_yang_melempar_galat_tidak_menggagalkan_gerbang', async () => {
  assert.equal(await bacaDiagnostik({ evaluate: async () => { throw new Error('Target closed') } }), null)
})

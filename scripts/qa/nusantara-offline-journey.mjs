// Klinik Lapangan (/nusantara/) — perjalanan petugas di PERAMBAN seukuran HP (390x844) terhadap build + API nyata.
// Identitas dan rekam seluruhnya sintetis; server memakai berkas data sementara.
//
// Yang dibuktikan: siap offline setelah sekali dibuka, daftar pasien + kunjungan tanpa jaringan, muat ulang tanpa jaringan,
// isi terenkripsi di IndexedDB, sinkron otomatis saat jaringan kembali, koreksi selama unggahan berjalan, unggahan terputus,
// pemisahan akun, dan catatan yang belum disimpan bertahan setelah kunci otomatis.
// Batas: Chromium di CI dengan jaringan yang diputus oleh uji, BUKAN HP fisik, iOS Safari, atau validasi klinis.
//
// Jalankan: server dev-login di :18790, `vite preview` di :5190, lalu
//   QA_URL=http://localhost:5190/ QA_DIR=./nusantara-evidence node scripts/qa/nusantara-offline-journey.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = `${process.env.QA_URL || 'http://localhost:5190/'}nusantara/`
const DIR = process.env.QA_DIR || './nusantara-evidence'
const OWNER = process.env.QA_OWNER || 'owner-nusantara@example.com'
const TOKEN_KEY = 'pmd-token' // kunci sesi yang dibaca src/domains/offline-care/adapters/httpTransport.ts
const PIN = '482915' // sintetis, hanya untuk brankas sementara di CI
const PASIEN = 'Pasien Sintetis Nusantara'
const KELUHAN = 'Batuk 3 minggu (sintetis)'
mkdirSync(DIR, { recursive: true })

const results = []
/** Langkah yang gagal dicatat lalu diteruskan, supaya satu putaran CI menunjukkan semua cacat; `wajib` menghentikan. */
async function step(name, fn, { wajib = false } = {}) {
  try {
    const detail = await fn()
    results.push({ step: name, ok: true, ...(detail ? { detail } : {}) })
  } catch (e) {
    results.push({ step: name, ok: false, detail: String(e.message).split('\n').slice(0, 3).join(' | ') })
    if (wajib) throw e
  }
}
async function until(what, fn, ms = 20_000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    last = await fn()
    if (last === true) return
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`${what}: tidak tercapai dalam ${ms / 1000} detik (terakhir: ${JSON.stringify(last)})`)
}

async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const login = async (email, role) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email.split('@')[0] })).body
const owner = await login(OWNER, 'pasien')
const dokterA = await login('dokter-a-nusantara@example.com', 'dokter')
const dokterB = await login('dokter-b-nusantara@example.com', 'dokter')
for (const d of [dokterA, dokterB]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200, 'dokter sintetis terverifikasi')

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'id-ID', timezoneId: 'Asia/Jakarta', colorScheme: 'light' }
let shotNo = 0
const errors = []

async function unlock(page) {
  await page.getByLabel('PIN', { exact: true }).fill(PIN)
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('button', { name: /Kunci/ }).waitFor()
}
async function createVault(page) {
  await page.getByLabel('PIN', { exact: true }).fill(PIN)
  await page.getByLabel('Ulangi PIN').fill(PIN)
  await page.getByRole('button', { name: 'Enkripsi perangkat ini' }).click()
  await page.getByRole('button', { name: /Kunci/ }).waitFor()
}
async function registerPatient(page) {
  await page.getByRole('button', { name: '+ Pasien baru' }).click()
  await page.getByLabel('Nama lengkap').fill(PASIEN)
  await page.getByRole('radio', { name: 'Laki-laki' }).click()
  await page.getByLabel('Tahun lahir (perkiraan)').fill('1980')
  await page.getByLabel('Desa / dusun').fill('Desa Sintetis')
  await page.getByRole('button', { name: 'Simpan', exact: true }).click()
  await page.getByRole('button', { name: new RegExp(PASIEN) }).waitFor()
}
const openPatient = async (page) => {
  const head = page.getByRole('button', { name: new RegExp(PASIEN) })
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
}
const complaint = (page) => page.getByLabel('Keluhan utama')

try {
  const ctx = await browser.newContext(phone)
  await ctx.addInitScript(([k, t]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, t) }, [TOKEN_KEY, dokterA.token])
  // Jaringan unggahan: lewat, ditahan (sinyal lambat), atau jawabannya hilang setelah server menerapkan.
  const net = { mode: 'pass', hits: 0, gate: Promise.resolve() }
  await ctx.route('**/api/offline-sync/batch', async (route) => {
    net.hits++
    const mode = net.mode
    if (mode === 'hold') await net.gate
    if (mode === 'drop') { await route.fetch(); return route.abort('connectionreset') }
    return route.continue()
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e.message)))
  const shot = (name) => page.screenshot({ path: `${DIR}/${String(++shotNo).padStart(2, '0')}-${name}.png` })
  const pending = async () => Number(await page.locator('.nu-sync__stats strong').first().innerText())
  const fits = async (where) => {
    const r = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }))
    assert.ok(r.scroll <= r.width, `${where}: halaman melebar ${r.scroll}px di layar ${r.width}px`)
  }
  const save = async () => {
    await page.getByRole('button', { name: 'Simpan kunjungan' }).first().click()
    await page.getByText(/Tersimpan di perangkat/).waitFor()
  }
  const back = () => page.getByRole('button', { name: /Kembali/ }).click()
  let pid = ''
  let eid = ''
  const serverRecord = async () => ((await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body?.records ?? []).filter((r) => r.id === eid)
  const serverComplaint = async () => (await serverRecord())[0]?.anamnesis?.keluhanUtama

  await step('online: buka halaman, buat PIN, halaman siap offline', async () => {
    await page.goto(APP)
    await page.getByRole('heading', { name: 'Lindungi perangkat ini' }).waitFor()
    await fits('layar PIN')
    await shot('online-buat-pin')
    await createVault(page)
    await page.getByText(/Siap offline/).waitFor({ timeout: 30_000 })
  }, { wajib: true })

  await step('online: tautkan perangkat ke dokter A', async () => {
    await page.getByLabel('Nama perangkat').fill('Tablet Pustu QA (sintetis)')
    await page.getByRole('button', { name: 'Tautkan perangkat' }).click()
    await page.getByText(/Tertaut sebagai Tablet Pustu QA/).waitFor()
    await fits('layar utama')
    await shot('online-tertaut')
  }, { wajib: true })

  await step('offline: jaringan benar-benar putus', async () => {
    await ctx.setOffline(true)
    await page.getByText(/^Offline/).waitFor()
    const reach = await page.evaluate((u) => fetch(u, { cache: 'no-store' }).then(() => true, () => false), `${API}/api/health`)
    assert.equal(reach, false, 'API masih terjangkau')
    assert.equal(await page.evaluate(() => fetch('/build.json', { cache: 'no-store' }).then(() => true, () => false)), false, 'situs masih terjangkau')
  }, { wajib: true })

  await step('offline: daftar pasien baru', async () => { await registerPatient(page); await shot('offline-pasien') }, { wajib: true })

  await step('offline: vital yang mustahil ditolak, tidak ada yang tersimpan', async () => {
    await openPatient(page)
    await page.getByRole('button', { name: '+ Kunjungan baru' }).click()
    await complaint(page).fill(KELUHAN)
    await page.getByLabel('Suhu °C').fill('370')
    await page.getByRole('button', { name: 'Simpan kunjungan' }).first().click()
    await page.getByText(/Nilai ini tidak mungkin/).waitFor()
    assert.equal(await page.getByText(/Tersimpan di perangkat/).count(), 0)
  }, { wajib: true })

  await step('offline: simpan kunjungan SOAP', async () => {
    await page.getByLabel('Suhu °C').fill('37,9')
    await page.getByLabel('Sistolik mmHg').fill('128')
    await page.getByLabel('Diastolik mmHg').fill('82')
    await page.getByLabel('Riwayat penyakit sekarang').fill('Riwayat sintetis dari lapangan')
    await page.getByRole('button', { name: '+ Tambah masalah' }).click()
    await page.getByLabel('Masalah 1').fill('Batuk kronik (sintetis)')
    await page.getByRole('button', { name: '+ Tambah rencana' }).click()
    await page.getByRole('textbox', { name: 'Rencana 1' }).fill('Kontrol 1 minggu (sintetis)')
    await fits('formulir SOAP')
    await save()
    await shot('offline-soap-tersimpan')
    await page.screenshot({ path: `${DIR}/offline-soap-penuh.png`, fullPage: true })
    await back()
    assert.equal(await pending(), 2, 'pasien + kunjungan menunggu sinkron')
    await shot('offline-menunggu-sinkron')
  }, { wajib: true })

  await step('offline: isi klinis tidak terbaca di penyimpanan peramban', async () => {
    const dump = await page.evaluate(async () => {
      const out = []
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
        for (const s of db.objectStoreNames) {
          const rows = await new Promise((ok, no) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
          out.push(JSON.stringify(rows))
        }
        db.close()
      }
      return { text: out.join('') + JSON.stringify({ ...localStorage }), stores: out.length }
    })
    assert.ok(dump.stores > 0 && dump.text.length > 500, 'penyimpanan terbaca oleh uji')
    for (const t of [KELUHAN, PASIEN, 'Riwayat sintetis', PIN]) assert.ok(!dump.text.includes(t), `teks biasa ditemukan: ${t}`)
    return { bytes: dump.text.length }
  })

  await step('offline: muat ulang halaman, PIN salah ditolak, data tetap ada', async () => {
    await page.reload()
    await page.getByRole('heading', { name: 'Buka klinik lapangan' }).waitFor()
    await shot('offline-dimuat-ulang')
    await page.getByLabel('PIN', { exact: true }).fill('111222')
    await page.getByRole('button', { name: 'Buka', exact: true }).click()
    await page.getByText(/PIN salah.*9/).waitFor()
    await unlock(page)
    await page.getByText(/^Offline/).waitFor()
    assert.equal(await pending(), 2)
    await openPatient(page)
    await page.getByRole('button', { name: new RegExp(KELUHAN.slice(0, 14)) }).click()
    assert.equal(await complaint(page).inputValue(), KELUHAN)
    assert.equal(await page.getByLabel('Suhu °C').inputValue(), '37.9')
    await back()
  }, { wajib: true })

  await step('online lagi: tersinkron sendiri, server menerima draf yang benar', async () => {
    await ctx.setOffline(false)
    await until('antrean kosong', async () => (await pending()) === 0)
    const patients = (await call('GET', '/api/clinical', dokterA.token)).body?.patients ?? []
    pid = patients.find((p) => p.name === PASIEN)?.id ?? ''
    assert.ok(pid, 'pasien ada di server')
    const recs = (await call('GET', `/api/clinical/records/${pid}`, dokterA.token)).body.records
    assert.equal(recs.length, 1, 'satu kunjungan di server')
    eid = recs[0].id
    assert.equal(recs[0].anamnesis.keluhanUtama, KELUHAN)
    assert.match(recs[0].physicalExam.vitalsNote, /128\/82/)
    assert.equal(recs[0].plan.length, 1)
    assert.equal(recs[0].signedAt, undefined, 'tidak pernah tertanda tangan dari lapangan')
    await openPatient(page)
    await page.getByText('Tersinkron', { exact: true }).waitFor()
    await shot('online-tersinkron')
  }, { wajib: true })

  const openVisit = async () => { await openPatient(page); await page.locator('.nu-visit').first().click(); await complaint(page).waitFor() }

  await step('sinyal lambat: koreksi yang disimpan selama unggahan berjalan ikut terkirim', async () => {
    let release
    net.gate = new Promise((r) => { release = r }); net.mode = 'hold'; net.hits = 0
    try {
      await openVisit()
      await complaint(page).fill('Koreksi pertama (sintetis)')
      await save()
      await until('unggahan pertama tertahan', async () => net.hits > 0)
      await complaint(page).fill('Koreksi kedua (sintetis)')
      await page.getByRole('button', { name: 'Simpan kunjungan' }).first().click()
      await page.waitForTimeout(1000)
    } finally { net.mode = 'pass'; release() }
    await until('server memegang koreksi kedua', async () => { const v = await serverComplaint(); return v === 'Koreksi kedua (sintetis)' || v }, 15_000)
    await until('antrean kosong', async () => (await pending()) === 0)
  })

  await step('unggahan terputus: satu tekan Sinkronkan mengirim ulang tanpa duplikat', async () => {
    if (await page.getByRole('button', { name: /Kembali/ }).count()) await back()
    await until('tombol siap', async () => page.getByRole('button', { name: 'Sinkronkan' }).isEnabled())
    net.mode = 'drop'; net.hits = 0
    await openVisit()
    await complaint(page).fill('Setelah unggahan terputus (sintetis)')
    await save()
    await until('unggahan terputus', async () => net.hits > 0)
    await until('putaran selesai', async () => page.getByRole('button', { name: 'Sinkronkan' }).isEnabled())
    await shot('unggahan-terputus')
    net.mode = 'pass'
    await page.getByRole('button', { name: 'Sinkronkan' }).click()
    await until('antrean kosong setelah satu tekan', async () => (await pending()) === 0, 15_000)
    assert.equal(await serverComplaint(), 'Setelah unggahan terputus (sintetis)')
    assert.equal((await serverRecord()).length, 1, 'tidak ada duplikat')
  })

  await step('pemisahan akun: dokter B di peramban yang sama tidak mengirim, menghapus, atau membaca milik dokter A', async () => {
    net.mode = 'pass'
    if (await page.getByRole('button', { name: /Kembali/ }).count()) await back()
    const before = await serverComplaint()
    await ctx.setOffline(true)
    await page.getByText(/^Offline/).waitFor()
    await openVisit()
    await complaint(page).fill('Perubahan milik dokter A (sintetis)')
    await save()
    await back()
    await page.evaluate(([k, t]) => localStorage.setItem(k, t), [TOKEN_KEY, dokterB.token])
    await ctx.setOffline(false)
    await page.getByText(/Perangkat ini milik akun lain/).waitFor()
    await shot('akun-lain-ditolak')
    assert.ok((await pending()) >= 1, 'antrean dokter A tetap menunggu')
    assert.equal(await serverComplaint(), before, 'server tidak berubah')
    assert.equal((await call('GET', `/api/clinical/records/${pid}`, dokterB.token)).status, 403, 'dokter B ditolak membaca rekam')
    assert.equal((await call('GET', `/api/offline-sync/snapshot/${pid}`, dokterB.token)).status, 403, 'dokter B ditolak mengunduh rekam')
    await page.evaluate(([k, t]) => localStorage.setItem(k, t), [TOKEN_KEY, dokterA.token])
    await page.getByRole('button', { name: 'Sinkronkan' }).click()
    await until('terkirim setelah dokter A kembali', async () => (await serverComplaint()) === 'Perubahan milik dokter A (sintetis)')
  })

  await step('kunci saat kunjungan terbuka: isi kunjungan tidak menjadi kosong setelah dibuka', async () => {
    if (await page.getByRole('button', { name: /Kembali/ }).count()) await back()
    await openVisit()
    await page.getByRole('button', { name: /Kunci/ }).click()
    await unlock(page)
    await page.waitForTimeout(500)
    if (!(await complaint(page).count())) await openVisit()
    assert.equal(await complaint(page).inputValue(), 'Perubahan milik dokter A (sintetis)')
    await back()
  })
  await ctx.close()

  // Jam palsu di konteks terpisah: memajukan waktu tidak boleh menyentuh jeda antrean pada langkah di atas.
  await step('catatan belum disimpan bertahan setelah kunci otomatis 5 menit', async () => {
    const c2 = await browser.newContext(phone)
    const p2 = await c2.newPage()
    p2.on('pageerror', (e) => errors.push(String(e.message)))
    try {
      await p2.clock.install()
      await p2.goto(APP)
      await createVault(p2)
      await registerPatient(p2)
      await openPatient(p2)
      await p2.getByRole('button', { name: '+ Kunjungan baru' }).click()
      await complaint(p2).fill('Belum disimpan (sintetis)')
      await p2.getByLabel('Nadi /menit').fill('96')
      await p2.waitForTimeout(1500)
      await p2.clock.fastForward(5 * 60_000 + 5_000)
      await p2.getByRole('heading', { name: 'Buka klinik lapangan' }).waitFor()
      await unlock(p2)
      await complaint(p2).waitFor({ timeout: 5000 })
      await p2.screenshot({ path: `${DIR}/${String(++shotNo).padStart(2, '0')}-setelah-kunci-otomatis.png` })
      assert.equal(await complaint(p2).inputValue(), 'Belum disimpan (sintetis)')
      assert.equal(await p2.getByLabel('Nadi /menit').inputValue(), '96')
    } finally { await c2.close() }
  })

  await step('tanpa galat halaman tak tertangani', async () => { assert.deepEqual(errors, []) })
} finally {
  await browser.close()
  writeFileSync(`${DIR}/hasil.json`, JSON.stringify({ at: new Date().toISOString(), app: APP, viewport: '390x844', limits: ['Chromium di CI, bukan HP fisik atau iOS Safari', 'Jaringan diputus oleh uji', 'Data sintetis, bukan validasi klinis'], results }, null, 2))
  console.log(results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.step}${r.detail ? ` ${JSON.stringify(r.detail)}` : ''}`).join('\n'))
}
if (results.some((r) => !r.ok)) process.exit(1)

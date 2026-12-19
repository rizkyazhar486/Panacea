// Invictus Athletica — perjalanan pelari di PERAMBAN terhadap aplikasi + API NYATA (identitas sintetis).
//
// Yang dibuktikan (390x844, geolokasi Chromium yang disetel uji):
//   1. Mulai lari GPS, jarak bertambah dari fix yang diterima.
//   2. Jeda: perpindahan 300 m selama jeda TIDAK menambah jarak; lanjut, lap, selesai & simpan.
//   3. GPX yang diunduh berisi titik rute dan segmen terpisah setelah jeda.
//   4. Reload di tengah rekaman menampilkan "Continue recording", dan rekaman bisa dilanjutkan.
//   5. Tab Pace 4 membaca lari tadi tanpa teks rusak (NaN/undefined).
//   6. Tidak ada galat halaman tak tertangani.
// Batas yang dicatat: GPS di sini disetel uji (bukan satelit), dan HR tidak diuji karena browser tidak punya sensornya.
//
// Jalankan seperti user-journey-e2e.mjs (server dev-login + vite preview), lalu:
//   QA_URL=http://localhost:5190/ node scripts/qa/athletica-gps-journey.mjs
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OUT = process.env.QA_OUT || './athletica-gps-journey-evidence.json'
const SESSION_KEY = 'panaceamed.session.v1'
const TOKEN_KEY = 'pmd-token'
const M_PER_DEG = 111_195
const BASE = { lat: -6.2186, lng: 106.8023 } // sekitar GBK, Jakarta (sintetis)

const results = []
async function step(name, fn) {
  try { const detail = await fn(); results.push({ step: name, ok: true, ...(detail ? { detail } : {}) }) } catch (e) { results.push({ step: name, ok: false, detail: String(e.message).split('\n')[0] }); throw e }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const login = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'pelari-athletica@example.com', role: 'pasien', name: 'Pelari Athletica' }) }).then((r) => r.json())
assert.ok(login?.token, 'dev-login pelari gagal')

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
let failed = null
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: BASE.lat, longitude: BASE.lng, accuracy: 5 }, acceptDownloads: true })
  await ctx.addInitScript(([s, t, k1, k2]) => {
    localStorage.setItem(k1, s); localStorage.setItem(k2, t)
    localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
  }, [JSON.stringify({ loginAt: Date.now(), account: { id: login.user?.id, email: 'pelari-athletica@example.com', name: 'Pelari Athletica', role: 'pasien', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), login.token, SESSION_KEY, TOKEN_KEY])
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message)))

  let northM = 0
  /** Geser ke utara sejauh `m` per langkah, `n` langkah, tiap `ms`. 2,5 m / 250 ms = 10 m/s, di bawah batas lompatan lari (12 m/s). */
  const move = async (n, m = 2.5, ms = 250) => {
    for (let i = 0; i < n; i++) {
      northM += m
      await ctx.setGeolocation({ latitude: BASE.lat + northM / M_PER_DEG, longitude: BASE.lng, accuracy: 5 })
      await sleep(ms)
    }
  }
  const distance = async () => Number(await page.getByTestId('gps-distance-km').getAttribute('data-value'))
  const phase = async () => page.getByTestId('gps-phase').getAttribute('data-phase')

  await step('membuka perekam GPS di /latihan?t=gps', async () => {
    await page.goto(`${APP}#/latihan?t=gps`)
    await page.getByRole('button', { name: /^Start .*Run$/ }).waitFor({ timeout: 60000 })
  })

  await step('mulai lari: jarak bertambah dari fix yang diterima', async () => {
    await page.getByRole('button', { name: /^Start .*Run$/ }).click()
    await move(200)
    const d = await distance()
    assert.equal(await phase(), 'recording')
    assert.ok(d >= 0.3 && d <= 0.55, `jarak ${d} km setelah ~500 m sintetis`)
    return { km: d }
  })

  let beforePause = 0
  await step('jeda: perpindahan 300 m selama jeda tidak dihitung', async () => {
    await page.getByRole('button', { name: 'Pause' }).click()
    assert.equal(await phase(), 'paused')
    beforePause = await distance()
    await move(30, 10, 100) // 300 m "jalan kaki" saat jeda
    assert.equal(await distance(), beforePause)
    return { km: beforePause }
  })

  await step('lanjut + lap: jangkar baru, tanpa lompatan 300 m', async () => {
    await page.getByRole('button', { name: 'Resume' }).click()
    await move(120)
    const d = await distance()
    assert.ok(d - beforePause >= 0.15 && d - beforePause <= 0.33, `tambahan ${(d - beforePause).toFixed(3)} km setelah lanjut (300 m jeda tidak boleh ikut)`)
    await page.getByRole('button', { name: 'Lap' }).click()
    await page.getByText('Laps · Manual').waitFor({ timeout: 5000 })
    return { km: d }
  })

  await step('selesai & simpan, lalu unduh GPX dengan dua segmen', async () => {
    await page.getByRole('button', { name: 'Finish & save' }).click()
    await page.getByText('Saved from accepted device GPS fixes').waitFor({ timeout: 10000 })
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download GPX' }).click()])
    const gpx = readFileSync(await dl.path(), 'utf8')
    const pts = (gpx.match(/<trkpt /g) ?? []).length
    const segs = (gpx.match(/<trkseg>/g) ?? []).length
    assert.ok(gpx.startsWith('<?xml') && gpx.includes('<gpx version="1.1"'), 'bukan GPX 1.1')
    assert.ok(pts >= 250, `titik rute ${pts}`)
    assert.equal(segs, 2, 'jeda harus memisahkan segmen')
    return { trkpt: pts, trkseg: segs, file: dl.suggestedFilename() }
  })

  await step('kartu berbagi hanya terbuka saat diminta dan bisa dibuka lagi', async () => {
    assert.equal(await page.getByRole('button', { name: 'Close' }).count(), 0, 'kartu berbagi terbuka sendiri')
    await page.getByRole('button', { name: 'Share card' }).click()
    await page.getByText('Include privacy-trimmed route').waitFor({ timeout: 5000 })
    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Share card' }).waitFor({ timeout: 5000 })
    return { reopenable: true }
  })

  await step('reload di tengah rekaman: rekaman bisa dilanjutkan', async () => {
    await page.getByRole('button', { name: 'New activity' }).click()
    await page.getByRole('button', { name: /^Start .*Run$/ }).click()
    await move(60)
    await sleep(3500) // lewati jeda simpan 3 detik
    await move(4)
    await page.reload()
    await page.getByText(/Unfinished run recording found/).waitFor({ timeout: 60000 })
    await page.getByRole('button', { name: 'Continue recording' }).click()
    assert.equal(await phase(), 'recording')
    const before = await distance()
    assert.ok(before > 0.05, `jarak sebelum reload hilang: ${before}`)
    await move(40)
    assert.ok((await distance()) > before, 'rekaman tidak bertambah setelah dilanjutkan')
    await page.getByRole('button', { name: 'Finish & save' }).click()
    await page.getByText('Saved from accepted device GPS fixes').waitFor({ timeout: 10000 })
  })

  await step('Pace 4 membaca lari tadi tanpa teks rusak', async () => {
    await page.goto(`${APP}#/latihan?t=pace4`)
    await page.getByRole('button', { name: '5 km' }).waitFor({ timeout: 60000 })
    await page.getByRole('button', { name: '5 km' }).click()
    await page.getByText(/Last outdoor run/).waitFor({ timeout: 10000 })
    await page.getByText('Stop running and get medical help').waitFor({ timeout: 5000 })
    const text = await page.evaluate(() => document.body.innerText)
    const bad = ['NaN', 'undefined', '[object Object]'].filter((x) => text.includes(x))
    assert.deepEqual(bad, [])
  })

  await step('Pace 4 mobile coverage, gaps and recovery controls', async () => {
    const panel = page.locator('section').filter({has:page.getByRole('heading',{name:'Next easy session'})}).last()
    await panel.getByText(/Heart rate recorded in 0\//).waitFor({timeout:10000})
    await panel.getByText(/Server delivery unverified/).waitFor()
    const recorder = panel.getByRole('link',{name:'Open GPS recorder'})
    await recorder.waitFor()
    await panel.getByRole('radio',{name:/Chest pressure/}).check()
    await panel.getByText(/Seek urgent medical help/).waitFor()
    assert.equal(await recorder.count(),0)
    await panel.getByRole('radio',{name:/Fatigued/}).check()
    await panel.getByText(/Recovery day/).waitFor()
    assert.equal(await recorder.count(),0)
    await panel.getByText('Coverage from start to finish').click()
    await panel.getByText(/Missing minutes from start · 1/).waitFor()
    await panel.getByText(/Pace basis · GPS moving time/).click()
    await panel.getByText(/Last server sync · Unknown/).waitFor()
    await panel.getByText(/Block 1 · 0\//).waitFor()
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'monitor overflows on mobile')
  })

  await step('tanpa galat halaman tak tertangani', async () => { assert.deepEqual(errors, []) })
  await ctx.close()
} catch (e) {
  failed = e
} finally {
  await browser.close()
  writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), app: APP, viewport: '390x844', limits: ['GPS positions are emulated by the test, not satellites', 'Heart rate is not covered: browsers have no HR sensor'], results }, null, 2))
}
console.log(results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.step}${r.detail ? ` ${JSON.stringify(r.detail)}` : ''}`).join('\n'))
if (failed) { console.error(failed); process.exit(1) }

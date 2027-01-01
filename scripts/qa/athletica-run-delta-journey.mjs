// Invictus Athletica — Personal Run Review in a REAL browser against the REAL app + API (synthetic identities).
//
// Path under test: Health Auto Export webhook (the supported Apple Health import) → server store →
// app pull → Pace 4 tab → "Perubahan sejak lari sebelumnya" panel.
//   1. Two comparable synthetic runs: the panel hides the delta until the user confirms conditions,
//      then shows pace 12 dtk/km faster and HR 3 bpm lower (known inputs).
//   2. Reload: the imported runs and the panel are still there.
//   3. A newer 7 km run against a 5.2 km run (gap over 10%): the panel refuses to compare.
//   4. Access control: account B gets none of A's workouts from the API, and on the same device
//      B's Pace 4 tab shows no comparison.
//   5. Mobile (390x844) and desktop (1280x800) screenshots; no unhandled page errors.
// Every run here is a FIXTURE: synthetic, posted through the webhook. Nothing is a live device sync.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OUT = process.env.QA_OUT || './athletica-run-delta-evidence.json'
const SHOTS = process.env.QA_SHOTS || './athletica-run-delta-shots'
const SESSION_KEY = 'panaceamed.session.v1'
const TOKEN_KEY = 'pmd-token'
mkdirSync(SHOTS, { recursive: true })

const results = []
async function step(name, fn) {
  try { const detail = await fn(); results.push({ step: name, ok: true, ...(detail ? { detail } : {}) }) } catch (e) { results.push({ step: name, ok: false, detail: String(e.message).split('\n')[0] }); throw e }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function devLogin(email, name) {
  const r = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, role: 'pasien', name }) }).then((x) => x.json())
  assert.ok(r?.token, `dev-login ${email} gagal`)
  return { ...r, email, name }
}
const authed = (u) => ({ authorization: `Bearer ${u.token}` })
const A = await devLogin('pelari-delta-a@example.com', 'Pelari Delta A')
const B = await devLogin('pelari-delta-b@example.com', 'Pelari Delta B')

const day = 86400000
const iso = (ms) => new Date(ms).toISOString()
/** Health Auto Export shape. Outdoor run, distance in km, duration in s, average HR in bpm. */
const run = (id, startMs, km, durS, hr) => ({
  id, name: 'Outdoor Run', start: iso(startMs), end: iso(startMs + durS * 1000), duration: durS,
  distance: { qty: km, units: 'km' }, avgHeartRate: { qty: hr, units: 'bpm' }, isIndoor: false,
})
const t0 = Date.now() - 3 * day
// 5.00 km in 1650 s = 330 s/km at 152 bpm; then 5.20 km in 1654 s = 318 s/km at 149 bpm.
const older = run('fixture-delta-1', t0, 5.0, 1650, 152)
const newer = run('fixture-delta-2', t0 + day, 5.2, 1654, 149)
const longer = run('fixture-delta-3', t0 + 2 * day, 7.0, 2310, 150)

async function postWorkouts(u, workouts) {
  const tok = await fetch(`${API}/api/health-profile/webhook-token`, { headers: authed(u) }).then((x) => x.json())
  assert.ok(tok?.token, 'tidak ada token webhook')
  const r = await fetch(`${API}/api/health-webhook/${tok.token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: { metrics: [], workouts } }) })
  assert.ok(r.ok, `webhook ${r.status}`)
}
const serverIds = async (u) => (await fetch(`${API}/api/workouts`, { headers: authed(u) }).then((x) => x.json())).workouts.map((w) => w.id)

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
let failed = null
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const asUser = async (u) => {
    await ctx.addInitScript(([s, t, k1, k2]) => {
      if (sessionStorage.getItem('qa-user') === s) return
      sessionStorage.setItem('qa-user', s)
      localStorage.setItem(k1, s); localStorage.setItem(k2, t)
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
    }, [JSON.stringify({ loginAt: Date.now(), account: { id: u.user?.id, email: u.email, name: u.name, role: 'pasien', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), u.token, SESSION_KEY, TOKEN_KEY])
  }
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message)))
  /** Today tab pulls the server's workouts into this device; then open Pace 4. */
  const openPace4 = async () => {
    await page.goto(`${APP}#/latihan?t=pelatih`)
    await page.waitForLoadState('networkidle').catch(() => {})
    await sleep(1500)
    await page.goto(`${APP}#/latihan?t=pace4`)
    await page.getByText('Toward 4:00/km').first().waitFor({ timeout: 20000 })
  }
  const panel = () => page.getByRole('region', { name: 'Perubahan sejak lari sebelumnya' })

  await step('dua lari fixture dikirim lewat webhook Health Auto Export', async () => {
    await postWorkouts(A, [older, newer])
    const ids = await serverIds(A)
    assert.ok(ids.includes(older.id) && ids.includes(newer.id), `server A: ${ids.join(',')}`)
    return { serverIds: ids.length }
  })

  await step('isolasi API: akun B tidak menerima lari akun A', async () => {
    const ids = await serverIds(B)
    assert.ok(!ids.includes(older.id) && !ids.includes(newer.id), `B melihat ${ids.join(',')}`)
    return { bIds: ids.length }
  })

  await asUser(A)
  await step('Pace 4: panel muncul, selisih tersembunyi sampai kondisi dikonfirmasi', async () => {
    await openPace4()
    await panel().waitFor({ timeout: 20000 })
    assert.ok(await page.getByText('Konfirmasi kondisi sebelum melihat selisih.').isVisible())
    await panel().getByRole('checkbox').check()
    const text = await panel().innerText()
    assert.match(text, /pace 12 dtk\/km lebih cepat; HR rata-rata 3 bpm lebih rendah/)
    assert.match(text, /bukan bukti kebugaran meningkat/)
    await page.screenshot({ path: join(SHOTS, 'mobile-comparable.png'), fullPage: true })
    return { text: text.split('\n').slice(-1)[0] }
  })

  await step('reload: lari impor dan panel tetap ada', async () => {
    await page.reload()
    await page.getByText('Toward 4:00/km').first().waitFor({ timeout: 20000 })
    await panel().waitFor({ timeout: 20000 })
    assert.equal(await panel().getByRole('checkbox').isChecked(), false, 'konfirmasi tidak boleh terbawa')
    return { persisted: true }
  })

  await step('desktop 1280x800: panel yang sama terbaca', async () => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await panel().waitFor({ timeout: 10000 })
    await panel().getByRole('checkbox').check()
    assert.match(await panel().innerText(), /pace 12 dtk\/km lebih cepat/)
    await page.screenshot({ path: join(SHOTS, 'desktop-comparable.png'), fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    return { desktop: true }
  })

  await step('lari 7 km vs 5,2 km: tidak dibandingkan (selisih > 10%)', async () => {
    await postWorkouts(A, [longer])
    await openPace4()
    await page.getByText('Tidak dibandingkan: lingkungan lari berbeda atau selisih jarak lebih dari 10%.').waitFor({ timeout: 20000 })
    assert.equal(await page.getByText(/dtk\/km lebih/).count(), 0, 'selisih tetap tampil')
    await page.screenshot({ path: join(SHOTS, 'mobile-not-comparable.png'), fullPage: true })
    return { abstained: true }
  })

  await step('akun B di perangkat yang sama: tidak ada perbandingan', async () => {
    await page.evaluate(() => sessionStorage.removeItem('qa-user'))
    await asUser(B)
    // A hash-only goto is a same-document navigation and does not rerun init
    // scripts, so reload to start a fresh document signed in as B.
    await page.reload()
    await openPace4()
    const who = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}')?.account?.email, SESSION_KEY)
    assert.equal(who, B.email, `sesi aktif ${who}, bukan B`)
    await sleep(1000)
    assert.equal(await page.getByText('Apple Health runs').count(), 0, 'B melihat lari Apple Health A')
    assert.equal(await page.getByText(/Perubahan sejak lari sebelumnya|Tidak dibandingkan/).count(), 0)
    return { isolated: true, session: who }
  })

  await step('tidak ada galat halaman tak tertangani', async () => {
    assert.deepEqual(errors, [])
  })
} catch (e) {
  failed = e
} finally {
  await browser.close()
  writeFileSync(OUT, JSON.stringify({ app: APP, fixtures: [older.id, newer.id, longer.id], results }, null, 2))
}
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.step}${r.detail ? ' ' + JSON.stringify(r.detail) : ''}`)
if (failed) { console.error(failed); process.exit(1) }

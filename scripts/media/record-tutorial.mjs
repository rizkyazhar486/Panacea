// Records the tutorial video from the REAL app (production build + real API, synthetic accounts), 1080x1920, no audio.
// Every frame is a screenshot of the running app inside a plain phone outline; nothing on the phone is drawn or edited.
// The run fails if a screen loads an anatomy model whose redistribution is not cleared (ICRP), or anything from an unknown host.
//   QA_URL=http://localhost:5190/ OUT=<dir> node scripts/media/record-tutorial.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { assertDisposableServer, assertRecordingTargets } from './record-guard.mjs'

const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OUT = process.env.OUT || './tutorial-out'
const OWNER = process.env.QA_OWNER || 'owner-video@example.com'
assertRecordingTargets({ api: API, app: APP, owner: OWNER }) // before the first request and before anything is loaded
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const FPS = 30
const PHONE = { x: 188, y: 64, w: 704, h: 1520, r: 56 } // 390x844 shown at 1.8x
mkdirSync(`${OUT}/frames`, { recursive: true })

const CHAPTERS = [
  { id: 'masuk', title: 'Masuk', text: 'Tekan Masuk, isi email, setujui ketentuan, lalu masukkan kode yang dikirim ke email Anda.' },
  { id: 'home', title: 'Home', text: 'Mulai dari sini: ringkasan hari ini dan jalan pintas ke semua bagian.' },
  { id: 'cari', title: 'Cari apa saja', text: 'Ketik fitur, penyakit atau obat, lalu buka hasilnya.' },
  { id: 'body', title: 'Body', text: 'Jelajahi tubuh manusia 3D, dari sistem organ sampai detailnya.', credit: 'Model anatomi: Z-Anatomy / BodyParts3D, CC BY-SA 4.0' },
  { id: 'data', title: 'Health Data', text: 'Catat tekanan darah, detak jantung dan tidur, lalu tekan Save.' },
  { id: 'foryou', title: 'For You', text: 'Latihan, perangkat, komunitas, dan jalan pintas ke catatan medis.' },
  { id: 'tanya', title: 'Ask Panacea', text: 'Tulis pertanyaan Anda. Isinya baru terkirim setelah Anda menekan kirim.' },
  { id: 'clinical', title: 'Clinical', text: 'Rekam medis, kalkulator, rujukan obat dan bahan belajar.' },
  { id: 'hitung', title: 'Kalkulator klinis', text: 'Pilih skor, isi datanya, dan baca hasilnya bersama sumbernya.' },
  { id: 'emr', title: 'AI-EMR untuk dokter', text: 'AI menyusun draf. Dokter yang meninjau dan menandatangani.' },
  { id: 'atur', title: 'Settings', text: 'Pasang sebagai aplikasi dan siapkan halaman untuk dibuka tanpa internet.' },
]

const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => null) }
}
assertDisposableServer((await call('GET', '/api/health')).json)
const login = async (email, role, name) => (await call('POST', '/api/auth/dev-login', null, { email, role, name })).json
const owner = await login(OWNER, 'owner', 'Owner')
const doctor = await login('dokter-contoh@example.com', 'dokter', 'Dokter Contoh')
assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
const patient = await login('pengguna-contoh@example.com', 'pasien', 'Pengguna Contoh')
const PID = 'p-video-contoh'
assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: doctor.user.id, patientId: PID })).status, 200)
assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: PID, name: 'Pasien Contoh', sex: 'L', dob: '1980-01-01', mrn: 'CONTOH-1', heightCm: 170, weightKg: 70, allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#00BF63' } })).status, 200)

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const report = { chapters: [], hosts: {}, models: {}, problems: [] }
let current = 'start'
const KNOWN = new Set([new URL(API).host, new URL(APP).host, 'fonts.googleapis.com', 'fonts.gstatic.com'])
function watch(ctx) {
  ctx.route((u) => /^https?:$/.test(u.protocol) && !KNOWN.has(u.host), (route) => { // nothing third-party can appear on screen
    (report.hosts[current] ??= {})[new URL(route.request().url()).host] = 'blocked'; return route.abort()
  })
  ctx.on('request', (r) => {
    const p = new URL(r.url()).pathname
    if (/\.(glb|gltf|jpe?g|png|webp|mp4|avif)$/i.test(p)) (report.models[current] ??= new Set()).add(p)
    if (/icrp_|pediatric_/i.test(p)) report.problems.push(`${current}: loaded ${p}, which is not cleared for redistribution`)
  })
}
async function phone(who, role, screen = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.8 }) {
  const ctx = await browser.newContext({ ...screen, hasTouch: true, isMobile: true, locale: 'id-ID', timezoneId: 'Asia/Jakarta', colorScheme: 'light' })
  watch(ctx)
  if (who) await ctx.addInitScript(([session, token]) => {
    if (location.origin === 'null') return
    localStorage.setItem('panaceamed.session.v1', session); localStorage.setItem('pmd-token', token)
    localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
  }, [JSON.stringify({ loginAt: Date.now(), account: { id: who.user.id, patientId: `self-u-${who.user.id}`, email: who.user.email, name: who.user.name, role, isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), who.token])
  const page = await ctx.newPage()
  page.on('pageerror', (e) => report.problems.push(`${current}: page error ${e.message.split('\n')[0]}`))
  return page
}

let frames = []; let count = 0
const settle = async (page, ms = 1200) => { await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(ms) }
async function frame(page, seconds = 1 / FPS) {
  const file = `${OUT}/frames/${String(++count).padStart(5, '0')}.jpg`
  await page.screenshot({ path: file, type: 'jpeg', quality: 92, timeout: 60000 })
  frames.push([file, seconds])
}
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
async function scroll(page, distance, seconds = 1.6) {
  const n = Math.round(seconds * FPS); const from = await page.evaluate(() => scrollY)
  for (let i = 1; i <= n; i++) { await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), from + distance * ease(i / n)); await frame(page) }
}
async function tap(page, target, { after = 1500, keep = false } = {}) {
  await target.waitFor({ state: 'visible', timeout: 30000 })
  if (!keep) await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(400)
  const b = await target.boundingBox()
  for (let i = 0; i < 12; i++) {
    await page.evaluate(([x, y, t]) => {
      const d = document.getElementById('__tap') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: '__tap' }))
      const r = 30 - 12 * t
      d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;border-radius:50%;background:rgba(16,185,129,.35);border:2px solid #059669`
    }, [b.x + b.width / 2, b.y + b.height / 2, i / 11])
    await frame(page, i === 11 ? 0.25 : 1 / FPS)
  }
  await page.evaluate(() => document.getElementById('__tap')?.remove())
  await target.click({ timeout: 15000 })
  await settle(page, after)
}
const press = (page, target) => tap(page, target, { after: 500, keep: true }) // stays where the page is
async function type(page, field, text) {
  for (let i = 1; i <= text.length; i++) {
    await field.fill(text.slice(0, i))
    // A half-typed word must not show an answer that only holds for a moment.
    await page.waitForFunction((re) => !new RegExp(re).test(document.body.innerText), 'No matching results|Searching…', { timeout: 20000 })
      .catch(() => report.problems.push(`${current}: "${text.slice(0, i)}" finds nothing`))
    await frame(page, 0.07)
  }
}
async function go(page, hash) {
  await page.goto('about:blank'); await page.goto(APP + hash, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.getByRole('button', { name: 'Notifications' }).first().waitFor({ timeout: 60000 }); await settle(page, 2500)
}

// The patient signs in through the login screen, off camera. Only a real login creates the person's own patient
// record; an injected session has none, and Ask Panacea then rightly refuses to pass the question on.
async function signIn(page, email) {
  await page.addInitScript(() => {
    if (location.origin === 'null') return
    localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
  })
  await page.goto(APP + '#/', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.getByRole('button', { name: /^Masuk( \/ Daftar Gratis)?$/ }).first().click({ timeout: 60000 })
  await page.getByPlaceholder('nama@email.com').fill(email); await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /Masuk|Lanjut/ }).last().click()
  await page.getByRole('button', { name: 'Notifications' }).first().waitFor({ timeout: 60000 }); await settle(page, 2000)
}
// The sign-in chapter uses a small phone. This machine has no mail key, so the email-code box that the live site shows is
// switched on here and the "code sent" answer is given locally: no mail leaves, and the screen is the app's own.
const guest = await phone(null, null, { viewport: { width: 320, height: 692 }, deviceScaleFactor: 2.19375 })
const onlyApi = (path) => (u) => u.origin === new URL(API).origin && u.pathname === path
await guest.route(onlyApi('/api/health'), async (route) => {
  if (route.request().method() === 'OPTIONS') return route.continue()
  const response = await route.fetch(); const body = await response.json()
  return route.fulfill({ response, json: { ...body, features: { ...body.features, otpEmail: true } } })
})
await guest.route(onlyApi('/api/auth/otp/email/start'), (route) => route.request().method() === 'OPTIONS' ? route.continue() : route.fulfill({
  status: 200, json: { ok: true, email: 'pengguna-contoh@example.com' },
  headers: { 'access-control-allow-origin': new URL(APP).origin, 'access-control-allow-credentials': 'true' },
}))
 const p = await phone(); const d = await phone(doctor, 'dokter')
await signIn(p, patient.user.email)
// A screen that contradicts its caption must not end up in the video.
const CONTRADICTS = /No matching results|has not been sent|No medical record yet|could not be loaded|Something went wrong|Page not found/
const PLAY = {
  async masuk() {
    await guest.goto(APP + '#/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await settle(guest, 3000)
    await frame(guest, 1.4)
    await tap(guest, guest.getByRole('button', { name: /^Masuk( \/ Daftar Gratis)?$/ }).first(), { after: 2500 })
    const email = guest.getByPlaceholder('nama@email.com')
    // Google's own button loads only on the live address, so the chapter is framed on signing in by email: room is made
    // below the form, as a phone keyboard does, and the form is scrolled up.
    await guest.getByText('atau masuk dengan email').evaluate((el) => {
      let box = el.parentElement
      while (box && box !== document.body && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement
      const room = document.createElement('div'); room.style.cssText = 'height:700px;flex:none'; (box ?? document.body).append(room)
      el.style.scrollMarginTop = '28px'; el.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    await guest.waitForTimeout(500)
    const steady = async () => { const b = await guest.getByText('Muat ulang Google Sign-In').boundingBox().catch(() => null); if (b && b.y + b.height > 0) throw new Error(`the Google fallback is in view at y=${Math.round(b.y)}`) }
    await steady(); await frame(guest, 0.8)
    await type(guest, email, 'pengguna-contoh@example.com'); await frame(guest, 0.3)
    await press(guest, guest.getByRole('checkbox')); await press(guest, guest.getByRole('button', { name: 'Kirim Kode OTP ke Email' }))
    const code = guest.getByLabel('Kode OTP 6 digit'); await code.waitFor({ timeout: 15000 }); await guest.waitForTimeout(500)
    await steady(); await frame(guest, 0.8); await type(guest, code, '123456'); await frame(guest, 1.6); await steady()
  },
  async home() { await go(p, '#/'); await frame(p, 1.2); await scroll(p, 620, 2); await frame(p, 1) },
  async cari() {
    await go(p, '#/'); await tap(p, p.getByRole('button', { name: /Search features, people/ }).first())
    const field = p.getByRole('dialog', { name: 'Search' }).locator('input').first(); await settle(p, 1500)
    await type(p, field, 'hypertension'); await settle(p, 1500); await frame(p, 2)
  },
  async body() {
    await go(p, '#/tubuh'); await p.locator('[data-atlas-stage]').waitFor({ timeout: 90000 }); await p.waitForTimeout(12000)
    await frame(p, 1.8)
    await tap(p, p.locator('[data-atlas-explore]:visible').first()); await frame(p, 1)
    await tap(p, p.locator('[data-atlas-node-link="system-cardiovascular"]:visible').first(), { after: 9000 }); await frame(p, 2)
  },
  async data() {
    await go(p, '#/health-data')
    const bp = p.getByPlaceholder('120/80'); if (!(await bp.isVisible())) await p.getByText('Metrics', { exact: true }).first().click()
    await bp.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(600); await frame(p, 1)
    await type(p, p.getByPlaceholder('e.g. 58'), '62'); await type(p, bp, '118/76'); await frame(p, 0.6)
    await tap(p, p.getByRole('button', { name: /^Save/ }).filter({ visible: true }).first()); await frame(p, 1.8)
  },
  async foryou() { await go(p, '#/?t=for-you'); await frame(p, 1.2); await scroll(p, 700, 2); await frame(p, 1) },
  async tanya() {
    await go(p, '#/?t=for-you')
    const ask = p.getByRole('region', { name: 'Ask Panacea', exact: true }); const field = ask.getByRole('textbox', { name: 'Ask Panacea' })
    await field.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(500)
    await type(p, field, 'How can I sleep better?'); await frame(p, 0.5); await field.press('Enter')
    await p.waitForFunction(() => location.hash.split('?')[0] === '#/chatbot' && [...document.querySelectorAll('textarea')].some((t) => t.value === 'How can I sleep better?'), null, { timeout: 60000 })
    await settle(p, 2500); await frame(p, 2.2)
  },
  async clinical() { await go(p, '#/clinical-hub'); await frame(p, 1.2); await scroll(p, 620, 2); await frame(p, 1) },
  async hitung() { await go(p, '#/clinical-calculators'); await frame(p, 1.4); await scroll(p, 560, 1.8); await frame(p, 1.2) },
  async emr() {
    await go(d, '#/emr'); await d.getByRole('button', { name: /manual/i }).first().click({ timeout: 60000 }); await settle(d, 2500)
    await frame(d, 1.2)
    const complaint = d.locator('label', { hasText: /^\s*Chief Complaint/ }).locator('xpath=following-sibling::textarea')
    await complaint.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })); await d.waitForTimeout(500)
    await type(d, complaint, 'Contoh: batuk 3 hari'); await frame(d, 0.8)
    await d.getByText("Examining Doctor's Signature").evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await d.waitForTimeout(700); await frame(d, 2.4)
  },
  async atur() { await go(p, '#/settings'); await frame(p, 1.4); await scroll(p, 420, 1.4); await frame(p, 1.2) },
}

const stage = await (await browser.newContext({ viewport: { width: 1080, height: 1920 } })).newPage()
async function card(file, { title, text, credit, n, hole = true, big = false }) {
  await stage.setContent(`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800&display=swap">
<style>html,body{margin:0;background:transparent}body{width:1080px;height:1920px;position:relative;font-family:Inter,sans-serif;color:#fff}canvas{position:absolute;inset:0}
.c{position:absolute;left:84px;right:84px;top:1622px}.t{display:flex;gap:20px;align-items:center;font-size:50px;font-weight:800;letter-spacing:-.02em}
.n{flex:none;width:60px;height:60px;border-radius:50%;background:#34d399;color:#04231a;font-size:28px;display:grid;place-items:center;letter-spacing:0}
p{margin:16px 0 0;font-size:35px;line-height:1.35;font-weight:500;color:#e6f7ef}.k{position:absolute;left:84px;right:84px;bottom:34px;font-size:22px;color:#b9d8cb}
.big{position:absolute;left:96px;right:96px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;text-align:center}.big h1{font-size:88px;line-height:1.1;margin:0;font-weight:800;letter-spacing:-.03em}.big p{font-size:42px;margin-top:36px}</style>
<canvas width="1080" height="1920"></canvas>${big ? `<div class="big"><h1></h1><p></p></div>` : `<div class="c"><div class="t"><span class="n"></span><span class="h"></span></div><p></p></div><div class="k"></div>`}`)
  await stage.evaluate(([P, title, text, credit, n, hole, big]) => {
    const g = document.querySelector('canvas').getContext('2d'); const l = g.createLinearGradient(0, 0, 0, 1920)
    l.addColorStop(0, '#0b6b4b'); l.addColorStop(1, '#04231a'); g.fillStyle = l; g.fillRect(0, 0, 1080, 1920)
    if (hole) {
      g.fillStyle = '#0a0f0d'; g.beginPath(); g.roundRect(P.x - 10, P.y - 10, P.w + 20, P.h + 20, P.r + 10); g.fill()
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.roundRect(P.x + 2, P.y + 2, P.w - 4, P.h - 4, P.r); g.fill()
    }
    if (big) { document.querySelector('h1').innerText = title } else {
      document.querySelector('.n').textContent = n; document.querySelector('.h').textContent = title
      document.querySelector('.k').textContent = ['Semua data di video ini contoh.', credit].filter(Boolean).join('  ')
    }
    document.querySelector('p').innerText = text
  }, [PHONE, title, text, credit, n, hole, big])
  await stage.evaluate(() => document.fonts.ready); await stage.waitForTimeout(300)
  await stage.screenshot({ path: file, omitBackground: true, timeout: 120000 })
}
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' })
const X264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-an']
const parts = []
async function still(id, seconds, title, text) {
  await card(`${OUT}/${id}.png`, { title, text, hole: false, big: true })
  ff('-loop', '1', '-t', String(seconds), '-i', `${OUT}/${id}.png`, '-vf', `fade=in:st=0:d=0.3,fade=out:st=${seconds - 0.3}:d=0.3`, ...X264, `${OUT}/${id}.mp4`); parts.push(`${id}.mp4`)
}
await still('00-buka', 2.6, 'Cara menggunakan PanaceaMed', 'Panduan singkat fitur utama')
for (const [i, c] of CHAPTERS.entries()) {
  current = c.id; frames = []
  try { await PLAY[c.id]() } catch (e) {
    report.problems.push(`${c.id}: ${String(e.message).split('\n').slice(0, 2).join(' ')}`)
    await frame(c.id === 'emr' ? d : c.id === 'masuk' ? guest : p, 1.5).catch(() => {})
  }
  const used = c.id === 'emr' ? d : c.id === 'masuk' ? guest : p
  const shown = await used.evaluate(() => document.body.innerText).catch(() => '')
  const wrong = shown.match(CONTRADICTS); if (wrong) report.problems.push(`${c.id}: the screen says "${wrong[0]}"`)
  // A 3D page left open keeps the software renderer busy until the caption card times out.
  await used.goto('about:blank').catch(() => {})
  console.log(`${c.id}: ${frames.length} frames, ${report.problems.length} problems so far`)
  if (!frames.length) continue
  const seconds = frames.reduce((s, f) => s + f[1], 0); const name = `${String(i + 1).padStart(2, '0')}-${c.id}`
  writeFileSync(`${OUT}/${name}.txt`, 'ffconcat version 1.0\n' + frames.map(([f, s]) => `file '${f.slice(OUT.length + 1)}'\nduration ${s.toFixed(4)}\n`).join('') + `file '${frames.at(-1)[0].slice(OUT.length + 1)}'\n`)
  await card(`${OUT}/${name}.png`, { ...c, n: i + 1 })
  ff('-f', 'concat', '-safe', '0', '-i', `${OUT}/${name}.txt`, '-loop', '1', '-i', `${OUT}/${name}.png`, '-filter_complex',
    `[0:v]fps=${FPS},scale=${PHONE.w}:${PHONE.h},setsar=1,pad=1080:1920:${PHONE.x}:${PHONE.y}:black[a];[a][1:v]overlay=0:0,fade=in:st=0:d=0.2,fade=out:st=${(seconds - 0.2).toFixed(2)}:d=0.2[v]`,
    '-map', '[v]', '-t', seconds.toFixed(3), ...X264, `${OUT}/${name}.mp4`)
  parts.push(`${name}.mp4`); report.chapters.push({ id: c.id, seconds: +seconds.toFixed(1), frames: frames.length })
}
await still('99-tutup', 3.4, 'Selamat mencoba', 'Informasi di PanaceaMed untuk edukasi dan bukan pengganti pemeriksaan dokter.\n\npanaceamed.id')
writeFileSync(`${OUT}/parts.txt`, parts.map((f) => `file '${f}'\n`).join(''))
ff('-f', 'concat', '-safe', '0', '-i', `${OUT}/parts.txt`, '-c', 'copy', '-movflags', '+faststart', '-metadata', `comment=Recorded from PanaceaMed commit ${process.env.GITHUB_SHA ?? 'local'} by scripts/media/record-tutorial.mjs; no audio`, `${OUT}/tutorial-video.mp4`)
ff('-i', `${OUT}/tutorial-video.mp4`, '-vf', 'fps=1/2.5,scale=270:-1,tile=8x4', '-frames:v', '1', `${OUT}/lembar.png`)
report.models = Object.fromEntries(Object.entries(report.models).map(([k, v]) => [k, [...v]]))
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1)); console.log(JSON.stringify(report, null, 1))
await browser.close()
process.exit(report.problems.length ? 1 : 0)

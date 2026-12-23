// Gerbang lebar panel irisan miring (oblique) di ponsel — aplikasi + API nyata, browser nyata.
// Memuat seri DICOM FANTOM sintetis (scripts/uji/fantomDicom.ts; bukan data pasien) ke tab
// DICOM → 3D, lalu mengukur kanvas irisan miring yang sungguh dirender.
//
// Regresi yang dijaga: di 390x844 panel ini pernah terjepit 8 lapis kartu bersarang hingga kanvasnya
// 204 px (52% lebar layar) — terlalu kecil untuk membaca tepi struktur. Setelah bingkai dalam yang
// berlebih dilepas di ponsel, kanvas 250 px. Ambang 240 px gagal pada tata letak lama dan lolos pada
// yang baru; jangan diturunkan agar hijau.
//   node scripts/qa/oblique-panel-mobile.mts  (QA_URL, QA_API; QA_OUT=<json> menyimpan bukti)
import { writeFileSync } from 'node:fs'
import { irisanFantom } from '../uji/fantomDicom.ts'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const KANVAS_MIN_PONSEL_PX = 240
const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844, kanvasMin: KANVAS_MIN_PONSEL_PX },
  { name: 'desktop-1440x900', width: 1440, height: 900, kanvasMin: 480 },
]

const fantom = Array.from({ length: 48 }, (_, z) => ({
  name: `fantom-${String(z).padStart(3, '0')}.dcm`, mimeType: 'application/dicom', buffer: Buffer.from(irisanFantom(z)),
}))

const login = await (await fetch(API + '/api/auth/dev-login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'oblique-qa@example.test', role: 'dokter', name: 'Oblique QA' }),
})).json()
if (!login?.token) throw new Error('dev-login gave no token')
const session = JSON.stringify({ loginAt: Date.now(), account: { email: 'oblique-qa@example.test', name: 'Oblique QA', role: 'dokter', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } })

const gagal: string[] = []
const bukti: Record<string, unknown>[] = []
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
    await ctx.addInitScript(([s, t]) => {
      localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t)
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
    }, [session, login.token])
    const page = await ctx.newPage()
    const galatHalaman: string[] = []
    page.on('pageerror', (e: Error) => galatHalaman.push(String(e).split('\n')[0]))
    await page.goto(APP + '#/body-explorer?tab=pencitraan-volumetrik', { waitUntil: 'domcontentloaded', timeout: 120000 })
    const masukan = page.locator('input[aria-label="DICOM slices to render in 3D"]')
    await masukan.waitFor({ state: 'attached', timeout: 60000 })
    await masukan.setInputFiles(fantom)
    const panel = page.locator('[data-oblique-slice]')
    await panel.waitFor({ timeout: 60000 })
    await panel.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1000)
    const ukur = await page.evaluate(() => {
      const s = document.querySelector('[data-oblique-slice]')!
      const k = s.querySelector('canvas')!.getBoundingClientRect()
      return {
        kanvasPx: Math.round(k.width), kanvasTinggiPx: Math.round(k.height),
        luapanX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      }
    })
    bukti.push({ viewport: vp.name, ...ukur, galatHalaman })
    if (ukur.kanvasPx < vp.kanvasMin) gagal.push(`${vp.name}: oblique canvas ${ukur.kanvasPx}px < ${vp.kanvasMin}px`)
    if (Math.abs(ukur.kanvasPx - ukur.kanvasTinggiPx) > 1) gagal.push(`${vp.name}: oblique canvas not square (${ukur.kanvasPx}x${ukur.kanvasTinggiPx})`)
    if (ukur.luapanX > 1) gagal.push(`${vp.name}: horizontal overflow ${ukur.luapanX}px`)
    if (galatHalaman.length) gagal.push(`${vp.name}: page errors: ${galatHalaman.join(' | ')}`)
    await ctx.close()
  }
} finally { await browser.close() }

if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ bukti, gagal }, null, 1))
console.log(JSON.stringify(bukti))
if (gagal.length) { console.error('oblique-panel-mobile GAGAL:\n - ' + gagal.join('\n - ')); process.exitCode = 1 }
else console.log('oblique-panel-mobile: PASS')

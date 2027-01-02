// Alamat yang berganti selama gambar pertama (tautan, Kembali, notifikasi) harus sampai ke layar. Gambar pertama bisa berhenti
// sejenak; bila HashRouter baru terpasang sesudah jeda itu, alamat berganti tetapi layar tetap Beranda (lihat StartupRouter).
// Saat tepatnya bergantung mesin, jadi alamat diganti pada banyak jeda sesudah DOMContentLoaded, dengan CPU 4x lebih lambat.
import assert from 'node:assert/strict'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const APP = process.env.QA_URL || 'http://localhost:5190/'
const JEDA = Array.from({ length: 16 }, (_, i) => i * 20)

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
const MUAT_ULANG = 60
const hilang = []
let kembali = 0
try {
  for (const jeda of JEDA) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript((ms) => {
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
      localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: { id: 'sintetis', email: 'sintetis@example.com', name: 'Sintetis', role: 'pasien', loggedAt: new Date().toISOString() } }))
      addEventListener('DOMContentLoaded', () => setTimeout(() => { location.hash = '#/dive-log' }, ms))
    }, jeda)
    const page = await ctx.newPage()
    await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await page.goto(`${APP}#/`)
    const sampai = await page.getByRole('heading', { name: 'Dive log' }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
    assert.equal(new URL(page.url()).hash, '#/dive-log', 'alamat harus sudah berganti')
    if (!sampai) hilang.push(`${jeda} ms`)
    await ctx.close()
  }
  // Muat ulang tepat sesudah alamat berganti tidak boleh kembali ke alamat lama. Selanya sempit, jadi empat tab bersamaan dan diulang banyak kali.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let i = 0; i < MUAT_ULANG / 4; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      await page.goto(APP, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => {
        localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
        localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: { id: 'sintetis', email: 'sintetis@example.com', name: 'Sintetis', role: 'pasien' } }))
      })
      await page.goto(`${APP}#/dive-log`, { waitUntil: 'domcontentloaded' })
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(150)
      if (new URL(page.url()).hash !== '#/dive-log') kembali++
      await ctx.close()
    }
  }))
} finally { await browser.close() }
assert.deepEqual(hilang, [], `layar tidak mengikuti alamat bila diganti pada: ${hilang.join(', ')}`)
assert.equal(kembali, 0, `${kembali} dari ${MUAT_ULANG} muat ulang kembali ke alamat lama`)
console.log(`first-render-navigation-smoke: ${JEDA.length} perpindahan selama gambar pertama sampai ke layar, ${MUAT_ULANG} muat ulang tetap di alamat baru`)

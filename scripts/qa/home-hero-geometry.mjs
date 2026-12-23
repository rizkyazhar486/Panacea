// F2: actual browser regression for reference anatomy position, selection and
// responsive label geometry, using only the isolated synthetic QA app.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const app = new URL(process.env.QA_URL || 'http://localhost:5191/')
const api = new URL(process.env.QA_API || 'http://127.0.0.1:18790/')
for (const url of [app, api]) {
  assert.equal(url.protocol, 'http:')
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), 'synthetic loopback only')
  assert.equal(url.username + url.password + url.search + url.hash, '')
}
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const email = 'home-hero-qa@example.test'
const response = await fetch(new URL('/api/auth/dev-login', api), {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, role: 'pasien', name: 'Home Hero QA' }),
})
assert.equal(response.status, 200)
const { token } = await response.json()
assert.ok(token)
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const results = []
try {
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: 'block' })
    try {
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url())
        return [app.origin, api.origin].includes(url.origin) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
      })
      await ctx.addInitScript(([email, token]) => {
        localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: {
          email, name: 'Home Hero QA', role: 'pasien', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString(),
        } }))
        localStorage.setItem('pmd-token', token)
        localStorage.setItem('panacea_onboarded_v1', '1')
        localStorage.setItem('panacea_assessment_prompt_v1', '1')
      }, [email, token])
      const page = await ctx.newPage()
      const nav = await page.goto(new URL('#/', app).href, { waitUntil: 'load' })
      assert.equal(nav?.status(), 200)
      await page.getByRole('button', { name: 'Menu akun dan keluar' }).waitFor({ state: 'visible' })
      if (width === 390) await page.getByRole('button', { name: 'Body', exact: true }).click()
      const hero = page.locator('[data-living-body-hero]')
      await hero.waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const img = document.querySelector('.lbh-body')
        return img?.complete && img.naturalWidth > 0
      })
      const check = async id => {
        await hero.locator(`.lbh-tag[data-tag="${id}"]`).waitFor({ state: 'visible' })
        await page.waitForFunction(id => {
          const line = document.querySelector('.lbh-link line')
          const spot = document.querySelector(`.lbh-spot[data-spot="${id}"]`)
          const tag = document.querySelector(`.lbh-tag[data-tag="${id}"]`)
          if (!line || !spot || !tag) return false
          const svg = line.ownerSVGElement.getBoundingClientRect(), p = spot.getBoundingClientRect(), t = tag.getBoundingClientRect()
          const px = p.left + p.width / 2 - svg.left, py = p.top + p.height / 2 - svg.top
          const x2 = Number(line.getAttribute('x2')), y2 = Number(line.getAttribute('y2'))
          return Math.abs(Number(line.getAttribute('x1')) - px) <= 2 &&
            Math.abs(Number(line.getAttribute('y1')) - py) <= 2 &&
            Math.min(Math.abs(x2 - (t.left - svg.left)), Math.abs(x2 - (t.right - svg.left))) <= 2 &&
            Math.abs(y2 - (t.top + t.height / 2 - svg.top)) <= 2
        }, id)
      }
      await check('cardiovascular')
      await hero.locator('button[data-chip="urinary"]').click()
      await check('urinary')
      assert.equal(await hero.locator('[data-detail="urinary"]').count(), 1)
      await page.setViewportSize({ width: width === 390 ? 430 : 1200, height: width === 390 ? 844 : 900 })
      await check('urinary')
      await hero.locator('button[data-chip="nervous"]').focus()
      await page.keyboard.press('Enter')
      await check('nervous')
      results.push({ width, passed: true })
      console.log(`Home reference atlas geometry PASS: ${width}px`)
    } catch {
      results.push({ width, passed: false })
      console.error(`Home reference atlas geometry FAIL: ${width}px`)
    } finally { await ctx.close() }
  }
} finally { await browser.close() }
if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ results }, null, 2))
if (results.length !== 2 || results.some(x => !x.passed)) process.exitCode = 1

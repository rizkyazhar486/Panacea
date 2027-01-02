// Browser negative control: the previous shell-only gate accepts a page
// with Notifications but without the route's intended primary control.
// No real app, API, patient data, or network requests are used.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { f2AuditExpectation, f2AuditRouteProblem } from './f2-audit-route.mjs'
const app = 'http://127.0.0.1:5199/'
const route = '#/clinical-hub'
const email = 'synthetic@example.test', token = 'fixture-only'
const expected = f2AuditExpectation(app, route, email, token)
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  await ctx.route('**/*', r => new URL(r.request().url()).origin === new URL(app).origin
    ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><button aria-label="Notifications">Notifications</button><button aria-label="Menu akun dan keluar">Account</button><main class="pmd-page-stage" style="min-height:100px"><h1>Unrelated shell content</h1></main>' })
    : r.abort())
  await ctx.addInitScript(([email, token]) => {
    localStorage.setItem('panacea.simpleStart.v1', '0')
    localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account: { email, role: 'pasien' } }))
    localStorage.setItem('pmd-token', token)
  }, [email, token])
  const page = await ctx.newPage()
  await page.goto(app + route)
  await page.getByRole('button', { name: 'Notifications' }).waitFor({ timeout: 1000 })
  assert.equal(await page.evaluate(f2AuditRouteProblem, expected), 'intended route marker missing')
  // Positive control: same route, correct stage marker.
  await page.locator('main.pmd-page-stage').evaluate(el => { el.innerHTML = '<main aria-label="Clinical command surface"><section aria-label="Ask and record" style="min-height:44px">Intended page</section></main>' })
  assert.equal(await page.evaluate(f2AuditRouteProblem, expected), null)
  console.log('F2 route browser control: old shell condition passed wrong content; new contract rejected it; correct marker passed.')
  await ctx.close()
} finally { await browser.close() }

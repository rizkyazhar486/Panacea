import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const origin = 'http://127.0.0.1:43671'
const url = origin + '/scripts/qa/vault-isolation-boundary-fixture.html'
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'scripts/qa/vault-isolation-boundary-vite.config.ts'], { stdio: 'inherit' })
const account = id => ({ id: 'synthetic-'+id, patientId: 'self-'+id, email: id+'@example.test', name: 'Fixture '+id, role: 'pasien', isSubscriber:false })
let browser
try {
  let ready = false
  for (let i = 0; i < 30; i++) {
    if (vite.exitCode !== null) break
    try { if ((await fetch(url)).ok) { ready = true; break } } catch { /* wait for local fixture */ }
    await delay(1000)
  }
  assert.ok(ready, 'loopback fixture did not start')
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) })
  for (const mode of ['normal','boot','login','logout','unavailable']) {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    try {
      // Synthetic browser only: never send fixture data to a remote service.
      await context.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort())
      await context.addInitScript(({a,b,mode}) => {
        if (mode === 'unavailable') {
          Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Synthetic denied storage', 'SecurityError') } })
          return
        }
        localStorage.setItem('panacea.vault_owner.v1', encodeURIComponent(a.email))
        localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account: mode==='boot' ? b : a, loginAt: Date.now() }))
        localStorage.setItem('pmd_synthetic_vault_fixture', 'preserve original')
        localStorage.setItem('pmd-token', 'synthetic-not-a-credential')
        if (mode !== 'normal') {
          const set = Storage.prototype.setItem
          Storage.prototype.setItem = function(key,value) {
            if (key.startsWith('panacea.vault.v1:')) throw new DOMException('Synthetic full storage','QuotaExceededError')
            return set.call(this,key,value)
          }
        }
      }, {a:account('a'),b:account('b'),mode})
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      if (mode === 'normal') {
        await page.getByTestId('store-active').waitFor({ timeout:30000 })
        assert.equal(await page.getByTestId('account').textContent(), 'a@example.test')
      } else {
        if (mode === 'login' || mode === 'logout') {
          await page.getByTestId('store-active').waitFor({ timeout: 30000 })
          await page.getByRole('button', {name:mode==='login'?'Synthetic login B':'Synthetic logout'}).click()
        }
        await page.locator('[data-vault-boundary="blocked"]').waitFor({ timeout:10000 })
        assert.equal(await page.getByTestId('store-active').count(), 0)
        if (mode !== 'unavailable') {
          assert.equal(await page.evaluate(()=>localStorage.getItem('pmd_synthetic_vault_fixture')), 'preserve original')
          assert.equal(await page.evaluate(()=>localStorage.getItem('pmd-token')), null)
        }
      }
      assert.deepEqual(errors, [], mode+' runtime errors')
      console.log('PASS', mode)
    } finally { await context.close() }
  }
} finally {
  await browser?.close()
  if (vite.exitCode === null && vite.signalCode === null) {
    const stopped = new Promise(resolve => vite.once('exit', resolve))
    vite.kill('SIGTERM')
    await Promise.race([stopped, delay(3000, undefined, { ref: false })])
    if (vite.exitCode === null && vite.signalCode === null) vite.kill('SIGKILL')
  }
}

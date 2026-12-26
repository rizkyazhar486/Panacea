// F1: real app, isolated synthetic contributor account. Draft export is
// deliberately not publication, an AI call, a clinical record, or a payment.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
const app = new URL(process.env.QA_URL || 'http://localhost:5190/')
const api = new URL(process.env.QA_API || 'http://127.0.0.1:18790/')
for (const url of [app, api]) {
  assert.equal(url.protocol, 'http:')
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), 'synthetic loopback only')
  assert.equal(url.username + url.password + url.search + url.hash, '')
}
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const email = 'contributor-draft-qa@example.test'
const response = await fetch(new URL('/api/auth/dev-login', api), {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, role: 'kontributor', name: 'Synthetic Contributor' }),
})
assert.equal(response.status, 200)
const { token, user } = await response.json()
assert.ok(token && user?.role === 'kontributor')
const markers = ['Synthetic educational draft', 'Synthetic educational fixture only.', 'Full final line.']
const body = 'Synthetic educational fixture only.\n' + 'Reference text for draft testing. '.repeat(12) + '\nFull final line.'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const results = []
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const mode of ['public', 'hospital-lock', 'unknown-profile', 'cross-tab']) {
      const ctx = await browser.newContext({ viewport, acceptDownloads: true, serviceWorkers: 'block' })
      let aiRequests = 0
      let draftNetworkRequests = 0
      let downloads = 0
      try {
        await ctx.route('**/*', route => {
          const request = route.request()
          const url = new URL(request.url())
          if (markers.some(marker => (request.postData() ?? '').includes(marker) || request.url().includes(encodeURIComponent(marker)) || request.url().includes(marker))) draftNetworkRequests++
          if (url.pathname.includes('/api/ai/')) { aiRequests++; return route.abort() }
          if (mode === 'unknown-profile' && url.pathname === '/api/health') return route.fulfill({ status: 503, json: { error: 'synthetic unavailable' } })
          return [app.origin, api.origin].includes(url.origin) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
        })
        await ctx.addInitScript(([email, id, token, mode]) => {
          if (!localStorage.getItem('panaceamed.session.v1')) localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: {
            id, email, name: 'Synthetic Contributor', role: 'kontributor', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString(),
          } }))
          if (!localStorage.getItem('pmd-token')) localStorage.setItem('pmd-token', token)
          localStorage.setItem('panacea_onboarded_v1', '1')
          localStorage.setItem('panacea_assessment_prompt_v1', '1')
          if (!localStorage.getItem('panaceamed.state.v3')) {
            // Legacy synthetic metadata with locally asserted status is not a live listing.
            const material = { description: 'Synthetic metadata only', category: 'Catatan', exam: 'Umum', specialty: 'General', authorId: 'demo-author', authorName: 'Demo Author', fileType: 'PDF', fileName: 'demo-no-file.pdf', priceTokens: 6, status: 'verified', createdAt: '2026-01-01T00:00:00Z', downloads: 0, rating: 0 }
            localStorage.setItem('panaceamed.state.v3', JSON.stringify({
              materials: [{ ...material, id: 'legacy-unowned', title: 'Synthetic legacy unowned listing' }, { ...material, id: 'legacy-owned', title: 'Synthetic legacy owned listing' }],
              ownedMaterialIds: ['legacy-owned'],
            }))
          }
          if (mode === 'hospital-lock') localStorage.setItem('panacea.deployment_profile.v1', 'hospital')
        }, [email, user.id, token, mode])
        const page = await ctx.newPage()
        page.on('download', () => downloads++)
        const nav = await page.goto(new URL('#/editor', app).href, { waitUntil: 'load' })
        assert.equal(nav?.status(), 200)
        const content = page.getByPlaceholder(/^Write your notes/)
        await page.getByLabel(/^Title/).fill('Synthetic educational draft')
        await content.fill(body)
        const exportButton = page.getByRole('button', { name: 'Export draft (.txt)', exact: true })
        assert.equal(await page.getByRole('button', { name: 'Upload to Verifier', exact: true }).count(), 0)
        assert.equal(await page.getByRole('button', { name: 'Queue demo metadata', exact: true }).count(), 0)
        if (mode === 'cross-tab') {
          await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Export draft (.txt)') && !b.disabled))
          const otherEmail = 'contributor-replacement-qa@example.test'
          const otherResponse = await fetch(new URL('/api/auth/dev-login', api), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: otherEmail, role: 'kontributor', name: 'Synthetic Replacement' }),
          })
          assert.equal(otherResponse.status, 200)
          const other = await otherResponse.json()
          assert.ok(other.token && other.user?.id)
          const otherTab = await ctx.newPage()
          try {
            await otherTab.goto(new URL('/build.json', app).href)
            // A real same-origin tab replaces the remembered account and token.
            await otherTab.evaluate(([otherEmail, otherId, otherToken]) => {
              localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: {
                id: otherId, email: otherEmail, name: 'Synthetic Replacement', role: 'kontributor', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString(),
              } }))
              localStorage.setItem('pmd-token', otherToken)
            }, [otherEmail, other.user.id, other.token])
            await page.getByRole('alert').filter({ hasText: 'tab-local draft was cleared' }).waitFor()
            assert.equal(await content.count(), 0)
            assert.equal(await exportButton.count(), 0)
            assert.equal(downloads, 0)
          } finally { await otherTab.close() }
        } else if (mode === 'public') {
          await exportButton.waitFor({ state: 'visible' })
          await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Export draft (.txt)') && !b.disabled))
          const downloadPromise = page.waitForEvent('download')
          await exportButton.click()
          const download = await downloadPromise
          assert.equal(download.suggestedFilename(), 'panaceamed-education-draft.txt')
          const text = await readFile(await download.path(), 'utf8')
          assert.ok(text.endsWith(body), 'the complete draft must be exported; no truncation')
          assert.ok(text.includes('UNPUBLISHED EDUCATIONAL DRAFT'))
          await page.getByRole('status').filter({ hasText: 'Nothing was submitted for review.' }).waitFor()
          assert.equal(downloads, 1)
        } else {
          await page.getByRole('status').filter({ hasText: 'Local draft export is unavailable' }).waitFor()
          assert.equal(await exportButton.isEnabled(), false)
          assert.equal(downloads, 0)
        }
        if (mode !== 'cross-tab') assert.equal(await content.inputValue(), body, 'draft remains available after export or blocked export')
        assert.equal(await page.evaluate(markers => Object.keys(localStorage).some(key => markers.some(marker => localStorage.getItem(key)?.includes(marker))), markers), false, 'draft title and text must not enter persistent browser storage')
        assert.equal(draftNetworkRequests, 0, 'no draft content may traverse a network request')
        assert.equal(aiRequests, 0, 'the draft must not invoke an AI service')
        if (mode !== 'cross-tab') {
          await page.goto(new URL('#/marketplace', app).href)
          await page.getByRole('status').filter({ hasText: 'Live reference marketplace paused' }).waitFor()
          assert.equal(await page.getByRole('button', { name: 'Queue demo metadata', exact: true }).count(), 0)
          assert.equal(await page.getByRole('button', { name: 'Upload & Verify', exact: true }).count(), 0)
          assert.equal(await page.getByRole('button', { name: /^(Demo )?[Bb]uy \d+ PNC$/ }).count(), 0)
          assert.equal(await page.getByRole('button', { name: /Download (demo summary|PDF)/ }).count(), 0)
          assert.equal(await page.getByText('Synthetic legacy unowned listing', { exact: true }).count(), 0)
          assert.equal(await page.getByText('Synthetic legacy owned listing', { exact: true }).count(), 0)
          assert.equal(aiRequests, 0)
          assert.equal(draftNetworkRequests, 0)
        }
        results.push({ width: viewport.width, mode, passed: true })
        console.log(`Contributor draft ${viewport.width}px ${mode}: PASS`)
      } catch {
        results.push({ width: viewport.width, mode, passed: false })
        console.error(`Contributor draft ${viewport.width}px ${mode}: FAIL`)
      } finally { await ctx.close() }
    }
  }
} finally { await browser.close() }
if (process.env.QA_OUT) await writeFile(process.env.QA_OUT, JSON.stringify({ results }, null, 2))
if (results.length !== 8 || results.some(x => !x.passed)) process.exitCode = 1

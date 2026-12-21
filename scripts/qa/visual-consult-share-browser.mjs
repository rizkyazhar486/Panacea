// Run against local Vite with VITE_API_URL=http://127.0.0.1:5183.
// Isolate every API request. This fixture cannot exercise real recipients.
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const origin = 'http://127.0.0.1:5183'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  await page.context().addCookies([{ name: 'fixture', value: 'local', url: origin }])
  const calls = []
  const headers = []
  let revoked = false
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    if (!url.pathname.startsWith('/api/visual-consult/shared/')) return route.abort()
    calls.push(request.method())
    const sent = await request.allHeaders()
    headers.push(...['cookie', 'authorization', 'referer'].filter(key => key in sent))
    if (revoked) return route.fulfill({ status: 404, json: { error: 'not_found_or_expired' } })
    if (request.method() === 'POST') return route.fulfill({ json: { ok: true } })
    return route.fulfill({ json: {
      condition: 'Synthetic example', organ: { key: 'blood-vessels', label: 'Demo' },
      summary: 'Demo', approvedBy: 'Demo', medications: [], procedures: [],
      expiresAt: new Date(Date.now() + 4000).toISOString(),
      teachBack: [1, 2, 3].map(i => ({ id: String(i), prompt: 'Q' + i })),
    } })
  })
  await page.goto(origin + '/#/konsultasi-visual/' + 'x'.repeat(32), { waitUntil: 'domcontentloaded' })
  const view = page.getByTestId('visual-consult-shared')
  await view.waitFor()
  for (let i = 0; i < 3; i++) await view.locator('textarea').nth(i).fill('demo')
  await view.locator('button[type=submit]').click()
  await view.getByRole('status').waitFor()
  await view.waitFor({ state: 'hidden', timeout: 6500 })
  assert.deepEqual(calls, ['GET', 'POST'])
  await page.reload({ waitUntil: 'domcontentloaded' })
  await view.waitFor()
  revoked = true
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.getByRole('alert').filter({ hasText: 'dicabut' }).waitFor({ timeout: 2500 })
  assert.equal(await view.count(), 0)
  assert.deepEqual(calls, ['GET', 'POST', 'GET', 'GET'])
  assert.deepEqual(headers, [])
  console.log('Synthetic mobile share: anonymous requests, teach-back, expiry and revocation on resume passed')
} finally {
  await browser.close()
}

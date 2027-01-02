// Browser check for "Load a synthetic sample study" in the volumetric imaging panel.
// Proves that a person with no DICOM folder can still open the CT/MRI viewer:
// one click builds the synthetic phantom in the browser, it goes through the same
// parser and volume builder as an uploaded series, and the 3D view mounts with the
// expected dimensions. Also checks that nothing leaves the browser while it loads.
// Run:  VOLUME_QA_URL='http://127.0.0.1:4173/#/body-explorer?tab=pencitraan-volumetrik&folds=open' node scripts/qa/volume-sample-study-smoke.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const url = process.env.VOLUME_QA_URL
  || 'http://127.0.0.1:4173/#/body-explorer?tab=pencitraan-volumetrik&folds=open'
await mkdir('artifacts', { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await context.addInitScript(() => {
  const account = { email: 'volume-qa@localhost.test', name: 'Volume QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panacea.simpleStart.v1', '0')
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
})
const page = await context.newPage()
page.setDefaultTimeout(45_000)
const pageErrors = []
const posts = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('request', (r) => { if (r.method() !== 'GET') posts.push(`${r.method()} ${r.url()}`) })

const metrics = { ok: false, url }
try {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  if (res && !res.ok()) throw new Error(`Body Explorer returned HTTP ${res.status()}`)

  // Body Exposure keeps every panel inside a closed <details> (src/shared/ui/Fold.tsx),
  // so a panel renders into the DOM but stays invisible until the fold opens; the
  // component's own escape hatch for shared links and QA is `folds=open` in the hash
  // (src/shared/ui/foldsPreference.ts), which the URL above carries.
  const sample = page.getByRole('button', { name: 'Load a synthetic sample study', exact: true })
  await sample.waitFor({ state: 'visible', timeout: 60_000 })
  // `folds=open` opens every fold, so the document is long and still settling while
  // 3D panels mount; scrollIntoViewIfNeeded waits for the element to stop moving and
  // times out on that. Scroll in the page instead; the click auto-scrolls anyway.
  await sample.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await sample.click()

  // Building 48 slices and stacking them takes a moment on a phone-sized context.
  const study = page.locator('[data-volume-study="v1"]')
  await study.waitFor({ state: 'visible', timeout: 120_000 })
  const dims = await study.getAttribute('data-volume-dims')
  metrics.dims = dims
  if (dims !== '64x64x48') throw new Error(`sample study built ${dims}, expected 64x64x48`)

  // The 3D view itself must mount, not just the controls around it.
  const canvas = study.locator('canvas').first()
  await canvas.waitFor({ state: 'visible', timeout: 120_000 })
  const box = await canvas.boundingBox()
  metrics.canvas = box ? { w: Math.round(box.width), h: Math.round(box.height) } : null
  if (!box || box.width < 50 || box.height < 50) throw new Error(`3D canvas is ${JSON.stringify(box)}`)

  // The phantom is CT, so the sourced HU window names must be offered.
  await study.getByRole('button', { name: 'Volume', exact: true }).waitFor({ state: 'visible' })

  const alerts = await page.getByRole('alert').allInnerTexts()
  const gagal = alerts.filter((t) => /could not|failed|no DICOM/i.test(t))
  if (gagal.length) throw new Error(`panel showed an error: ${gagal.join(' | ')}`)
  if (posts.length) throw new Error(`the sample study sent data out: ${posts.join(' | ')}`)
  const fatal = pageErrors.filter((m) => !/ResizeObserver loop/.test(m))
  if (fatal.length) throw new Error(`Browser page errors: ${fatal.join(' | ')}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 2) throw new Error(`horizontal overflow ${overflow}px`)

  await study.screenshot({ path: 'artifacts/volume-sample-study.png' })
  Object.assign(metrics, { ok: true, overflow })
  console.log('volume-sample-study-smoke OK', JSON.stringify(metrics))
} catch (e) {
  metrics.error = e instanceof Error ? e.message : String(e)
  await page.screenshot({ path: 'artifacts/volume-sample-study-failure.png', fullPage: false }).catch(() => {})
  console.error('volume-sample-study-smoke FAILED:', metrics.error)
  process.exitCode = 1
} finally {
  await writeFile('artifacts/volume-sample-study-metrics.json', JSON.stringify(metrics, null, 2))
  await browser.close()
}

// Browser check for "Open any structure" (Mol*) in the Body genome atlas.
// 1. the panel renders on a phone viewport; 2. a gene name is refused with a
// reason and nothing is fetched; 3. haemoglobin 4HHB opens from RCSB PDB in
// Mol*: the vendored viewer script loads, a WebGL canvas appears, no error.
// Run against a built app:  MOLSTAR_QA_URL='http://127.0.0.1:4173/#/body-explorer?tab=genom-alfa&folds=open' node scripts/qa/molstar-any-structure-smoke.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const url = process.env.MOLSTAR_QA_URL || 'http://127.0.0.1:4173/#/body-explorer?tab=genom-alfa&folds=open'
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await context.addInitScript(() => {
  const account = { email: 'molstar-qa@localhost.test', name: 'Mol* QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panacea.simpleStart.v1', '0')
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
})
const page = await context.newPage()
page.setDefaultTimeout(45_000)
const pageErrors = []
const requests = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('request', (r) => requests.push(r.url()))

const metrics = { ok: false }
try {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  if (res && !res.ok()) throw new Error(`Body Explorer returned HTTP ${res.status()}`)
  // Body Exposure keeps every panel inside a closed <details> (src/shared/ui/Fold.tsx),
  // so the panel renders into the DOM but stays invisible until the fold opens. The
  // component's own escape hatch for shared links and QA is `folds=open` in the hash
  // (src/shared/ui/foldsPreference.ts), which the URL above carries. The tab chip is
  // then clickable, so click it as a person would; if the fold ever opens some other
  // way and the chip is absent, the `tab=` parameter has already selected the panel.
  const chip = page.getByRole('button', { name: 'Genome atlas', exact: true })
  if (await chip.count()) await chip.first().click({ timeout: 15_000 }).catch(() => {})
  const panel = page.locator('section[aria-labelledby="molstar-open-title"]')
  await panel.waitFor({ state: 'attached', timeout: 60_000 })
  // `folds=open` opens every fold on the page, so the document is long and still
  // settling while 3D panels mount; Playwright's scrollIntoViewIfNeeded waits for the
  // element to stop moving and timed out on that. Scroll in the page instead, which
  // does not wait for stability. The later fill and click auto-scroll anyway.
  await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  try {
    await panel.waitFor({ state: 'visible', timeout: 20_000 })
  } catch (e) {
    // Say which ancestor hides it instead of failing with "hidden".
    const why = await panel.evaluate((el) => {
      const chain = []
      for (let n = el; n instanceof Element; n = n.parentElement) {
        const cs = getComputedStyle(n)
        const r = n.getBoundingClientRect()
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.contentVisibility === 'hidden' || r.width === 0 || r.height === 0) {
          chain.push(`${n.tagName.toLowerCase()}.${n.className}: display=${cs.display} visibility=${cs.visibility} contentVisibility=${cs.contentVisibility} box=${Math.round(r.width)}x${Math.round(r.height)}`)
        }
      }
      return chain.slice(0, 5)
    })
    throw new Error(`panel stayed hidden; hiding ancestors: ${why.join(' || ') || 'none found'} (${e instanceof Error ? e.message : e})`)
  }

  // Gene symbol is refused, and no structure source is contacted.
  await panel.getByLabel('PDB ID or UniProt accession').fill('TP53')
  await panel.getByRole('button', { name: 'Open', exact: true }).click()
  await panel.getByRole('alert').filter({ hasText: 'P04637' }).waitFor({ state: 'visible' })
  if (requests.some((u) => /rcsb\.org|alphafold\.ebi\.ac\.uk|vendor\/molstar/.test(u))) throw new Error('A refused ID still triggered a network request')

  // A real PDB entry opens in Mol*.
  await panel.getByRole('button', { name: 'Haemoglobin (PDB)', exact: true }).click()
  await panel.getByText(/Source: https:\/\/www\.rcsb\.org\/structure\/4HHB/).waitFor({ state: 'visible', timeout: 90_000 })
  await page.waitForFunction(() => {
    const host = document.querySelector('[aria-label="Mol* 3D structure viewer"]')
    const c = host?.querySelector('canvas')
    return Boolean(c && c.width > 100 && c.height > 100)
  }, null, { timeout: 90_000 })
  const failed = await panel.getByRole('alert').count()
  if (failed) throw new Error(`Mol* reported an error: ${await panel.getByRole('alert').innerText()}`)
  if (!requests.some((u) => u.includes('/vendor/molstar/molstar.js'))) throw new Error('vendored Mol* script was not loaded')
  if (!requests.some((u) => /files\.rcsb\.org|models\.rcsb\.org|rcsb\.org/.test(u))) throw new Error('no request reached RCSB PDB')
  const fatal = pageErrors.filter((m) => !/ResizeObserver loop/.test(m))
  if (fatal.length) throw new Error(`Browser page errors: ${fatal.join(' | ')}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 2) throw new Error(`horizontal overflow ${overflow}px`)
  await panel.screenshot({ path: 'artifacts/molstar-any-structure.png' })
  Object.assign(metrics, { ok: true, overflow, rcsbRequests: requests.filter((u) => /rcsb/.test(u)).length })
  console.log('molstar-any-structure-smoke OK', JSON.stringify(metrics))
} catch (e) {
  metrics.error = e instanceof Error ? e.message : String(e)
  await page.screenshot({ path: 'artifacts/molstar-any-structure-failure.png', fullPage: false }).catch(() => {})
  console.error('molstar-any-structure-smoke FAILED:', metrics.error)
  process.exitCode = 1
} finally {
  await writeFile('artifacts/molstar-any-structure-metrics.json', JSON.stringify(metrics, null, 2))
  await browser.close()
}

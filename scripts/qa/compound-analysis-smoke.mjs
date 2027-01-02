// Browser check for "Analyse any compound" (RDKit MinimalLib) in Molecules.
// 1. a bad SMILES is refused with a reason; 2. aspirin is drawn and its
// computed properties match the values RDKit already recorded for it in
// src/lib/molecules.gen.ts; 3. nothing is uploaded while analysing.
// Run:  COMPOUND_QA_URL='http://127.0.0.1:4173/#/body-explorer?tab=molekul&folds=open' node scripts/qa/compound-analysis-smoke.mjs
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const url = process.env.COMPOUND_QA_URL || 'http://127.0.0.1:4173/#/body-explorer?tab=molekul&folds=open'
await mkdir('artifacts', { recursive: true })

const gen = await readFile(new URL('../../src/lib/molecules.gen.ts', import.meta.url), 'utf8')
const aspirinBlock = gen.slice(gen.indexOf('"id": "aspirin"'), gen.indexOf('"id": "aspirin"') + 600)
const expect = Object.fromEntries(['mass', 'logP', 'tpsa', 'hbd', 'hba', 'heavyAtoms', 'rings'].map((k) => {
  const m = new RegExp(`"${k}": ([\\d.]+)`).exec(aspirinBlock)
  if (!m) throw new Error(`molecules.gen.ts has no ${k} for aspirin`)
  return [k, Number(m[1])]
}))

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await context.addInitScript(() => {
  const account = { email: 'compound-qa@localhost.test', name: 'Compound QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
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

const metrics = { ok: false, expect }
try {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  if (res && !res.ok()) throw new Error(`Body Explorer returned HTTP ${res.status()}`)
  const panel = page.locator('section[aria-labelledby="compound-title"]')
  await panel.waitFor({ state: 'visible', timeout: 60_000 })
  // Body Exposure keeps every panel inside a closed <details> (src/shared/ui/Fold.tsx),
  // so the panel renders into the DOM but stays invisible until the fold opens; the
  // component's own escape hatch for shared links and QA is `folds=open` in the hash
  // (src/shared/ui/foldsPreference.ts), which the URL above carries. That opens every
  // fold, so the document is long and still settling while 3D panels mount, and
  // scrollIntoViewIfNeeded -- which waits for the element to stop moving -- times out.
  // Scroll in the page instead; the later fill and click auto-scroll on their own.
  await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))

  await panel.getByLabel('SMILES').fill('C1CC(')
  await panel.getByRole('button', { name: 'Analyse', exact: true }).click()
  await panel.getByRole('alert').waitFor({ state: 'visible', timeout: 60_000 })

  await panel.getByRole('button', { name: 'Aspirin', exact: true }).click()
  const result = panel.locator('[data-compound-result="v1"]')
  await result.waitFor({ state: 'visible', timeout: 90_000 })
  await result.locator('svg').first().waitFor({ state: 'visible' })

  const read = async (label) => Number((await result.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]').innerText()).replace(/[^\d.-]/g, ''))
  const got = {
    mass: await read('Molecular weight'),
    logP: await read('cLogP (computed)'),
    tpsa: await read('Polar surface area'),
    hbd: await read('H-bond donors'),
    hba: await read('H-bond acceptors'),
    heavyAtoms: await read('Heavy atoms'),
    rings: await read('Rings'),
  }
  metrics.got = got
  // hba differs by convention (Lipinski N+O count vs the stored value); compare the rest.
  for (const k of ['mass', 'logP', 'tpsa', 'hbd', 'heavyAtoms', 'rings']) {
    const tol = k === 'mass' ? 0.1 : k === 'tpsa' ? 0.2 : k === 'logP' ? 0.05 : 0
    if (Math.abs(got[k] - expect[k]) > tol) throw new Error(`${k}: browser RDKit says ${got[k]}, molecules.gen.ts says ${expect[k]}`)
  }
  if (await panel.getByRole('alert').count()) throw new Error(`panel showed an error: ${await panel.getByRole('alert').innerText()}`)
  if (posts.length) throw new Error(`compound analysis sent data out: ${posts.join(' | ')}`)
  const fatal = pageErrors.filter((m) => !/ResizeObserver loop/.test(m))
  if (fatal.length) throw new Error(`Browser page errors: ${fatal.join(' | ')}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 2) throw new Error(`horizontal overflow ${overflow}px`)
  await panel.screenshot({ path: 'artifacts/compound-analysis.png' })
  Object.assign(metrics, { ok: true, overflow })
  console.log('compound-analysis-smoke OK', JSON.stringify(metrics))
} catch (e) {
  metrics.error = e instanceof Error ? e.message : String(e)
  await page.screenshot({ path: 'artifacts/compound-analysis-failure.png' }).catch(() => {})
  console.error('compound-analysis-smoke FAILED:', metrics.error)
  process.exitCode = 1
} finally {
  await writeFile('artifacts/compound-analysis-metrics.json', JSON.stringify(metrics, null, 2))
  await browser.close()
}

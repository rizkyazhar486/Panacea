// Real-Chrome parameterized verification harness for Your Body (/tubuh) multiscale cells.
// Launches the real built app on both desktop (1440x900) and mobile (390x844), navigates each
// target organ -> scale level -> specimen chip (including DNA complexes, tissues, cells, organelles,
// proteins, Meissner tactile axons, and ScientificScaleCard Modality D/E/F slider), and records
// per-cell pass/fail evidence bound to the exact dist/build-info.json revision.
//
// Usage:
//   APP_URL=http://127.0.0.1:4177 PLAYWRIGHT_MODULE=... CHROME_PATH=... node scripts/qa/body-scale-matrix-verify.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:4177'
const OUT = process.env.MATRIX_QA_OUTPUT || '/tmp/panacea-matrix-verify'
await mkdir(OUT, { recursive: true })

const ARGS = process.env.CHROME_GL_ARGS ? process.env.CHROME_GL_ARGS.split(' ') : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']
const VP_FILTER = process.env.VP_FILTER || ''
const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
].filter((v) => !VP_FILTER || v.name.includes(VP_FILTER))

// Exact organ search terms matching Z-Anatomy atlas names (grouped by query so each organ is searched once).
const JOURNEYS = [
  // Liver (digestive: jaringan, organel, dna-rna)
  { cell: 'digestive/jaringan', query: 'Liver', pick: /^Liver(?!.*(duct|arter|vein|impres))/i, level: 'tissue', expectSpecimen: 'tissue-liver' },
  { cell: 'digestive/organel', query: 'Liver', pick: /^Liver(?!.*(duct|arter|vein|impres))/i, level: 'organelle', expectSpecimen: 'organelle-liver-crop267' },
  { cell: 'digestive/dna-rna', query: 'Liver', pick: /^Liver(?!.*(duct|arter|vein|impres))/i, level: 'molecule', chip: 'dna-hnf4a', expectSpecimen: 'dna-hnf4a', checkScientificCard: true },
  // Left ventricle (cardiovascular: jaringan, organel, dna-rna, protein)
  { cell: 'cardiovascular/jaringan', query: 'Left ventricle', pick: /^Left ventricle(?!.*lateral)/i, level: 'tissue', expectSpecimen: 'tissue-heart' },
  { cell: 'cardiovascular/organel', query: 'Left ventricle', pick: /^Left ventricle(?!.*lateral)/i, level: 'organelle', expectSpecimen: 'organelle-heart-crop423' },
  { cell: 'cardiovascular/dna-rna', query: 'Left ventricle', pick: /^Left ventricle(?!.*lateral)/i, level: 'molecule', chip: 'dna-nkx25', expectSpecimen: 'dna-nkx25', checkScientificCard: true },
  { cell: 'cardiovascular/protein', query: 'Left ventricle', pick: /^Left ventricle(?!.*lateral)/i, level: 'molecule', chip: 'hemoglobin', expectSpecimen: 'hemoglobin' },
  // Hippocampus (nervous: jaringan, sel, organel, dna-rna)
  { cell: 'nervous/jaringan', query: 'Hippocampus', pick: /^Hippocampus/i, level: 'tissue', expectSpecimen: 'tissue-hippocampus' },
  { cell: 'nervous/sel', query: 'Hippocampus', pick: /^Hippocampus/i, level: 'cell', expectSpecimen: 'cell-pyramidal-neuron-human' },
  { cell: 'nervous/organel', query: 'Hippocampus', pick: /^Hippocampus/i, level: 'organelle', expectSpecimen: 'organelle-human-pyramidal-mito' },
  { cell: 'nervous/dna-rna', query: 'Hippocampus', pick: /^Hippocampus/i, level: 'molecule', chip: 'dna-foxp2', expectSpecimen: 'dna-foxp2', checkScientificCard: true },
  // Epigastric region (integumentary-surface: jaringan, dna-rna)
  { cell: 'integumentary-surface/jaringan', query: 'Epigastric region', pick: /^Epigastric region/i, level: 'tissue', expectSpecimen: 'tissue-skin' },
  { cell: 'integumentary-surface/dna-rna', query: 'Epigastric region', pick: /^Epigastric region/i, level: 'molecule', chip: 'dna-p63', expectSpecimen: 'dna-p63', checkScientificCard: true },
  // Palm (glabrous skin -> sensory-ent/jaringan Meissner tactile corpuscle axons)
  { cell: 'sensory-ent/jaringan', query: 'Palm', pick: /^Palm/i, level: 'tissue', expectSpecimen: 'tissue-meissner' },
  // Epididymis (reproductive: jaringan, dna-rna)
  { cell: 'reproductive/jaringan', query: 'Epididymis', pick: /^Epididymis/i, level: 'tissue', expectSpecimen: 'tissue-epididymis' },
  { cell: 'reproductive/dna-rna', query: 'Epididymis', pick: /^Epididymis/i, level: 'molecule', chip: 'dna-esr1', expectSpecimen: 'dna-esr1', checkScientificCard: true },
  // Thymus (lymphatic-immune: jaringan, sel, organel, dna-rna)
  { cell: 'lymphatic-immune/jaringan', query: 'thymus', pick: /thymus/i, level: 'tissue', expectSpecimen: 'tissue-thymus' },
  { cell: 'lymphatic-immune/sel', query: 'thymus', pick: /thymus/i, level: 'cell', expectSpecimen: 'cell-ctl-mouse' },
  { cell: 'lymphatic-immune/dna-rna', query: 'thymus', pick: /thymus/i, level: 'molecule', chip: 'dna-nfkb-human', expectSpecimen: 'dna-nfkb-human', checkScientificCard: true },
  // Pancreas (endocrine: jaringan, dna-rna, protein)
  { cell: 'endocrine/jaringan', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'tissue', expectSpecimen: 'tissue-pancreas' },
  { cell: 'endocrine/dna-rna', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'molecule', chip: 'dna-hnf1a', expectSpecimen: 'dna-hnf1a', checkScientificCard: true },
  { cell: 'endocrine/protein', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'molecule', chip: 'insulin', expectSpecimen: 'insulin' },
  // Kidney (urinary: jaringan, organel, dna-rna, molekul)
  { cell: 'urinary/jaringan', query: 'Kidney', pick: /Kidney.*left/i, level: 'tissue', expectSpecimen: 'tissue-kidney' },
  { cell: 'urinary/organel', query: 'Kidney', pick: /Kidney.*left/i, level: 'organelle', expectSpecimen: 'organelle-kidney-cortex' },
  { cell: 'urinary/dna-rna', query: 'Kidney', pick: /Kidney.*left/i, level: 'molecule', chip: 'dna-wt1', expectSpecimen: 'dna-wt1', checkScientificCard: true },
  { cell: 'urinary/molekul', query: 'Kidney', pick: /Kidney.*left/i, level: 'molecule', chip: 'atp', expectSpecimen: 'atp' },
  // Superior lobe of left lung (respiratory: jaringan, sel, dna-rna, protein)
  { cell: 'respiratory/jaringan', query: 'Superior lobe of left lung', pick: /Superior lobe of left lung/i, level: 'tissue', expectSpecimen: 'tissue-alveolar-human-hpcls' },
  { cell: 'respiratory/sel', query: 'Superior lobe of left lung', pick: /Superior lobe of left lung/i, level: 'cell', expectSpecimen: 'cell-at2-pneumocyte-human' },
  { cell: 'respiratory/dna-rna', query: 'Superior lobe of left lung', pick: /Superior lobe of left lung/i, level: 'molecule', chip: 'dna-nkx21', expectSpecimen: 'dna-nkx21', checkScientificCard: true },
  { cell: 'respiratory/protein', query: 'Superior lobe of left lung', pick: /Superior lobe of left lung/i, level: 'molecule', chip: 'ace2', expectSpecimen: 'ace2' },
  // Soleus muscle (musculoskeletal: dna-rna)
  { cell: 'musculoskeletal/dna-rna', query: 'Soleus', pick: /^Soleus muscle/i, level: 'molecule', chip: 'dna-mef2a', expectSpecimen: 'dna-mef2a', checkScientificCard: true },
  // Lens (sensory-ent: dna-rna)
  { cell: 'sensory-ent/dna-rna', query: 'Lens', pick: /^Lens/i, level: 'molecule', chip: 'dna-pax6', expectSpecimen: 'dna-pax6', checkScientificCard: true },
  // Cells, organelles and proteins that no other browser check opened.
  { cell: 'cardiovascular/sel', query: 'Left ventricle', pick: /^Left ventricle(?!.*lateral)/i, level: 'cell', expectSpecimen: 'cell-ventricular-315' },
  { cell: 'digestive/sel', query: 'Liver', pick: /^Liver(?!.*(duct|arter|vein|impres))/i, level: 'cell', expectSpecimen: 'cell-hepatocyte-lean-6461' },
  { cell: 'digestive/protein', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'molecule', chip: 'amylase', expectSpecimen: 'amylase' },
  { cell: 'urinary/sel', query: 'Kidney', pick: /Kidney.*left/i, level: 'cell', expectSpecimen: 'cell-podocyte-hra' },
  { cell: 'urinary/protein', query: 'Kidney', pick: /Kidney.*left/i, level: 'molecule', chip: 'renin', expectSpecimen: 'renin' },
  { cell: 'endocrine/sel', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'cell', expectSpecimen: 'cell-beta-pancreas' },
  { cell: 'endocrine/organel', query: 'Pancreas', pick: /^Pancreas(?!.*(duct|arter))/i, level: 'organelle', expectSpecimen: 'organelle-beta-granules' },
  { cell: 'respiratory/organel', query: 'Superior lobe of left lung', pick: /Superior lobe of left lung/i, level: 'organelle', expectSpecimen: 'organelle-airway-nuclei' },
  { cell: 'reproductive/organel', query: 'Epididymis', pick: /^Epididymis/i, level: 'organelle', expectSpecimen: 'organelle-epididymis-nuclei' },
  { cell: 'musculoskeletal/jaringan', query: 'Soleus', pick: /^Soleus muscle/i, level: 'tissue', expectSpecimen: 'tissue-skeletal-muscle' },
  { cell: 'musculoskeletal/organel', query: 'Soleus', pick: /^Soleus muscle/i, level: 'organelle', expectSpecimen: 'organelle-muscle-human' },
  { cell: 'musculoskeletal/protein', query: 'Soleus', pick: /^Soleus muscle/i, level: 'molecule', chip: 'myoglobin', expectSpecimen: 'myoglobin' },
  { cell: 'musculoskeletal/sel', query: 'Femur', pick: /^Femur/i, level: 'cell', expectSpecimen: 'cell-chondrocyte-sibole' },
  { cell: 'sensory-ent/sel', query: 'Palm', pick: /^Palm/i, level: 'cell', expectSpecimen: 'cell-lamellar' },
  { cell: 'sensory-ent/organel', query: 'Palm', pick: /^Palm/i, level: 'organelle', expectSpecimen: 'organelle-meissner-nuclei' },
  { cell: 'sensory-ent/protein', query: 'Lens', pick: /^Lens/i, level: 'molecule', chip: 'crystallin', expectSpecimen: 'crystallin' },
  { cell: 'integumentary-surface/sel', query: 'Epigastric region', pick: /^Epigastric region/i, level: 'cell', expectSpecimen: 'cell-csc' },
  { cell: 'integumentary-surface/organel', query: 'Epigastric region', pick: /^Epigastric region/i, level: 'organelle', expectSpecimen: 'organelle-skin-nuclei' },
]

const FILTER = process.env.CELL_FILTER ? new Set(process.env.CELL_FILTER.split(',')) : null
const activeJourneys = FILTER ? JOURNEYS.filter((j) => FILTER.has(j.cell)) : JOURNEYS

const sessionInit = () => {
  const account = { email: 'matrix-qa@localhost.test', name: 'Matrix QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
  const today = new Date()
  localStorage.setItem('pmd-quote-seen-date', `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`)
}

async function waitAtlas(page) {
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-atlas-stage]')
    return Boolean(stage && (stage.querySelector('canvas') || /could not start 3D|could not be prepared/.test(stage.textContent ?? '')))
  }, null, { timeout: 90_000 })
  await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((n) => /Loading anatomy/.test(n.textContent ?? '')), null, { timeout: 120_000 })
}

async function openInspector(page, vp) {
  if (!vp.isMobile) return
  const sheet = page.locator('[data-atlas-sheet]')
  if (!(await sheet.count())) return
  for (let i = 0; i < 3 && (await sheet.getAttribute('data-atlas-sheet')) !== 'full'; i += 1) {
    await sheet.locator('button[aria-expanded]').first().click({ force: true })
    await page.waitForTimeout(220)
  }
}

async function closeInspector(page, vp) {
  if (!vp.isMobile) return
  const sheet = page.locator('[data-atlas-sheet]')
  if (!(await sheet.count())) return
  for (let i = 0; i < 3 && (await sheet.getAttribute('data-atlas-sheet')) === 'full'; i += 1) {
    await sheet.locator('button[aria-expanded]').first().click({ force: true })
    await page.waitForTimeout(200)
  }
}

async function pickStructure(page, vp, query, pickRe) {
  await closeInspector(page, vp)
  if (vp.isMobile) {
    const more = page.locator('[data-atlas-more]')
    if ((await more.count()) && (await more.getAttribute('aria-pressed')) !== 'true') {
      await more.click({ force: true })
      await page.waitForTimeout(200)
    }
  }
  const box = page.locator('[data-atlas-search] input[role="searchbox"]')
  if (!(await box.isVisible().catch(() => false))) {
    const searchBtn = page.locator('button[aria-label="Search a structure"], [data-atlas-search] button').first()
    if (await searchBtn.count()) await searchBtn.click({ force: true })
  }
  await box.waitFor({ state: 'visible', timeout: 20_000 })
  await box.click({ force: true })
  await page.waitForTimeout(250)
  await box.fill('')
  await box.type(query, { delay: 15 })
  const panel = page.locator('[role="group"][aria-label="Matching structures"]')
  await panel.waitFor({ state: 'visible', timeout: 20_000 })
  const hit = panel.locator('button').filter({ hasText: pickRe })
  try {
    await hit.first().waitFor({ state: 'visible', timeout: 15_000 })
  } catch (e) {
    const texts = await panel.locator('button').allTextContents().catch(() => [])
    throw new Error(`No hit matching ${pickRe} for "${query}". Got: ${JSON.stringify(texts.slice(0, 8))}`)
  }
  await hit.first().click({ force: true })
  await page.waitForTimeout(400)
}

let buildInfo = {}
try {
  buildInfo = JSON.parse(readFileSync(resolve('dist/build-info.json'), 'utf8'))
} catch {}

const results = []
for (const vp of VIEWPORTS) {
  const browser = await chromium.launch({
    headless: true,
    args: ARGS,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  })
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.deviceScaleFactor,
    isMobile: vp.isMobile,
    hasTouch: vp.isMobile,
  })
  context.setDefaultTimeout(60_000)
  await context.addInitScript(sessionInit)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))

  try {
    await page.goto(`${APP_URL}/#/tubuh`, { waitUntil: 'domcontentloaded' })
    await waitAtlas(page)

    let lastQuery = null
    for (const j of activeJourneys) {
      const start = Date.now()
      try {
        if (lastQuery !== j.query) {
          await closeInspector(page, vp)
          await page.locator('select[data-scale-picker]').selectOption('body', { force: true })
          await page.waitForTimeout(300)
          await pickStructure(page, vp, j.query, j.pick)
          lastQuery = j.query
        }
        await closeInspector(page, vp)
        await page.locator('select[data-scale-picker]').selectOption(j.level, { force: true })
        await page.waitForTimeout(250)
        if (j.tissueChip) {
          await page.locator(`button[data-tissue="${j.tissueChip}"]`).click({ force: true })
          await page.waitForTimeout(250)
        }
        if (j.chip) {
          await page.locator(`button[data-molecule="${j.chip}"]`).click({ force: true })
          await page.waitForTimeout(250)
        }
        await page.waitForFunction(
          (spec) => {
            const el = document.querySelector('[data-scale-viewer]')
            return Boolean(el && el.getAttribute('data-scale-viewer') === spec && el.getAttribute('data-scale-status') !== 'loading')
          },
          j.expectSpecimen,
          { timeout: 60_000 },
        )
        await openInspector(page, vp)
        const info = await page.evaluate(() => {
          const viewer = document.querySelector('[data-scale-viewer]')
          const canvas = viewer?.querySelector('canvas')
          const rect = canvas?.getBoundingClientRect()
          const prov = document.querySelector('[data-scale-provenance]')?.textContent?.trim() ?? ''
          const src = document.querySelector('[data-scale-source]')?.getAttribute('data-scale-source') ?? ''
          const card = document.querySelector('[data-scientific-scale-card]')?.getAttribute('data-scientific-scale-card') ?? ''
          const overflow = document.documentElement.scrollWidth > window.innerWidth + 2
          return {
            specimen: viewer?.getAttribute('data-scale-viewer') ?? null,
            status: viewer?.getAttribute('data-scale-status') ?? null,
            canvasW: rect ? Math.round(rect.width) : 0,
            canvasH: rect ? Math.round(rect.height) : 0,
            prov,
            src,
            card,
            overflow,
          }
        })
        let sliderOk = true
        if (j.checkScientificCard) {
          const sum = page.locator('[data-scientific-scale-card] summary').first()
          if (await sum.count()) {
            const cardEl = page.locator('[data-scientific-scale-card]').first()
            const isOpen = await cardEl.evaluate((el) => el.hasAttribute('open'))
            if (!isOpen) await sum.click({ force: true })
            await page.waitForTimeout(100)
            const range = cardEl.locator('input[type="range"]').first()
            if (await range.count()) {
              const beforeText = await cardEl.textContent()
              const minV = Number(await range.getAttribute('min'))
              const maxV = Number(await range.getAttribute('max'))
              const curV = Number(await range.inputValue())
              const targetV = Math.abs(curV - minV) > Math.abs(maxV - curV) ? minV : maxV
              await range.fill(String(targetV))
              await page.waitForTimeout(80)
              const afterText = await cardEl.textContent()
              sliderOk = Boolean(beforeText && afterText && beforeText !== afterText)
            } else {
              sliderOk = false
            }
          } else {
            sliderOk = false
          }
        }
        const ok = info.status === 'ready' && info.specimen === j.expectSpecimen && info.canvasW > 50 && info.canvasH > 50 && info.prov.length > 10 && info.src === j.expectSpecimen && !info.overflow && sliderOk
        results.push({ viewport: vp.name, cell: j.cell, expected: j.expectSpecimen, ok, ms: Date.now() - start, sliderOk, ...info })
        console.log(`${ok ? 'PASS' : 'FAIL'} [${vp.name}] ${j.cell} -> ${info.specimen} (${info.status}, ${info.canvasW}x${info.canvasH}, prov=${info.prov.length}, src=${info.src}, overflow=${info.overflow}, slider=${sliderOk}, ${Date.now() - start}ms)`)
      } catch (err) {
        results.push({ viewport: vp.name, cell: j.cell, expected: j.expectSpecimen, ok: false, ms: Date.now() - start, error: String(err).slice(0, 240) })
        console.log(`FAIL [${vp.name}] ${j.cell} -> ${String(err).slice(0, 140)}`)
        lastQuery = null
      }
    }
  } finally {
    if (pageErrors.length) console.log(`PAGE_ERRORS [${vp.name}]:`, pageErrors)
    await context.close()
    await browser.close()
  }
}

const report = { buildInfo, total: results.length, passed: results.filter((r) => r.ok).length, results }
await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(`SUMMARY: ${report.passed}/${report.total} passed -> ${OUT}/report.json`)
if (report.passed !== report.total) process.exitCode = 1

// Real-Chrome dual-viewport (1440x900 + 390x844) verifier for the remaining testable
// Body Biological Matrix cells across /#/tubuh and /#/fitness-hub?view=body-exposure:
//   - granules : endocrine/organel (organelle-beta-granules.glb)
//   - layers   : all 11 */sistem-organ (7 public/anatomy/*.glb files via DepthRail)
//   - suborgan : all 11 */suborgan (CompleteOrganAtlasStage GLBs)
//   - protein  : remaining 4 */protein (1rex.pdb, htt.pdb + apoe.pdb, brca1.pdb, 4zry.pdb)
//   - molecule : all 10 */molekul (PubChem 3D SDF conformers in MolecularChemistryStage)
//   - smoke    : integrated Release B route smoke (Life 3D, Biomechanics, Quantum, Pharmacology, Robotics)
//
// Usage:
//   APP_URL=http://127.0.0.1:4177 PLAYWRIGHT_MODULE=... CHROME_PATH=... \
//   VP_FILTER=desktop|mobile SUITE_FILTER=granules,layers,suborgan,protein,molecule,smoke \
//   node scripts/qa/body-remaining-cells-verify.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:4177'
const OUT = process.env.REMAINING_QA_OUTPUT || '/tmp/panacea-remaining-verify'
await mkdir(OUT, { recursive: true })

const ARGS = process.env.CHROME_GL_ARGS ? process.env.CHROME_GL_ARGS.split(' ') : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']
const VP_FILTER = process.env.VP_FILTER || ''
const SUITE_FILTER = process.env.SUITE_FILTER ? new Set(process.env.SUITE_FILTER.split(',')) : null
const want = (name) => !SUITE_FILTER || SUITE_FILTER.has(name)

const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
].filter((v) => !VP_FILTER || v.name.includes(VP_FILTER))

const sessionInit = () => {
  try {
    const account = { email: 'matrix-qa@localhost.test', name: 'Matrix QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
    localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
    localStorage.setItem('panacea_onboarded_v1', '1')
    localStorage.setItem('panacea_assessment_prompt_v1', '1')
    const today = new Date()
    localStorage.setItem('pmd-quote-seen-date', `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`)
  } catch {}
}

const LAYER_STOP_FILES = [
  { stop: 0, file: 'surface.glb', systems: ['integumentary-surface'] },
  { stop: 1, file: 'muscular.glb', systems: ['musculoskeletal'] },
  { stop: 2, file: 'cardiovascular.glb', systems: ['cardiovascular'] },
  { stop: 3, file: 'nervous.glb', systems: ['nervous', 'sensory-ent'] },
  { stop: 4, file: 'lymphoid.glb', systems: ['lymphatic-immune'] },
  { stop: 5, file: 'visceral.glb', systems: ['respiratory', 'digestive', 'urinary', 'endocrine', 'reproductive'] },
  { stop: 6, file: 'skeletal.glb', systems: [] },
]
const SUB_FILTER = process.env.SUB_FILTER ? new Set(process.env.SUB_FILTER.split(',')) : null
const MOL_FILTER = process.env.MOL_FILTER ? new Set(process.env.MOL_FILTER.split(',')) : null
const STOP_FILTER = process.env.STOP_FILTER ? new Set(process.env.STOP_FILTER.split(',').map(Number)) : null

const SUBORGANS = [
  { cell: 'urinary/suborgan', group: 'Liver · GI · Kidney · Urinary', label: 'Ginjal (Kidney · Ren)', file: 'atlas/nefrologi.glb' },
  { cell: 'digestive/suborgan', group: 'Liver · GI · Kidney · Urinary', label: 'Lambung & Saluran Cerna (GI)', file: 'atlas/gastro.glb' },
  { cell: 'lymphatic-immune/suborgan', group: 'Brain · Spine · Immune · Endocrine', label: 'Sistem Imun, Limpa & Limfe', file: 'atlas/imunologi.glb' },
  { cell: 'cardiovascular/suborgan', group: 'Heart · Lungs · Airway', label: 'Jantung (Heart · Cor)', file: 'atlas/jantung-ruang.glb' },
  { cell: 'respiratory/suborgan', group: 'Heart · Lungs · Airway', label: 'Paru · HRA perempuan', file: 'atlas/paru-hra-female.glb' },
  { cell: 'nervous/suborgan', group: 'Brain · Spine · Immune · Endocrine', label: 'Otak & Saraf Kranial (Brain)', file: 'atlas/neurologi.glb' },
  { cell: 'musculoskeletal/suborgan', group: 'Skin · Ortho · Reproductive', label: 'Rangka & Sendi (Orthopedics)', file: 'atlas/ortopedi.glb' },
  { cell: 'endocrine/suborgan', group: 'Head · Eye · Ear · ENT · Thyroid', label: 'Kelenjar Tiroid (Thyroid)', file: 'atlas/tiroid.glb' },
  { cell: 'reproductive/suborgan', group: 'Skin · Ortho · Reproductive', label: 'Reproduksi Wanita (OBGYN)', file: 'atlas/obgin.glb' },
  { cell: 'sensory-ent/suborgan', group: 'Head · Eye · Ear · ENT · Thyroid', label: 'Mata (Eye · Oculus)', file: 'atlas/mata.glb' },
  { cell: 'integumentary-surface/suborgan', group: 'Skin · Ortho · Reproductive', label: 'Kulit (Skin · Integument)', file: 'atlas/kulit.glb' },
]

const PROTEINS = [
  { cell: 'lymphatic-immune/protein', kind: 'tab', name: 'Lysozyme', file: 'struktur/1rex.pdb' },
  { cell: 'nervous/protein', kind: 'gene', name: 'HTT', file: 'struktur/htt.pdb', also: { kind: 'gene', name: 'APOE', file: 'struktur/apoe.pdb' } },
  { cell: 'reproductive/protein', kind: 'gene', name: 'BRCA1', file: 'struktur/brca1.pdb' },
  { cell: 'integumentary-surface/protein', kind: 'tab', name: 'Keratin (4ZRY, arch.)', file: 'struktur/4zry.pdb' },
]

const MOLECULES = [
  { cell: 'digestive/molekul', id: 'glucose', label: 'Glucose', file: 'molecules/glucose.sdf' },
  { cell: 'lymphatic-immune/molekul', id: 'histamine', label: 'Histamine', file: 'molecules/histamine.sdf' },
  { cell: 'cardiovascular/molekul', id: 'cholesterol', label: 'Cholesterol', file: 'molecules/cholesterol.sdf' },
  { cell: 'respiratory/molekul', id: 'oxygen', label: 'O₂', file: 'molecules/oxygen.sdf' },
  { cell: 'nervous/molekul', id: 'dopamine', label: 'Dopamine', file: 'molecules/dopamine.sdf' },
  { cell: 'musculoskeletal/molekul', id: 'lactate', label: 'L-Lactate', file: 'molecules/lactate.sdf' },
  { cell: 'endocrine/molekul', id: 'cortisol', label: 'Cortisol', file: 'molecules/cortisol.sdf' },
  { cell: 'reproductive/molekul', id: 'estradiol', label: 'Estradiol', file: 'molecules/estradiol.sdf' },
  { cell: 'sensory-ent/molekul', id: 'retinal', label: 'all-trans-Retinal', file: 'molecules/retinal.sdf' },
  { cell: 'integumentary-surface/molekul', id: 'cholecalciferol', label: 'Vitamin D₃', file: 'molecules/cholecalciferol.sdf' },
]

const SMOKE_ROUTES = [
  { name: 'life-continuum', hash: '#/fitness-hub?view=life-continuum', check: () => Boolean(document.querySelector('canvas') || document.body.innerText.includes('Life')) },
  { name: 'biomechanics', hash: '#/fitness-hub?view=body-exposure&domain=biomechanics', check: () => /biomechan|gait|motion/i.test(document.body.innerText) },
  { name: 'quantum-element', hash: '#/fitness-hub?view=body-exposure&domain=quantum-element', check: () => /quantum|element|orbital/i.test(document.body.innerText) },
  { name: 'pharmacology', hash: '#/fitness-hub?view=body-exposure&domain=pharmacology', check: () => /pharmacol|drug|target/i.test(document.body.innerText) },
  { name: 'robotics-anesthesia', hash: '#/fitness-hub?view=body-exposure&domain=robotics-anesthesia', check: () => /robot|anesthesia|rcm/i.test(document.body.innerText) },
]

function isIgnorableError(msg) {
  return /favicon|net::ERR_ABORTED|AbortError|fonts\.googleapis|fonts\.gstatic|ResizeObserver loop/i.test(msg)
}

async function openAtlas(page) {
  await page.goto('about:blank')
  await page.goto(`${APP_URL}/#/tubuh`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-atlas-stage]')
    return Boolean(stage && (stage.querySelector('canvas') || /could not start 3D/.test(stage.textContent ?? '')))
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

const buildInfo = JSON.parse(readFileSync(resolve('dist/build-info.json'), 'utf8'))
const report = { buildInfo, startedAt: new Date().toISOString(), viewports: {} }

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ARGS,
})

try {
  for (const vp of VIEWPORTS) {
    const vpRes = { granules: null, layers: {}, suborgan: {}, protein: {}, molecule: {}, smoke: {}, consoleErrors: [], pageErrors: [] }
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, deviceScaleFactor: vp.deviceScaleFactor })
    await ctx.addInitScript(sessionInit)
    const page = await ctx.newPage()
    const okUrls = new Map()
    page.on('response', (res) => {
      if (res.status() === 200) {
        const u = res.url()
        okUrls.set(u.replace(APP_URL, ''), Number(res.headers()['content-length'] || 0) || 1)
      }
    })
    page.on('pageerror', (err) => { if (!isIgnorableError(String(err))) vpRes.pageErrors.push(String(err)) })
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const t = msg.text()
        if (!isIgnorableError(t)) vpRes.consoleErrors.push(t)
      }
    })
    const hasAsset = (needle) => [...okUrls.keys()].some((k) => k.includes(needle))
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    const canvasOk = (sel = 'canvas') => page.evaluate((s) => {
      const els = [...document.querySelectorAll(s)]
      return els.some((c) => { const r = c.getBoundingClientRect(); return r.width >= 40 && r.height >= 40 })
    }, sel)

    // 1. GRANULES (endocrine/organel)
    if (want('granules')) {
      const t0 = Date.now()
      try {
        await openAtlas(page)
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
        await box.type('Pancreas', { delay: 15 })
        const panel = page.locator('[role="group"][aria-label="Matching structures"]')
        await panel.waitFor({ state: 'visible', timeout: 20_000 })
        const opt = panel.locator('button').filter({ hasText: /^Pancreas(?!.*(duct|arter))/i }).first()
        await opt.waitFor({ state: 'visible', timeout: 15_000 })
        await opt.click({ force: true })
        await page.waitForTimeout(600)
        await openInspector(page, vp)
        const picker = page.locator('[data-scale-picker]').first()
        await picker.selectOption('organelle')
        await page.waitForSelector('[data-scale-source="organelle-beta-granules"]', { timeout: 60_000 })
        await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((n) => /Loading/i.test(n.textContent ?? '')), null, { timeout: 60_000 })
        const ov = await overflow()
        const cv = await canvasOk('[data-atlas-stage] canvas, canvas')
        const loaded = hasAsset('organelle-beta-granules.glb')
        vpRes.granules = { cell: 'endocrine/organel', pass: loaded && cv && !ov, loaded, canvas: cv, overflow: ov, ms: Date.now() - t0 }
        console.log(`[${vp.name}] granules -> ${vpRes.granules.pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.granules))
      } catch (e) {
        vpRes.granules = { cell: 'endocrine/organel', pass: false, error: String(e), ms: Date.now() - t0 }
        console.log(`[${vp.name}] granules -> FAIL: ${e}`)
      }
    }

    // 2. LAYERS (11 */sistem-organ via DepthRail stops 0..6)
    if (want('layers')) {
      try {
        await openAtlas(page)
        await openInspector(page, vp)
        // Prefer 'Focus' mode so each depth loads only that layer + skeletal frame (avoids 25 MB peeled stall in SwiftShader).
        const focusBtn = page.getByRole('radio', { name: /^Focus$/i }).first()
        if (await focusBtn.count()) await focusBtn.click({ force: true }).catch(() => {})
        await closeInspector(page, vp)
        for (const item of LAYER_STOP_FILES) {
          if (STOP_FILTER && !STOP_FILTER.has(item.stop)) continue
          const t0 = Date.now()
          const btn = page.locator(`[data-depth-stop="${item.stop}"]`).first()
          await btn.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
          await btn.click({ force: true })
          await page.waitForFunction(
            () => ![...document.querySelectorAll('[role="status"]')].some((n) => /Loading anatomy/.test(n.textContent ?? '')),
            null,
            { timeout: 120_000 },
          )
          await page.waitForTimeout(700)
          const loaded = hasAsset(`/anatomy/${item.file}`)
          const cv = await canvasOk('[data-atlas-stage] canvas, canvas')
          const ov = await overflow()
          vpRes.layers[item.file] = { stop: item.stop, systems: item.systems, pass: loaded && cv && !ov, loaded, canvas: cv, overflow: ov, ms: Date.now() - t0 }
          console.log(`[${vp.name}] layer ${item.stop} (${item.file}) -> ${vpRes.layers[item.file].pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.layers[item.file]))
        }
      } catch (e) {
        vpRes.layers._error = String(e)
        console.log(`[${vp.name}] layers ERROR: ${e}`)
      }
    }

    // 3. SUBORGAN (11 */suborgan via CompleteOrganAtlasStage)
    if (want('suborgan')) {
      try {
        await page.goto(`${APP_URL}/#/fitness-hub?view=body-exposure&domain=anatomy`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
        await page.waitForSelector('[data-body-scale-ladder="v2"]', { timeout: 60_000 })
        await page.getByRole('tab', { name: /^Structure$/i }).first().click({ force: true }).catch(() => {})
        await page.waitForTimeout(300)
        await page.locator('[data-body-scale-ladder="v2"]').getByRole('button', { name: /^Organ$/i }).click({ force: true })
        await page.waitForSelector('[data-complete-organ-atlas="v1"]', { timeout: 60_000 })
        const atlas = page.locator('[data-complete-organ-atlas="v1"]')
        for (const item of SUBORGANS) {
          if (SUB_FILTER && !SUB_FILTER.has(item.cell)) continue
          const t0 = Date.now()
          try {
            const gTab = atlas.getByRole('tab', { name: item.group, exact: true })
            await gTab.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
            await gTab.click({ force: true })
            await page.waitForTimeout(250)
            const oBtn = atlas.getByRole('button', { name: item.label, exact: true })
            await oBtn.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
            await oBtn.click({ force: true })
            await page.waitForFunction(
              (f) => performance.getEntriesByType('resource').some((r) => r.name.includes(f) && (r.responseStatus === 200 || r.responseStatus === undefined || r.responseStatus === 0)),
              item.file,
              { timeout: 60_000 },
            )
            await page.waitForTimeout(700)
            const loaded = hasAsset(item.file)
            const cv = await canvasOk('[data-complete-organ-atlas="v1"] canvas')
            const ov = await overflow()
            vpRes.suborgan[item.cell] = { file: item.file, pass: loaded && cv && !ov, loaded, canvas: cv, overflow: ov, ms: Date.now() - t0 }
            console.log(`[${vp.name}] suborgan ${item.cell} (${item.file}) -> ${vpRes.suborgan[item.cell].pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.suborgan[item.cell]))
          } catch (e) {
            vpRes.suborgan[item.cell] = { file: item.file, pass: false, error: String(e), ms: Date.now() - t0 }
            console.log(`[${vp.name}] suborgan ${item.cell} -> FAIL: ${e}`)
          }
        }
      } catch (e) {
        vpRes.suborgan._error = String(e)
        console.log(`[${vp.name}] suborgan ERROR: ${e}`)
      }
    }

    // 4. PROTEIN (4 remaining */protein via AlphaGenomeAtlas)
    if (want('protein')) {
      try {
        await page.goto(`${APP_URL}/#/fitness-hub?view=body-exposure&domain=genome`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
        await page.waitForSelector('[data-genome-structure-viewer="v3"]', { timeout: 60_000 })
        const ag = page.locator('[data-genome-structure-viewer="v3"]')
        const clickEntry = async (spec) => {
          if (spec.kind === 'tab') {
            await ag.getByRole('tab', { name: spec.name, exact: true }).click({ force: true })
          } else {
            await ag.getByRole('tab', { name: 'Protein', exact: true }).click({ force: true })
            await page.waitForTimeout(150)
            await ag.getByRole('button', { name: new RegExp(`^${spec.name}\\b`) }).first().click({ force: true })
          }
          await page.waitForFunction(
            (f) => performance.getEntriesByType('resource').some((r) => r.name.includes(f)),
            spec.file,
            { timeout: 60_000 },
          )
          await page.waitForTimeout(900)
          const loaded = hasAsset(spec.file)
          const cv = await canvasOk('[data-genome-structure-viewer="v3"] canvas')
          return { file: spec.file, loaded, canvas: cv, pass: loaded && cv }
        }
        for (const item of PROTEINS) {
          const t0 = Date.now()
          try {
            const first = await clickEntry(item)
            const second = item.also ? await clickEntry(item.also) : null
            const ov = await overflow()
            const pass = first.pass && (!second || second.pass) && !ov
            vpRes.protein[item.cell] = { pass, overflow: ov, first, second, ms: Date.now() - t0 }
            console.log(`[${vp.name}] protein ${item.cell} -> ${pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.protein[item.cell]))
          } catch (e) {
            vpRes.protein[item.cell] = { pass: false, error: String(e), ms: Date.now() - t0 }
            console.log(`[${vp.name}] protein ${item.cell} -> FAIL: ${e}`)
          }
        }
      } catch (e) {
        vpRes.protein._error = String(e)
        console.log(`[${vp.name}] protein ERROR: ${e}`)
      }
    }

    // 5. MOLECULE (10 */molekul via MolecularChemistryStage)
    if (want('molecule')) {
      try {
        await page.goto(`${APP_URL}/#/fitness-hub?view=body-exposure&domain=anatomy`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
        await page.waitForSelector('[data-body-scale-ladder="v2"]', { timeout: 60_000 })
        await page.getByRole('tab', { name: /^Structure$/i }).first().click({ force: true }).catch(() => {})
        await page.waitForTimeout(200)
        await page.locator('[data-body-scale-ladder="v2"]').getByRole('button', { name: /^Molecules$/i }).click({ force: true })
        await page.waitForSelector('[data-molecular-chemistry-stage="v3"]', { timeout: 60_000 })
        const mol = page.locator('[data-molecular-chemistry-stage="v3"]')
        await mol.getByRole('tab', { name: /All \(25 3D\)/i }).click({ force: true })
        await page.waitForTimeout(300)
        for (const item of MOLECULES) {
          if (MOL_FILTER && !MOL_FILTER.has(item.id)) continue
          const t0 = Date.now()
          try {
            const esc = item.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            const mBtn = mol.getByRole('group', { name: 'Choose a compound' }).getByRole('button', { name: new RegExp(`^${esc}`) }).first()
            await mBtn.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
            await mBtn.click({ force: true })
            await page.waitForSelector(`[data-molecule-selected="${item.id}"]`, { timeout: 30_000 })
            await page.waitForFunction(
              (f) => performance.getEntriesByType('resource').some((r) => r.name.includes(f)),
              item.file,
              { timeout: 30_000 },
            )
            await page.waitForFunction(
              () => /Molar Mass/i.test(document.querySelector('[data-molecular-chemistry-stage="v3"]')?.textContent ?? ''),
              null,
              { timeout: 30_000 },
            )
            await page.waitForTimeout(450)
            const loaded = hasAsset(item.file)
            const cv = await canvasOk('[data-molecular-chemistry-stage="v3"] canvas')
            const ov = await overflow()
            vpRes.molecule[item.cell] = { id: item.id, file: item.file, pass: loaded && cv && !ov, loaded, canvas: cv, overflow: ov, ms: Date.now() - t0 }
            console.log(`[${vp.name}] molecule ${item.cell} (${item.id}) -> ${vpRes.molecule[item.cell].pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.molecule[item.cell]))
          } catch (e) {
            vpRes.molecule[item.cell] = { id: item.id, file: item.file, pass: false, error: String(e), ms: Date.now() - t0 }
            console.log(`[${vp.name}] molecule ${item.cell} (${item.id}) -> FAIL: ${e}`)
          }
        }
      } catch (e) {
        vpRes.molecule._error = String(e)
        console.log(`[${vp.name}] molecule ERROR: ${e}`)
      }
    }

    // 6. SMOKE (Release B integrated routes)
    if (want('smoke')) {
      for (const route of SMOKE_ROUTES) {
        const t0 = Date.now()
        try {
          await page.goto(`${APP_URL}/${route.hash}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
          await page.waitForTimeout(1800)
          const ok = await page.evaluate(route.check)
          const ov = await overflow()
          vpRes.smoke[route.name] = { pass: ok && !ov, ok, overflow: ov, ms: Date.now() - t0 }
          console.log(`[${vp.name}] smoke ${route.name} -> ${vpRes.smoke[route.name].pass ? 'PASS' : 'FAIL'}`, JSON.stringify(vpRes.smoke[route.name]))
        } catch (e) {
          vpRes.smoke[route.name] = { pass: false, error: String(e), ms: Date.now() - t0 }
          console.log(`[${vp.name}] smoke ${route.name} -> FAIL: ${e}`)
        }
      }
    }

    report.viewports[vp.name] = vpRes
    await ctx.close()
  }
} finally {
  await browser.close()
}

report.finishedAt = new Date().toISOString()
await writeFile(resolve(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(`Saved report to ${resolve(OUT, 'report.json')}`)

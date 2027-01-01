// Your Body (/tubuh): tap an organ, go down to Molecule, and see a protein that really belongs to that organ.
//
// Every protein is reached the way a person reaches it: search the structure, pick it, choose the level, press the chip.
// Presses are real touches on the phone and real mouse clicks on desktop, made only where a hit test finds the target.
// Fails when a protein does not load, when its chip is covered, when an organ offers another organ's protein, or when the
// card does not say where the protein was found. Software WebGL (SwiftShader): says nothing about speed on a phone.
// With ATLAS_QA_PRINT=1 the pictures are printed to the log as base64 between "==ATLAS-IMG <name>==" markers.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const OUT = process.env.PROTEIN_QA_OUTPUT || '/tmp/panacea-organ-proteins'
const BASE = process.env.AFTER_URL || 'http://127.0.0.1:5180'
const PRINT = process.env.ATLAS_QA_PRINT === '1'
await mkdir(OUT, { recursive: true })

const SCREENS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
].filter((screen) => !process.env.PROTEIN_QA_SCREEN || screen.name === process.env.PROTEIN_QA_SCREEN)
assert.ok(SCREENS.length > 0, `no screen named ${process.env.PROTEIN_QA_SCREEN}`)
/** A result reads as one word with its layer ("PancreasOrgans"), so the names match from the start, not to a word end. */
/** Typed text, the result to pick, the protein, and what the level shows before anything is pressed. */
const ORGANS = [
  { query: 'Kidney', hit: /^Kidney.*left/i, protein: 'renin', first: 'atp' },
  { query: 'Pancreas', hit: /^Pancreas/i, protein: 'amylase', first: 'insulin' },
  { query: 'Soleus muscle', hit: /Soleus muscle/i, protein: 'myoglobin', first: 'actin' },
  { query: 'Superior lobe of left lung', hit: /Superior lobe of left lung/i, protein: 'ace2', first: 'ace2' },
  { query: 'Duodenum', hit: /Duodenum/i, protein: 'ace2', first: 'ace2' },
  { query: 'Lens', hit: /^Lens/i, protein: 'crystallin', first: 'crystallin' },
  { query: 'Lacrimal gland', hit: /Lacrimal gland/i, protein: 'lysozyme', first: 'lysozyme' },
  { query: 'Parotid gland', hit: /Parotid gland/i, protein: 'lysozyme', first: 'lysozyme' },
]
const OWN = new Set(ORGANS.map((o) => o.protein))

const session = () => {
  const account = { email: 'body-protein-qa@localhost.test', name: 'Body Protein QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
  const today = new Date()
  localStorage.setItem('pmd-quote-seen-date', `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`)
}

async function press(page, locator, screen, label) {
  const target = locator.first()
  await target.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }))
  let box = await target.boundingBox()
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(150)
    const next = await target.boundingBox()
    if (box && next && Math.abs(next.x - box.x) < 0.5 && Math.abs(next.y - box.y) < 0.5) break
    box = next
  }
  assert.ok(box, `${label}: not on screen`)
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const covered = await target.evaluate((el, [px, py]) => {
    const top = document.elementFromPoint(px, py)
    return top && (top === el || el.contains(top)) ? null : top?.outerHTML.slice(0, 140) ?? 'nothing'
  }, [x, y])
  assert.equal(covered, null, `${label}: covered at ${Math.round(x)},${Math.round(y)} by ${covered}`)
  if (screen.isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

async function pick(page, screen, { query, hit }) {
  if (screen.isMobile) {
    const more = page.locator('[data-atlas-more]')
    if ((await more.count()) && (await more.getAttribute('aria-pressed')) !== 'true') await press(page, more, screen, 'More')
  }
  const box = page.locator('[data-atlas-search] input[role="searchbox"]')
  if (!(await box.count())) await press(page, page.locator('button[aria-label="Search a structure"]'), screen, 'open search')
  await box.waitFor({ state: 'visible' })
  await press(page, box, screen, 'search field')
  await box.fill('')
  await page.keyboard.type(query, { delay: 15 })
  const result = page.locator('[role="group"][aria-label="Matching structures"] button').filter({ hasText: hit })
  await result.first().waitFor({ state: 'visible' })
  await press(page, result, screen, `result ${query}`)
  await page.waitForTimeout(800)
}

// The native picker opens outside the page, so the level is set directly; everything else is pressed.
async function level(page, value) {
  await page.locator('select[data-scale-picker]').selectOption(value, { force: true })
  await page.waitForTimeout(400)
}
async function loaded(page, id) {
  await page.waitForFunction((want) => {
    const viewer = document.querySelector('[data-scale-viewer]')
    return viewer?.getAttribute('data-scale-viewer') === want && viewer.getAttribute('data-scale-status') !== 'loading'
  }, id, { timeout: 90_000 })
  assert.equal(await page.locator('[data-scale-viewer]').getAttribute('data-scale-status'), 'ready', `${id}: loads`)
}

const evidence = []
for (const screen of SCREENS) {
  const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) })
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor, isMobile: screen.isMobile, hasTouch: screen.isMobile })
  context.setDefaultTimeout(120_000)
  await context.addInitScript(session)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let at = 'open the page'
  const shot = async (name) => {
    const image = await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 55, scale: 'css', animations: 'disabled' })
    if (!PRINT) return
    console.log(`==ATLAS-IMG ${name}==`)
    for (let i = 0, text = image.toString('base64'); i < text.length; i += 4000) console.log(text.slice(i, i + 4000))
    console.log(`==ATLAS-END ${name}==`)
  }
  try {
    await page.goto(`${BASE}/#/tubuh`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-atlas-stage] canvas').first().waitFor({ timeout: 90_000 })
    await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((n) => /Loading anatomy/.test(n.textContent ?? '')), null, { timeout: 120_000 })
    for (const organ of ORGANS) {
      at = organ.query
      await pick(page, screen, organ)
      await level(page, 'molecule')
      await loaded(page, organ.first)
      const chips = page.locator('[data-scale-molecules] [role="radio"]')
      const offered = await chips.evaluateAll((all) => all.map((chip) => chip.getAttribute('data-molecule')))
      assert.equal(offered[0], organ.protein, `${organ.query}: its own protein comes first`)
      assert.equal(offered.filter((id) => OWN.has(id)).length, 1, `${organ.query}: no other organ's protein is offered (${offered})`)
      if (organ.first !== organ.protein) {
        await press(page, page.locator(`[data-molecule="${organ.protein}"]`), screen, `chip ${organ.protein}`)
        await loaded(page, organ.protein)
      }
      assert.equal(await page.locator('[data-molecule][aria-checked="true"]').getAttribute('data-molecule'), organ.protein)
      assert.match(await page.locator('[data-scale-provenance]').innerText(), /^Real sample, not this body · Human/, `${organ.query}: says it is not this body`)
      await shot(`protein-${screen.name}-${organ.query.toLowerCase().replaceAll(' ', '-')}`)
      if (!screen.isMobile) {
        const [map, list, facts] = await Promise.all(['[data-scale-map]', '[data-atlas-node-list]', '[data-atlas-key-facts]'].map(async (sel) => (await page.locator(sel).count()) ? page.locator(sel).first().boundingBox() : null))
        for (const [name, panel] of [['place list', list], ['facts card', facts]]) {
          const clear = !map || !panel || map.x + map.width <= panel.x || panel.x + panel.width <= map.x || map.y + map.height <= panel.y || panel.y + panel.height <= map.y
          assert.ok(clear, `${organ.query}: the ${name} lies over the overview map`)
        }
      }
      evidence.push({ screen: screen.name, structure: organ.query, protein: organ.protein, offered })
      // On a phone the card lives in the sheet; its text is in the page either way once the sheet is open.
      if (!screen.isMobile) assert.match(await page.locator(`[data-scale-source="${organ.protein}"]`).innerText(), /Found here[\s\S]*PMID \d+/, `${organ.query}: names the publication`)
      if (organ.query === 'Kidney') {
        await level(page, 'atom')
        if (!screen.isMobile) assert.match(await page.locator('[data-renal-other-molecule]').first().textContent(), /Renin, bukan ATP/, 'the kidney path says the stage shows renin')
        await loaded(page, 'renin')
        await shot(`protein-${screen.name}-kidney-atom`)
      }
      await level(page, 'body')
    }
    assert.deepEqual(errors, [], `${screen.name}: page errors`)
  } catch (error) {
    await shot(`protein-${screen.name}-failure`).catch(() => {})
    error.message = `${screen.name}, ${at}: ${error.message}`
    throw error
  } finally {
    await writeFile(`${OUT}/evidence.json`, JSON.stringify(evidence, null, 2))
    await context.close()
    await browser.close()
  }
}
console.log(`body-organ-proteins: ${evidence.length} organ views on ${SCREENS.map((s) => s.name).join(' and ')}`)

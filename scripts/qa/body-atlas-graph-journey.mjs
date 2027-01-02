// Your Body (/tubuh) as places, next to the Human Atlas reference, in a real Chromium (WebGL2 via SwiftShader).
//
// For each screen (desktop 1440x900, phone 390x844) the journey walks the same places the reference has:
// whole body → Ctrl K / "/" search "kidney" → Kidney → its first step below the organ → browser Back → Backspace
// to the urinary system → Whole body, then opens ?node=kidney-organelle and an unknown address directly.
// It fails on a missing Key facts card, a Related list that names the place itself, an address that does not
// follow the place, a Back that does not return, a page error, or text cut off at 390 px.
//
// Buttons are pressed with the element's own click(): on the software renderer a pointer click at the element's
// centre can land on the stage's overlay layer while it is still settling.
//
// Evidence written to ATLAS_QA_OUTPUT:
//   ours-<screen>-<place>.png        the stage at each place
//   ref-<screen>-<place>.png         the reference at the same place and screen (skipped with a reason if unreachable)
//   sbs-<screen>-<place>.png         the two side by side, ours on the left
//   card-<screen>-<place>.png        the Key facts card alone, compared with scripts/qa/baselines/atlas-graph/ when present
//   video/*.webm                     the whole journey per screen
//   summary.json                     every assertion, timing and the visual-regression numbers
// With ATLAS_QA_PRINT=1 the side-by-side images and the card images are also printed to the log as base64 between
// "==ATLAS-IMG <name>==" markers, so they can be read from the job log when the artifact store is out of reach.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const OUT = process.env.ATLAS_QA_OUTPUT || '/tmp/panacea-atlas-graph'
const BASE = process.env.AFTER_URL || 'http://127.0.0.1:5180'
const REF = process.env.REFERENCE_URL || 'https://the-human-atlas.openai.chatgpt.site/'
const PRINT = process.env.ATLAS_QA_PRINT === '1'
const BASELINES = 'scripts/qa/baselines/atlas-graph'
/** Share of card pixels allowed to differ from the baseline before the run fails. */
const CARD_TOLERANCE = 0.01
await mkdir(`${OUT}/video`, { recursive: true })

const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']
const SCREENS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
]
/** Our address → the reference's address for the same place. */
const PLACES = [
  { ours: '', ref: '#body', name: 'body' },
  { ours: 'system-urinary', ref: '#system-urinary', name: 'system-urinary' },
  { ours: 'kidney', ref: '#kidney', name: 'kidney' },
  { ours: 'system-cardiovascular', ref: '#system-cardiovascular', name: 'system-cardiovascular' },
  { ours: 'heart', ref: '#heart', name: 'heart' },
]

const session = () => {
  const account = { email: 'atlas-graph-qa@localhost.test', name: 'Atlas Graph QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panacea.simpleStart.v1', '0')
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

const nodeParam = (page) => new URL(page.url().replace('/#/', '/')).searchParams.get('node')

async function expectPlace(page, id, screen, steps, label) {
  await page.waitForFunction((want) => document.querySelector(`[data-atlas-key-facts="${want}"]`), id, { timeout: 30_000 }).catch(() => {})
  if (screen.isMobile) await openSheet(page)
  const card = page.locator(`[data-atlas-key-facts="${id}"]`)
  assert.equal(await card.count(), 1, `${label}: Key facts card for ${id}`)
  const title = (await card.locator('h3').textContent())?.trim()
  assert.ok(title, `${label}: card has a title`)
  const text = (await card.locator('[data-atlas-facts-text]').textContent())?.trim() ?? ''
  assert.ok(text.length > 20, `${label}: card has text`)
  assert.equal(nodeParam(page) ?? 'body', id, `${label}: address follows the place`)
  const listed = await page.locator(`[data-atlas-node-link="${id}"]`).count()
  assert.equal(listed, 0, `${label}: the list does not name the place itself`)
  steps.push({ label, place: id, title, textChars: text.length })
}

async function noOverlap(page, label) {
  const overlaps = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect()
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      const mine = [...document.querySelectorAll('[data-atlas-explore], [data-atlas-node-bar] button, [data-atlas-key-facts]')]
      const theirs = [...document.querySelectorAll('[data-atlas-stage] select[data-scale-picker], [data-atlas-more], [data-spatial-hand-controls] button, button[aria-label="Reset to whole body"]')]
      const found = []
      for (const a of mine) for (const b of theirs) if (box(a).width && box(b).width && hit(box(a), box(b))) found.push(`${a.textContent?.trim().slice(0, 20)} × ${b.textContent?.trim().slice(0, 20) || b.getAttribute('aria-label')}`)
      return found
    })
  assert.deepEqual(overlaps, [], `${label}: controls overlap: ${overlaps.join('; ')}`)
}

/** Every place control on the stage takes the tap at its own centre: no specimen tool, map or card lies over it. */
async function controlsReachable(page, label) {
  const covered = await page.evaluate(() => [...document.querySelectorAll('[data-atlas-explore], [data-atlas-node-bar] button, [data-atlas-stage] [data-atlas-node-list] [data-atlas-node-link], [data-ability]')]
    .filter((el) => el.getBoundingClientRect().width > 0)
    .flatMap((el) => {
      const b = el.getBoundingClientRect()
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
      return top && (el.contains(top) || top.contains(el)) ? [] : [`${el.textContent?.trim().slice(0, 24)} under ${top?.className || top?.tagName}`]
    }))
  assert.deepEqual(covered, [], `${label}: controls covered: ${covered.join('; ')}`)
  await page.locator('[data-atlas-node-bar] button').first().click({ trial: true })
}

/** The text of an empty level is readable: no panel, list or place control lies over it. */
async function emptyStageClear(page, label) {
  const covered = await page.evaluate(() => {
    const over = [...document.querySelectorAll('[data-atlas-key-facts], [data-atlas-node-list], [data-atlas-explore], [data-atlas-node-bar] button, [data-atlas-sheet]')]
      .map((el) => [el, el.getBoundingClientRect()]).filter(([, b]) => b.width > 0 && b.height > 0)
    return [...document.querySelectorAll('[data-renal-empty] > div > *')].flatMap((text) => {
      const range = document.createRange()
      range.selectNodeContents(text)
      const t = range.getBoundingClientRect()
      return over.filter(([, b]) => t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top)
        .map(([el]) => `"${text.textContent.slice(0, 24)}" under ${el.textContent.trim().slice(0, 24)}`)
    })
  })
  assert.deepEqual(covered, [], `${label}: ${covered.join('; ')}`)
}

async function openSheet(page) {
  const sheet = page.locator('[data-atlas-sheet]')
  for (let i = 0; i < 3 && (await sheet.getAttribute('data-atlas-sheet')) === 'peek'; i += 1) {
    await sheet.locator('button[aria-expanded]').first().focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
  }
}

async function cardShot(page, screen, name, regression) {
  const card = page.locator('[data-atlas-key-facts]').first()
  const file = `card-${screen.name}-${name}.png`
  await card.screenshot({ path: `${OUT}/${file}` })
  const baseline = `${BASELINES}/${file}`
  if (!existsSync(baseline)) { regression.push({ file, baseline: 'none yet' }); return file }
  const diff = await pixelDiff(page, readFileSync(baseline), await readFile(`${OUT}/${file}`))
  regression.push({ file, ...diff })
  assert.ok(diff.sameSize && diff.ratio <= CARD_TOLERANCE, `${file}: ${JSON.stringify(diff)} against the baseline`)
  return file
}

/** Changed-pixel share between two PNGs, counted in a blank page so the stage is untouched. */
async function pixelDiff(page, a, b) {
  const scratch = await page.context().newPage()
  try {
    return await scratch.evaluate(async ([pa, pb]) => {
      const load = (src) => new Promise((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = bad; img.src = src })
      const [ia, ib] = await Promise.all([load(pa), load(pb)])
      if (ia.width !== ib.width || ia.height !== ib.height) return { sameSize: false, a: [ia.width, ia.height], b: [ib.width, ib.height], ratio: 1 }
      const read = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data }
      const da = read(ia), db = read(ib)
      let changed = 0
      for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 48) changed += 1
      return { sameSize: true, pixels: da.length / 4, changed, ratio: changed / (da.length / 4) }
    }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`])
  } finally { await scratch.close() }
}

async function referenceShots(browser, screen) {
  const out = {}
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor, isMobile: screen.isMobile, hasTouch: screen.isMobile })
  const page = await context.newPage()
  try {
    for (const place of PLACES) {
      try {
        await page.goto(`${REF}${place.ref}`, { waitUntil: 'networkidle', timeout: 60_000 })
        await page.waitForTimeout(2500)
        await page.screenshot({ path: `${OUT}/ref-${screen.name}-${place.name}.png` })
        out[place.name] = 'captured'
      } catch (error) { out[place.name] = `not captured: ${String(error.message).split('\n')[0]}` }
    }
  } finally { await context.close() }
  return out
}

async function sideBySide(browser, screen, name) {
  const ours = `${OUT}/ours-${screen.name}-${name}.png`
  const ref = `${OUT}/ref-${screen.name}-${name}.png`
  if (!existsSync(ours) || !existsSync(ref)) return null
  const page = await browser.newPage({ viewport: { width: screen.width * 2 + 24, height: screen.height + 48 } })
  const img = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`
  await page.setContent(`<body style="margin:0;background:#111;color:#eee;font:14px sans-serif"><div style="display:flex;gap:24px">
    <figure style="margin:0"><figcaption style="height:24px">PanaceaMed /tubuh${name === 'body' ? '' : `?node=${name}`}</figcaption><img src="${img(ours)}" style="width:${screen.width}px;height:${screen.height}px"></figure>
    <figure style="margin:0"><figcaption style="height:24px">Reference #${name}</figcaption><img src="${img(ref)}" style="width:${screen.width}px;height:${screen.height}px"></figure></div></body>`)
  const file = `${OUT}/sbs-${screen.name}-${name}.png`
  await page.screenshot({ path: file, fullPage: true })
  await page.close()
  return file
}

async function printImage(browser, file, width) {
  if (!PRINT || !file || !existsSync(file)) return
  const page = await browser.newPage({ viewport: { width, height: 200 } })
  await page.setContent(`<body style="margin:0"><img id="i" style="width:${width}px;display:block" src="data:image/png;base64,${readFileSync(file).toString('base64')}"></body>`)
  const jpeg = await page.locator('#i').screenshot({ type: 'jpeg', quality: 70 })
  await page.close()
  const name = file.split('/').pop()
  console.log(`==ATLAS-IMG ${name}==`)
  for (let i = 0, s = jpeg.toString('base64'); i < s.length; i += 4000) console.log(s.slice(i, i + 4000))
  console.log(`==ATLAS-END ${name}==`)
}

/** A screen point where the 3D canvas itself is on top, with room for a fingertip around it, so a real drag reaches the camera. */
const canvasPoint = (page) => page.evaluate(() => {
  const canvas = document.querySelector('[data-body3d-camera] canvas')
  const box = canvas?.getBoundingClientRect()
  if (!box) return null
  for (const fy of [0.5, 0.4, 0.3, 0.6, 0.2]) for (const fx of [0.5, 0.4, 0.6, 0.3]) {
    const x = box.left + box.width * fx, y = box.top + box.height * fy
    if ([[0, 0], [-22, 0], [22, 0], [0, -22], [0, 22]].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) === canvas)) return { x, y }
  }
  return null
})

/** Turns the body by hand: mouse on desktop, a real touch sequence on the phone. */
async function orbit(page, screen) {
  const from = await canvasPoint(page)
  assert.ok(from, 'the canvas can be reached for a drag')
  const steps = Array.from({ length: 6 }, (_, i) => ({ x: from.x + 14 * (i + 1), y: from.y + 5 * (i + 1) }))
  if (!screen.isMobile) {
    await page.mouse.move(from.x, from.y); await page.mouse.down()
    for (const p of steps) await page.mouse.move(p.x, p.y)
    await page.mouse.up()
    return
  }
  // What the page receives is kept, so a drag that does nothing can be told from one that never arrived.
  await page.evaluate(() => {
    window.__touchLog = []
    const note = (e) => window.__touchLog.push(`${e.type}@${Math.round(e.clientX)},${Math.round(e.clientY)}>${e.target?.tagName}`)
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) window.addEventListener(type, note, { capture: true })
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (const p of steps) {
    await page.waitForTimeout(40)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

/** Where the camera stands once it has stopped moving (position and target, in metres). */
async function settledCamera(page) {
  let last = null
  for (let i = 0; i < 40; i += 1) {
    const now = await page.locator('[data-body3d-camera]').getAttribute('data-body3d-camera')
    if (now && now === last) return now.split(',').map(Number)
    last = now
    await page.waitForTimeout(1000)
  }
  throw new Error('the camera never settled')
}
const apart = (a, b) => Math.max(...a.map((n, i) => Math.abs(n - b[i])))

/**
 * Back returns to a place the way it was left. At Kidney the person takes the right kidney (the place itself opens the
 * left one) and turns the body by hand; one level down the 3D body is gone; Back brings back both, by the stage's own
 * button and by the browser.
 */
async function backRestoresView(page, screen, result) {
  if (screen.isMobile) {
    const more = page.locator('[data-atlas-more]')
    if ((await more.count()) && (await more.getAttribute('aria-pressed')) !== 'true') await more.evaluate((el) => el.click())
  }
  const opener = page.locator('[data-atlas-search] input[role="searchbox"], button[aria-label="Search a structure"]').first()
  if ((await opener.getAttribute('role')) !== 'searchbox') await opener.evaluate((el) => el.click())
  await page.locator('[data-atlas-search] input[role="searchbox"]').fill('Kidney')
  await page.locator('[role="group"][aria-label="Matching structures"] button').filter({ hasText: /Kidney.*right/i }).first().evaluate((el) => el.click())
  if (screen.isMobile) {
    // The search lives in the "More" view, which has no room for Back; "Simple" brings Back into view again.
    await page.locator('[data-atlas-more][aria-pressed="true"]').evaluate((el) => el.click())
    await openSheet(page)
  }
  await page.locator('[data-atlas-structure="Kidney.r"]').waitFor({ state: 'attached' })
  const before = await settledCamera(page)
  await orbit(page, screen)
  const left = await settledCamera(page)
  const touches = await page.evaluate(() => (window.__touchLog ?? []).slice(-12).join(' '))
  assert.ok(apart(before, left) > 0.01, `the drag moved the camera only ${apart(before, left).toFixed(4)} m; the page received: ${touches || 'a mouse drag'}`)
  await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-back-1-left.png` })
  result.backRestores = { turnedBy: apart(before, left), ways: [] }
  for (const [way, back] of [
    ['stage Back', () => page.locator('[data-atlas-node-bar] button[aria-label="Back"]').evaluate((el) => el.click())],
    ['browser Back', () => page.goBack()],
  ]) {
    if (screen.isMobile) await openSheet(page)
    await page.locator('[data-atlas-next="kidney-cortex"]').evaluate((el) => el.click())
    await expectPlace(page, 'kidney-cortex', screen, result.steps, `${way}: down to the cortex`)
    await page.waitForFunction(() => !document.querySelector('[data-body3d-camera]'))
    await back()
    await expectPlace(page, 'kidney', screen, result.steps, `${way} → Kidney`)
    await page.locator('[data-body3d-camera]').waitFor({ state: 'attached' })
    await waitAtlas(page)
    const now = await settledCamera(page)
    const selected = await page.locator('[data-atlas-structure]').getAttribute('data-atlas-structure')
    result.backRestores.ways.push({ way, selected, off: apart(left, now) })
    assert.equal(selected, 'Kidney.r', `${way}: the right kidney is still selected`)
    assert.ok(apart(left, now) <= 0.002, `${way}: the camera is ${apart(left, now).toFixed(4)} m from where it was left`)
  }
  await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-back-2-returned.png` })
}

async function journey(browser, screen) {
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor, isMobile: screen.isMobile, hasTouch: screen.isMobile,
    recordVideo: { dir: `${OUT}/video-tmp`, size: { width: screen.width, height: screen.height } }, reducedMotion: 'reduce',
  })
  // Software WebGL on a busy runner can take seconds per frame; Playwright's frame-based waits need room.
  context.setDefaultTimeout(120_000)
  await context.addInitScript(session)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const result = { screen: screen.name, steps: [], regression: [], cards: [] }
  const go = async (id) => {
    if (screen.isMobile) {
      await page.locator('[data-atlas-explore]').evaluate((el) => el.click())
      await page.locator(`[data-atlas-node-link="${id}"]`).first().evaluate((el) => el.click())
    } else await page.locator(`[data-atlas-node-link="${id}"]`).first().evaluate((el) => el.click())
  }
  try {
    const t0 = Date.now()
    await page.goto(`${BASE}/#/tubuh`, { waitUntil: 'domcontentloaded' })
    await waitAtlas(page)
    result.firstAssetMs = Date.now() - t0
    await expectPlace(page, 'body', screen, result.steps, 'whole body on open')
    const systems = await page.evaluate(() => document.querySelectorAll('[data-atlas-node-list="body"] [data-atlas-node-link^="system-"]').length)
    if (!screen.isMobile) assert.equal(systems, 11, 'the systems rail lists all 11 systems')
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-body.png` })
    result.cards.push(await cardShot(page, screen, 'body', result.regression))

    // Search, as in the reference: "/" (or Ctrl K) over the stage, type, Enter.
    await page.locator('[data-atlas-stage]').hover({ position: { x: 40, y: 200 }, force: true }).catch(() => {})
    await page.keyboard.press(screen.isMobile ? '/' : 'Control+k')
    let dialog = page.locator('[data-atlas-search-dialog]')
    result.searchKey = (await dialog.count()) ? 'pointer over stage' : 'focus inside stage'
    if (!(await dialog.count())) { await page.locator('[data-atlas-stage] button').first().focus(); await page.keyboard.press('/') }
    dialog = page.locator('[data-atlas-search-dialog]')
    assert.equal(await dialog.count(), 1, 'search dialog opens from the keyboard')
    // Software rendering can delay the dialog's own focus by seconds, so the query goes straight into its field.
    const field = page.locator('[data-atlas-search-dialog] input')
    await field.fill('kidney')
    await page.waitForFunction(() => document.querySelector('[data-atlas-search-hit]')?.getAttribute('data-atlas-search-hit') === 'kidney')
    // A stationary pointer over the new results must not steal the keyboard
    // selection. The mobile CI failure actually navigated to cortex/nephron.
    const alternate = page.locator('[data-atlas-search-hit="kidney-cortex"]')
    await alternate.hover({ force: true })
    await page.waitForFunction(() => document.querySelector('[role="option"][aria-selected="true"] [data-atlas-search-hit]')?.getAttribute('data-atlas-search-hit') === 'kidney', null, { timeout: 15000 })
    await field.press('ArrowDown')
    await page.waitForFunction(() => document.querySelector('[role="option"][aria-selected="true"] [data-atlas-search-hit]')?.getAttribute('data-atlas-search-hit') === 'kidney-cortex', null, { timeout: 15000 })
    await field.press('ArrowUp')
    await page.waitForFunction(() => document.querySelector('[role="option"][aria-selected="true"] [data-atlas-search-hit]')?.getAttribute('data-atlas-search-hit') === 'kidney', null, { timeout: 15000 })
    await field.press('Enter')
    await expectPlace(page, 'kidney', screen, result.steps, 'search → Kidney')
    const sources = page.locator('[data-atlas-key-facts="kidney"] button[aria-expanded]')
    await sources.evaluate((el) => el.click())
    assert.ok((await page.locator('[data-atlas-sources] li').count()) >= 1, 'Kidney lists its sources')
    if (screen.isMobile) {
      await page.locator('[data-atlas-explore]').evaluate((el) => el.click())
      assert.ok(await page.locator('[data-atlas-node-link="kidney-cortex"]').count(), 'Explore lists the step below the kidney')
      await page.locator('[data-atlas-explore]').evaluate((el) => el.click())
    }
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-kidney.png` })
    result.cards.push(await cardShot(page, screen, 'kidney', result.regression))

    // Next, browser Back, Backspace, Whole body.
    await page.locator('[data-atlas-next="kidney-cortex"]').evaluate((el) => el.click())
    await expectPlace(page, 'kidney-cortex', screen, result.steps, 'next → cortex')
    await page.waitForFunction(() => document.querySelector('[data-scale-viewer="region-kidney-cortex"]')?.getAttribute('data-scale-status') === 'ready')
    await page.waitForTimeout(1000)
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-kidney-cortex.png` })
    await controlsReachable(page, 'cortex specimen')
    if (screen.isMobile) await openSheet(page)
    await page.locator('[data-atlas-next="kidney-nephron"]').evaluate((el) => el.click())
    await expectPlace(page, 'kidney-nephron', screen, result.steps, 'next → nephron')
    assert.equal(await page.locator('[data-renal-empty="nefron"]').count(), 1, 'the nephron states its gap instead of showing a stand-in')
    await emptyStageClear(page, 'nephron gap')
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-kidney-nephron.png` })
    await page.goBack()
    await expectPlace(page, 'kidney-cortex', screen, result.steps, 'browser Back → cortex')
    await page.goBack()
    await expectPlace(page, 'kidney', screen, result.steps, 'browser Back → Kidney')
    await backRestoresView(page, screen, result)
    await page.locator('[data-atlas-stage]').hover({ position: { x: 40, y: 200 }, force: true }).catch(() => {})
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(500)
    if (nodeParam(page) !== 'system-urinary') { await page.locator('[data-atlas-node-bar] button').first().focus(); await page.keyboard.press('Backspace'); await page.waitForTimeout(500) }
    result.backspaceKey = nodeParam(page) === 'system-urinary'
    assert.ok(result.backspaceKey, 'Backspace goes back one place')
    await expectPlace(page, 'system-urinary', screen, result.steps, 'Back → urinary system')
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-system-urinary.png` })
    result.cards.push(await cardShot(page, screen, 'system-urinary', result.regression))
    await page.locator('[data-atlas-node-bar] button', { hasText: 'Whole body' }).evaluate((el) => el.click())
    await expectPlace(page, 'body', screen, result.steps, 'Whole body')
    await go('system-digestive')
    await expectPlace(page, 'system-digestive', screen, result.steps, 'list → digestive system')

    // The whole body, not one organ: every system opens from the whole body and lists what is inside it.
    result.systems = []
    for (const system of ['cardiovascular', 'nervous', 'respiratory', 'digestive', 'urinary', 'endocrine', 'reproductive', 'lymphatic-immune', 'musculoskeletal', 'sensory-ent', 'integumentary-surface']) {
      await page.locator('[data-atlas-node-bar] button', { hasText: 'Whole body' }).evaluate((el) => el.click())
      await expectPlace(page, 'body', screen, result.steps, `Whole body before ${system}`)
      await go(`system-${system}`)
      await expectPlace(page, `system-${system}`, screen, result.steps, `whole body → ${system}`)
      if (screen.isMobile) await page.locator('[data-atlas-explore]').evaluate((el) => el.click())
      const inside = await page.locator('[data-atlas-node-link]').count()
      if (screen.isMobile) await page.locator('[data-atlas-explore]').evaluate((el) => el.click())
      assert.ok(inside > 0, `${system}: lists the places inside it`)
      result.systems.push({ system, listed: inside })
      if (system === 'cardiovascular') {
        await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-system-cardiovascular.png` })
        await go('heart')
        await expectPlace(page, 'heart', screen, result.steps, 'cardiovascular → Heart')
        await page.waitForTimeout(1000)
        await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-heart.png` })
        await noOverlap(page, 'Heart')
        result.cards.push(await cardShot(page, screen, 'heart', result.regression))
      }
    }

    // Addresses opened directly.
    await page.goto(`${BASE}/#/tubuh?node=kidney-organelle`, { waitUntil: 'domcontentloaded' })
    await waitAtlas(page)
    await expectPlace(page, 'kidney-organelle', screen, result.steps, 'direct address → organelle')
    await page.waitForTimeout(1500)
    await page.screenshot({ animations: 'disabled', path: `${OUT}/ours-${screen.name}-kidney-organelle.png` })
    await page.goto(`${BASE}/#/tubuh?node=not-a-place`, { waitUntil: 'domcontentloaded' })
    await waitAtlas(page)
    if (screen.isMobile) await openSheet(page)
    // Only the address changes here, so the stage is already loaded while the place still switches.
    await page.locator('[data-atlas-key-facts="body"]').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {})
    assert.equal(await page.locator('[data-atlas-key-facts="body"]').count(), 1, 'unknown address falls back to the whole body')

    // Nothing the shell adds sits under another control (the first run on CI found Explore under the scale picker,
    // and the Key facts card under the viewer's Spatial button).
    await noOverlap(page, 'whole body')

    // Nothing the shell adds is cut off on a phone.
    if (screen.isMobile) {
      const clipped = await page.evaluate(() => [...document.querySelectorAll('[data-atlas-explore], [data-atlas-node-bar] button')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
      assert.deepEqual(clipped, [], `clipped at 390 px: ${clipped.join(', ')}`)
    }
    assert.deepEqual(errors, [], 'no page errors')
    result.ok = true
  } catch (error) {
    result.ok = false
    result.failure = String(error.message)
    result.failurePage = { url: page.url(), facts: await page.locator('[data-atlas-key-facts]').evaluateAll((n) => n.map((x) => x.getAttribute('data-atlas-key-facts'))).catch(() => []) }
    await page.screenshot({ path: `${OUT}/failure-${screen.name}.png` }).catch(() => {})
    await printImage(browser, `${OUT}/failure-${screen.name}.png`, screen.isMobile ? 390 : 1100).catch(() => {})
    console.log(`atlas-graph FAILURE ${screen.name}: ${result.failure} ${JSON.stringify(result.failurePage)}`)
  } finally {
    result.pageErrors = errors
    const video = page.video()
    await context.close()
    if (video) await rename(await video.path(), `${OUT}/video/${screen.name}.webm`).catch(() => {})
  }
  return result
}

const browser = await chromium.launch({ headless: true, args: ARGS, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) })
const summary = { base: BASE, reference: REF, renderer: 'SwiftShader (software); not a GPU or phone measurement', runs: [] }
try {
  for (const screen of SCREENS) {
    const run = await journey(browser, screen)
    run.reference = await referenceShots(browser, screen)
    run.sideBySide = []
    for (const place of PLACES) {
      const file = await sideBySide(browser, screen, place.name)
      if (file) { run.sideBySide.push(file.split('/').pop()); await printImage(browser, file, screen.isMobile ? 800 : 1400) }
    }
    for (const place of ['kidney-cortex', 'kidney-nephron', 'back-1-left', 'back-2-returned']) await printImage(browser, `${OUT}/ours-${screen.name}-${place}.png`, screen.isMobile ? 390 : 1100)
    for (const card of run.cards) await printImage(browser, `${OUT}/${card}`, screen.isMobile ? 390 : 300)
    summary.runs.push(run)
  }
} finally { await browser.close() }
await writeFile(`${OUT}/summary.json`, JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary.runs.map((r) => ({ screen: r.screen, ok: r.ok, failure: r.failure, firstAssetMs: r.firstAssetMs, steps: r.steps.length, backRestores: r.backRestores, reference: r.reference, regression: r.regression, sideBySide: r.sideBySide })), null, 2))
for (const run of summary.runs) assert.equal(run.failure, undefined, `${run.screen}: ${run.failure}`)

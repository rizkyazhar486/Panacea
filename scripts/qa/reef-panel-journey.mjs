// Opens the coral reef panel on a phone and a desktop viewport and checks what a person would see, plus speed.
// Run: REEF_QA_URL='http://127.0.0.1:4173/#/frontier-health' node scripts/qa/reef-panel-journey.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const url = process.env.REEF_QA_URL || 'http://127.0.0.1:4173/#/frontier-health'
const out = process.env.REEF_QA_OUTPUT || 'artifacts'
await mkdir(out, { recursive: true })

// The phone run slows the processor four times. Limits are generous because the check machine has no graphics card.
const DEVICES = [
  { name: 'phone', slow: 4, cells: '112', buildLimitMs: 2500, options: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  { name: 'desktop', slow: 1, cells: '176', buildLimitMs: 1500, options: { viewport: { width: 1440, height: 900 } } },
]
const must = (ok, message) => { if (!ok) throw new Error(message) }
const results = []
const browser = await chromium.launch({ headless: true })
try {
  for (const device of DEVICES) {
    const context = await browser.newContext({ ...device.options, acceptDownloads: true })
    await context.addInitScript(() => {
      const account = { email: 'reef-qa@localhost.test', name: 'Reef QA', role: 'dokter', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
      localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
      localStorage.setItem('panacea_onboarded_v1', '1')
      localStorage.setItem('panacea_assessment_prompt_v1', '1')
    })
    const page = await context.newPage()
    page.setDefaultTimeout(60_000)
    const errors = [], sent = []
    page.on('pageerror', (e) => errors.push(e.message))
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: device.slow })
    await page.goto(url, { waitUntil: 'domcontentloaded' })

    const fold = page.locator('details[data-reef-fold]')
    await fold.waitFor({ state: 'attached' })
    must(await page.locator('[data-reef-panel]').count() === 0, 'the reef loaded before anyone opened it')
    await fold.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    page.on('request', (r) => { if (r.method() !== 'GET') sent.push(`${r.method()} ${r.url()}`) })
    const before = Date.now()
    await fold.locator('summary').first().click()
    const panel = page.locator('[data-reef-panel]'), plot = page.locator('[data-reef-plot]')
    await plot.locator('canvas').waitFor({ state: 'visible' })
    const openMs = Date.now() - before

    must(await panel.getAttribute('data-reef-year') === '2026', 'the newest survey is not shown first')
    must((await panel.innerText()).includes('57.0% stony coral in 2026'), 'the 2026 mean is missing')
    must(await plot.getAttribute('data-reef-cells') === device.cells, 'wrong level of detail for this screen')
    const builds = [Number(await plot.getAttribute('data-reef-build-ms'))]

    await panel.getByRole('button', { name: 'Earlier', exact: true }).click()
    await page.locator('[data-reef-panel][data-reef-year="2024"]').waitFor()
    builds.push(Number(await plot.getAttribute('data-reef-build-ms')))
    must((await panel.innerText()).includes('65.0% stony coral in 2024'), 'the 2024 mean is missing')
    await panel.getByRole('button', { name: 'Earlier', exact: true }).click()
    await page.locator('[data-reef-panel][data-reef-year="2022"]').waitFor()
    await page.screenshot({ path: `${out}/reef-${device.name}.png` })
    await plot.screenshot({ path: `${out}/reef-${device.name}-plot.png` })

    await panel.getByRole('button', { name: 'Play surveys' }).click()
    await page.locator('[data-reef-panel][data-reef-year="2026"]').waitFor()
    await panel.getByRole('button', { name: 'Play surveys' }).waitFor()

    const [file] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Save the 2026 evidence file' }).click()])
    const evidence = JSON.parse(await readFile(await file.path(), 'utf8'))
    must(evidence.record.sites.length === 60 && /^[0-9a-f]{64}$/.test(evidence.digest), 'the evidence file is incomplete')

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    // Layout height: the app shrinks a button for a moment while it is pressed.
    const small = await panel.locator('button').evaluateAll((els) => els.map((e) => [e.textContent, e.offsetHeight]).filter(([, h]) => h < 44))
    const result = { device: device.name, openMs, buildMs: builds, overflow, small, errors, sent }
    results.push(result)
    console.log(JSON.stringify(result))
    must(builds.every((b) => b > 0 && b < device.buildLimitMs), `building the reef took ${builds.join(', ')} ms`)
    must(overflow <= 2, `the page is ${overflow}px too wide`)
    must(small.length === 0, `too small to tap: ${JSON.stringify(small)}`)
    must(sent.length === 0, `the panel sent data: ${sent.join(' | ')}`)
    must(errors.filter((m) => !/ResizeObserver loop/.test(m)).length === 0, `page errors: ${errors.join(' | ')}`)
    await context.close()
  }
} finally {
  await writeFile(`${out}/reef-results.json`, JSON.stringify(results, null, 1))
  await browser.close()
}

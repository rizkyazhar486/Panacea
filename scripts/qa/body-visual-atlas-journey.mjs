// Real-browser QA & before/after benchmark for the Body multi-system atlas.
// Verifies picking, isolation, cross-section slicing, scale transition, WebGL failure fallback,
// zero clinical-API leakage on public Body routes, initial transfer bytes, and frame timings
// on desktop (1280x844) and emulated mobile (390x844 — NOT a physical phone).
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const pwPath = process.env.PLAYWRIGHT_MODULE || 'playwright'
const pw = await import(pwPath.startsWith('/') ? pathToFileURL(pwPath).href : pwPath)
const chrome = process.env.CHROME || undefined
const outDir = process.env.BODY_VISUAL_EVIDENCE || ''
if (outDir) mkdirSync(outDir, { recursive: true })

const port = Number(process.env.BODY_QA_PORT || 4295)
const vite = spawn('./node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe' })
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('vite preview start timeout')), 30000)
  const onData = (d) => { if (String(d).includes(`127.0.0.1:${port}`)) { clearTimeout(t); res() } }
  vite.stdout.on('data', onData); vite.stderr.on('data', onData)
})

const browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] })
const report = { mode: 'AFTER', viewports: {}, multiSystemChecks: [], scaleTransitionOk: false, webglFallbackOk: false }
const waitMesh = (page, n) => page.waitForFunction((k) => Number(document.querySelector('canvas[data-organ-model3d]')?.getAttribute('data-organ-mesh') || '0') === k, n, { timeout: 45000 })

try {
  for (const vp of [{ name: 'desktop', width: 1280, height: 844, hasTouch: false }, { name: 'mobile_emulated', width: 390, height: 844, hasTouch: true }]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.hasTouch, reducedMotion: 'reduce' })
    page.setDefaultTimeout(45000)
    const errors = [], downloads = {}, clinicalRequests = []
    let initialBytes = 0, initialDone = false
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('request', (req) => { if (/\/api\/(clinical|emr|patients|encounters|soap)/i.test(req.url())) clinicalRequests.push(req.url()) })
    page.on('response', async (r) => {
      const len = Number(r.headers()['content-length'] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length
      if (!initialDone) initialBytes += len
      if (r.url().endsWith('.glb')) downloads[r.url().split('/').pop()] = { status: r.status(), bytes: len }
    })

    const tNav = Date.now()
    await page.goto(`http://127.0.0.1:${port}/#/body-explorer`, { waitUntil: 'domcontentloaded' })
    const row = page.locator('#organ-dekat'); await row.waitFor()
    const timeToInteractiveMs = Date.now() - tNav
    initialDone = true

    const t0 = Date.now()
    await row.getByRole('button', { name: 'Liver & biliary' }).click()
    const stage = page.locator('#panggung-anatomi'), canvas = stage.locator('canvas[data-organ-model3d]')
    await canvas.waitFor()
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-organ-model3d]')?.getAttribute('data-organ-mesh') || '0') > 0)
    const firstFrameMs = Date.now() - t0
    await stage.evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(250)
    if (outDir) await canvas.screenshot({ path: `${outDir}/liver-${vp.name}.png` })

    const box = await canvas.boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2
    const frameTimesP = page.evaluate(() => new Promise((resolve) => {
      const times = []; let prev = performance.now(), n = 0
      const step = (now) => { times.push(now - prev); prev = now; if (++n < 18) requestAnimationFrame(step); else resolve(times.slice(1)) }
      requestAnimationFrame(step)
    }))
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 90, cy - 20, { steps: 12 }); await page.mouse.up()
    const ft = await frameTimesP, sorted = [...ft].sort((a, b) => a - b)
    const avgMovingFrameMs = Number((ft.reduce((a, b) => a + b, 0) / ft.length).toFixed(2))
    const p95MovingFrameMs = Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2))

    const checks = vp.name === 'desktop'
      ? [
          { btn: 'Pankreas & duktus', meshes: 8, pick: 'Pancreatic duct tree', sliceTest: true, shot: 'pancreas' },
          { btn: 'Batang otak & limbik', meshes: 18, pick: 'Pituitary gland', sliceTest: false, shot: 'brainstem' },
          { btn: 'Saluran cerna', meshes: 62, pick: 'Stomach', sliceTest: false, shot: 'intestine' },
          { btn: 'Timus (imun)', meshes: 2, pick: 'Left lobe of thymus', sliceTest: false, shot: 'thymus' },
          { btn: 'Reproduksi pria', meshes: 8, pick: 'Prostate', sliceTest: false, shot: 'male-repro' },
        ]
      : [{ btn: 'Pankreas & duktus', meshes: 8, pick: 'Pancreatic duct tree', sliceTest: true, shot: 'pancreas-mobile' }]

    for (const c of checks) {
      await row.getByRole('button', { name: c.btn }).click(); await waitMesh(page, c.meshes)
      await stage.evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200)
      if (outDir) await canvas.screenshot({ path: `${outDir}/${c.shot}.png` })
      await stage.getByLabel(`Pilih struktur ${c.btn}`).selectOption({ label: c.pick }); await page.waitForTimeout(150)
      const cardText = await page.locator('[data-organ-usefulness-card="true"]').innerText()
      if (!/Lokasi:/i.test(cardText) || !/Fungsi:/i.test(cardText) || !/Cara kerja:/i.test(cardText) || !/PMID:/i.test(cardText)) throw new Error(`Incomplete card: ${c.btn}`)
      if (c.sliceTest) {
        const beforeIso = await canvas.screenshot(); const isoBtn = stage.getByRole('button', { name: 'Isolasi' })
        await isoBtn.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
        if (beforeIso.equals(await canvas.screenshot())) throw new Error(`Isolation no-op on ${c.btn}`)
        if (outDir) await canvas.screenshot({ path: `${outDir}/${c.shot}-isolated.png` })
        await stage.getByRole('button', { name: 'Tampilkan semua' }).click(); await page.waitForTimeout(150)
        if (!(await page.locator('[data-organ-usefulness-card="true"]').innerText()).includes(c.pick)) throw new Error('Lost selected structure context after exit isolation')
        const beforeSlice = await canvas.screenshot(); await stage.getByLabel('Potongan melintang').fill('55'); await page.waitForTimeout(250)
        if (beforeSlice.equals(await canvas.screenshot())) throw new Error(`Slice no-op on ${c.btn}`)
        if (outDir) await canvas.screenshot({ path: `${outDir}/${c.shot}-sliced.png` })
        await stage.getByLabel('Potongan melintang').fill('0')
      }
      report.multiSystemChecks.push({ viewport: vp.name, organ: c.btn, meshes: c.meshes, picked: c.pick, ok: true })
    }
    await stage.getByRole('button', { name: 'Whole body' }).click(); await page.waitForTimeout(150)

    if (vp.name === 'desktop') {
      await page.locator('#cakupan-tubuh summary').click(); await page.locator('[data-whole-body-coverage="true"]').waitFor()
      await page.getByRole('tab', { name: 'Skema Kuantum' }).click()
      const qText = await page.locator('[data-whole-body-coverage="true"]').innerText()
      if (!/BUKAN rekaman/i.test(qText) || !/PMID:30855920/.test(qText)) throw new Error('Quantum schematic missing boundary/citation')
      await page.getByRole('tab', { name: /10 Skala/ }).click()
      await page.locator('[data-whole-body-coverage="true"] li').filter({ hasText: 'Sel' }).getByRole('button', { name: 'Buka skala' }).first().click()
      await page.waitForFunction(() => /Cell|organel|mitokondria|metabol/i.test(document.getElementById('laboratorium-atlas')?.innerText || ''), { timeout: 25000 })
      await page.locator('[data-whole-body-coverage="true"] li').filter({ hasText: 'DNA/RNA' }).getByRole('button', { name: 'Buka skala' }).first().click()
      await page.waitForFunction(() => /molekul|molecule|rdkit|atom|formula|struktur/i.test(document.getElementById('laboratorium-atlas')?.innerText || ''), { timeout: 25000 })
      if (outDir) await page.screenshot({ path: `${outDir}/scale-transition-desktop.png` })
      report.scaleTransitionOk = true
    }

    const overflowPx = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
    report.viewports[vp.name] = { width: vp.width, height: vp.height, timeToInteractiveMs, initialBytes, firstFrameMs, avgMovingFrameMs, p95MovingFrameMs, overflowPx, clinicalRequests, downloads, pageErrors: errors }
    if (clinicalRequests.length) throw new Error(`Clinical API leak on Body route: ${clinicalRequests.join(', ')}`)
    if (errors.length) throw new Error(`Page errors on ${vp.name}: ${errors.join('; ')}`)
    await page.close()
  }

  const fb = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true }), fbErr = []
  fb.on('pageerror', (e) => fbErr.push(String(e)))
  await fb.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) { return String(type).includes('webgl') ? null : orig.call(this, type, ...args) }
  })
  await fb.goto(`http://127.0.0.1:${port}/#/body-explorer`, { waitUntil: 'domcontentloaded' })
  await fb.locator('#organ-dekat').getByRole('button', { name: 'Pankreas & duktus' }).click()
  const alertText = await fb.locator('#panggung-anatomi [role="alert"]').first().innerText({ timeout: 20000 })
  const fbCard = await fb.locator('[data-organ-usefulness-card="true"]').innerText()
  if (!/WebGL/i.test(alertText) || !/PMID:23637307/.test(fbCard) || fbErr.length) throw new Error(`WebGL fallback failed: ${alertText} ${fbErr.join('; ')}`)
  report.webglFallbackOk = true; await fb.close()

  const net = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true }), netErr = []
  net.on('pageerror', (e) => netErr.push(String(e)))
  await net.route('**/*.glb', (route) => route.abort('failed'))
  await net.goto(`http://127.0.0.1:${port}/#/body-explorer`, { waitUntil: 'domcontentloaded' })
  await net.locator('#organ-dekat').getByRole('button', { name: 'Pankreas & duktus' }).click()
  const netAlert = await net.locator('#panggung-anatomi [role="alert"]').first().innerText({ timeout: 20000 })
  const netCard = await net.locator('[data-organ-usefulness-card="true"]').innerText()
  if (!/Could not load/i.test(netAlert) || !/Lokasi:/i.test(netCard) || !/PMID:23637307/.test(netCard) || netErr.length) throw new Error(`Network fail fallback failed: ${netAlert}`)
  report.failedAssetFallbackOk = true; await net.close()

  if (outDir) writeFileSync(`${outDir}/metrics.json`, JSON.stringify(report, null, 2))
  console.log('BODY_VISUAL_ATLAS_JOURNEY_PASS', JSON.stringify(report))
} finally {
  await browser.close(); vite.kill('SIGTERM')
}

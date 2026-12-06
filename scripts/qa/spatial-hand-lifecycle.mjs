import assert from 'node:assert/strict'
import { createServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')

// Only the camera and detector are substituted in the deterministic lifecycle suite.
const realDetector = process.env.SPATIAL_REAL_DETECTOR === '1'
const server = await createServer({ configFile: false, logLevel: 'error', esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1', port: 0 }, optimizeDeps: { noDiscovery: true, include: ['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','three', ...(realDetector ? ['@mediapipe/tasks-vision'] : [])] },
  plugins: [tailwindcss(), {
    name: 'spatial-acceptance-fixture', enforce: 'pre',
    resolveId(id) { if (!realDetector && id === '@mediapipe/tasks-vision') return '\0qa-hand-detector' },
    load(id) {
      if (id === '\0qa-hand-detector') return `export const HandLandmarker = { async createFromOptions() {
        window.qa.opened++
        return { detectForVideo() {
          window.qa.frames++;
          if (window.qa.frames === 1) window.qa.advanceClock?.(2600);
          return { landmarks: [], handedness: [] }
        },
          close() { window.qa.closed++ } }
      }}`
    },
    configureServer(dev) {
      dev.middlewares.use('/spatial-test', (_req, res) => {
        res.setHeader('Content-Type','text/html')
        res.end('<meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/scripts/qa/spatial-hand-fixture.tsx"></script>')
      })
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH }),
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  for (const viewport of [{width:390,height:844}, {width:820,height:1180}, {width:1440,height:900}]) {
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      const qa = window.qa = { requests: 0, opened: 0, closed: 0, frames: 0, tracks: [], acquire: 'deny' }
      // Model time can exceed the stall threshold during warmup. Simulate it without blocking Chromium.
      const now = performance.now.bind(performance)
      let delta = 0
      Object.defineProperty(performance, 'now', { value: () => now() + delta })
      qa.advanceClock = elapsed => { delta += elapsed }
      navigator.mediaDevices.getUserMedia = async constraints => {
        qa.requests++
        if (qa.acquire === 'deny') throw new DOMException('denied', 'NotAllowedError')
        if (qa.acquire === 'pending') await new Promise(resolve => { qa.release = resolve })
        const stream = await acquire(constraints)
        qa.tracks.push(...stream.getTracks())
        return stream
      }
    })
    await page.goto(server.resolvedUrls.local[0] + 'spatial-test')
    const first = page.getByRole('region', {name:'First atlas'})
    const second = page.getByRole('region', {name:'Second atlas'})
    const start = viewer => viewer.getByRole('button', {name:'Start camera'}).click()
    const stop = viewer => viewer.getByRole('button', {name:'Stop camera'}).click()
    await first.getByRole('button', {name:'Spatial',exact:true}).click()
    await first.getByLabel('Atlas appearance').selectOption('wireframe')
    assert.equal(await first.locator('output').innerText(), 'wireframe')
    assert.equal(await page.evaluate(() => qa.requests), 0)
    await start(first)
    await first.getByText(/permission or hand model unavailable/).waitFor()
    await page.evaluate(() => { qa.acquire = 'pending' })
    await start(first)
    await stop(first)
    await second.getByRole('button', {name:'Spatial',exact:true}).click()
    await start(second)
    await second.getByText(/other spatial camera session/).waitFor()
    assert.equal(await page.evaluate(() => qa.requests), 2)
    await page.evaluate(() => { qa.acquire = 'live'; qa.release() })
    await page.waitForFunction(() => qa.tracks.length === 1 && qa.tracks[0].readyState === 'ended')
    await start(first)
    await first.getByText(/Camera active · local processing/).waitFor({ timeout: 60000 })
    if (!realDetector) await page.waitForFunction(() => qa.frames > 1)
    await start(second)
    assert.equal(await page.evaluate(() => qa.requests), 3)
    await page.evaluate(() => qa.tracks.at(-1).dispatchEvent(new Event('mute')))
    await first.getByText(/Camera interrupted/).waitFor()
    await start(second)
    await second.getByText(/Camera active · local processing/).waitFor()
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', {configurable:true, value:true})
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(() => qa.tracks.every(track => track.readyState === 'ended'))
    await page.evaluate(() => { delete document.hidden })
    await start(first)
    await first.getByText(/Camera active · local processing/).waitFor()
    await page.getByRole('button', {name:'Toggle first viewer'}).click()
    await page.waitForFunction(() => qa.tracks.every(track => track.readyState === 'ended'))
    if (!realDetector) assert.equal(await page.evaluate(() => qa.closed === qa.opened && qa.closed === 3), true)
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({viewport, realDetector, ...await page.evaluate(isReal => ({
      requests:qa.requests, endedTracks:qa.tracks.filter(t => t.readyState === 'ended').length,
      syntheticDetectorFrames:isReal ? null : qa.frames,
    }), realDetector)}))
    await page.close()
  }
  for (const width of [320, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.qa = { opened: 0, frames: 0, closed: 0 }
      window.cameraRequests = 0
      const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.cameraRequests++
        const stream = await acquire(constraints)
        window.cameraTrack = stream.getVideoTracks()[0]
        return stream
      }
    })
    await page.goto(server.resolvedUrls.local[0] + 'spatial-test?phone')
    const spatial = page.getByRole('button', { name: 'Spatial', exact: true })
    const panel = page.locator('[data-spatial-panel]')
    const canvas = page.locator('canvas')
    await canvas.waitFor()
    assert.equal(await canvas.count(), 1)
    await spatial.tap()
    const panelBounds = await panel.boundingBox()
    assert.ok(panelBounds && panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= width, 'Spatial options fit beside the Focus action')
    const focus = page.getByRole('button', { name: 'Focus', exact: true })
    await focus.tap()
    assert.equal(await focus.getAttribute('aria-pressed'), 'true')
    const spatialBounds = await spatial.boundingBox()
    assert.ok(spatialBounds && spatialBounds.height >= 44, 'Spatial has a 44 px touch target')
    await page.getByLabel('Atlas appearance').selectOption('cyan')
    await page.getByRole('slider', { name: 'Exploded view' }).press('End')
    assert.equal(await page.getByRole('slider', { name: 'Exploded view' }).inputValue(), '1')
    await page.getByRole('button', { name: 'More', exact: true }).tap()
    await page.getByRole('button', { name: 'Scale', exact: true }).tap()
    await page.getByRole('button', { name: 'Reset', exact: true }).tap()
    assert.equal(await page.locator('output').textContent(), '1')
    assert.equal(await page.evaluate(() => window.cameraRequests), 0)
    for (const sheetAction of ['Open the inspector', 'Expand the inspector', 'Collapse the inspector']) {
      await page.getByRole('button', { name: sheetAction }).press('Enter')
      await page.getByLabel('Atlas appearance').selectOption('surface')
    }
    await page.getByRole('button', { name: 'Start camera' }).tap()
    await page.getByText(/Camera active · local processing/).waitFor({ timeout: 60000 })
    await spatial.tap()
    assert.equal(await panel.isVisible(), false)
    assert.equal(await page.getByTitle('Camera active', { exact: true }).isVisible(), true)
    assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'live')
    await page.getByRole('button', { name: 'Stop camera' }).tap()
    assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ phoneWidth: width, canvases: 1, cameraRequests: 1, endedTracks: 1 }))
    await page.close()
  }
  const page = await browser.newPage({ viewport: {width:820,height:1180}, reducedMotion:'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const asset = page.waitForResponse(response => new URL(response.url()).pathname === '/anatomy/skeletal.glb')
  await page.goto(server.resolvedUrls.local[0] + 'spatial-test?atlas')
  assert.equal((await asset).status(), 200)
  const canvas = page.locator('canvas').first()
  await canvas.waitFor()
  await page.getByRole('button', {name:'Spatial', exact:true}).click()
  const appearance = page.getByLabel('Atlas appearance')
  // Sample only the canvas. CSS controls and labels cannot change these pixels.
  async function capture() {
    // Canvas screenshots include overlaid DOM. Hide the launcher during capture.
    return canvas.screenshot({style:'[data-spatial-hand-controls]{visibility:hidden!important}'})
  }
  // Wait until the source mesh is actually mounted and raycastable by the viewer.
  await page.waitForFunction(async () => {
    const registry = await import('/src/lib/anatomySourceNodeRegistry.ts')
    return registry.getAnatomySourceNodeSnapshot().some(bundle => bundle.file === 'skeletal.glb' && bundle.names.length > 0)
  }, undefined, {timeout:15000})
  const surface = await capture()
  let previous = surface
  for (const mode of ['cyan', 'wireframe']) {
    await appearance.selectOption(mode)
    const changed = await capture()
    assert.ok(!changed.equals(surface) && !changed.equals(previous), mode + ' must change the rendered anatomy')
    previous = changed
  }
  await appearance.selectOption('surface')
  assert.ok((await capture()).equals(surface), 'restoring the source appearance restores the same image')
  const unfold = page.getByRole('slider', {name:'Exploded view'})
  await unfold.press('End')
  assert.ok(!(await capture()).equals(surface), 'exploding changes the skeletal geometry on screen')
  await unfold.press('Home')
  assert.ok((await capture()).equals(surface), 'reassembly restores the same anatomical surface')
  assert.deepEqual(errors, [])
  console.log('Skeletal GLB: camera-free surface, cyan and wireframe transitions verified on one canvas')
  await page.close()
} finally { await browser?.close(); await server.close() }

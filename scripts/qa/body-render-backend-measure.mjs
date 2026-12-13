// Body superpage organ atlas: which backend actually renders, whether the device would have been
// eligible for WebGPU, and how long until the first frame that contains the model, on a phone
// viewport and a desktop viewport.
//
// The WebGPU renderer is not shipped yet (see createBodyRenderer.ts: importing three/webgpu costs
// ~31 kB gzip on every 3D page), so every run must render on WebGL2. Two browser profiles:
//  - "default": the runner's normal Chromium flags (WebGL2 via SwiftShader).
//  - "webgpu":  Chromium flags that allow a SwiftShader WebGPU adapter, with the WebGPU override set.
//               Records whether the probe found an adapter (data-webgpu-eligible); it must still
//               render on WebGL2 and say so.
//
// Fails when: the canvas carries no backend label, the label disagrees with the context the canvas
// really holds, anything but WebGL2 renders, the canvas is blank, no model frame time is recorded,
// or the page throws.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const URL_FIXTURE = process.env.ATLAS_QA_URL || 'http://127.0.0.1:5180/scripts/qa/atlasviewer-fixture.html'
const OUTPUT = process.env.BODY_RENDER_QA_OUTPUT || '/tmp/panacea-body-render'
await mkdir(OUTPUT, { recursive: true })

const PROFILES = {
  default: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'], override: null },
  webgpu: {
    args: [
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader',
    ],
    override: 'webgpu',
  },
}
const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 3 },
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
]

async function nonBlankColors(page, canvas) {
  const png = await canvas.screenshot({ timeout: 60_000 })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const c = document.createElement('canvas')
    c.width = image.width; c.height = image.height
    const ctx = c.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const rgba = ctx.getImageData(0, 0, image.width, image.height).data
    const colors = new Set()
    for (let i = 0; i < rgba.length; i += 16) colors.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`)
    return colors.size
  }, png.toString('base64'))
}

const evidence = []
for (const [profileName, profile] of Object.entries(PROFILES)) {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: profile.args,
  })
  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.isMobile,
      })
      if (profile.override) {
        await context.addInitScript((v) => { localStorage.setItem('panacea.render.backend', v) }, profile.override)
      }
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      const t0 = Date.now()
      await page.goto(URL_FIXTURE, { waitUntil: 'domcontentloaded' })
      const canvas = page.locator('canvas[data-atlas-viewer3d]')
      await canvas.waitFor({ timeout: 60_000 })
      await page.waitForFunction(() => document.querySelector('canvas[data-atlas-viewer3d]')?.dataset.firstModelFrameMs, null, { timeout: 90_000 })
      const wallMs = Date.now() - t0

      const info = await canvas.evaluate((n) => ({
        backend: n.dataset.renderBackend ?? null,
        webgpuEligible: n.dataset.webgpuEligible ?? null,
        reason: n.dataset.renderBackendReason ?? null,
        firstModelFrameMs: Number(n.dataset.firstModelFrameMs),
        hasWebgpuApi: 'gpu' in navigator,
        // getContext returns the context the canvas already holds, or null for a different kind.
        holdsWebgpu: Boolean(n.getContext('webgpu')),
        holdsWebgl2: Boolean(n.getContext('webgl2')),
      }))
      const colors = await nonBlankColors(page, canvas)
      await canvas.screenshot({ path: `${OUTPUT}/${profileName}-${vp.name}.png`, timeout: 60_000 })
      const row = { profile: profileName, viewport: vp.name, ...info, wallMsToModelFrame: wallMs, colors, pageErrors: errors }
      evidence.push(row)
      console.log(`body-render: ${profileName} ${vp.name} backend=${info.backend} webgpuEligible=${info.webgpuEligible} firstModelFrameMs=${info.firstModelFrameMs} wallMs=${wallMs} colors=${colors} reason="${info.reason}"`)

      assert.equal(info.backend, 'webgl2', `${profileName}/${vp.name}: expected the WebGL2 renderer, got ${info.backend}`)
      assert.ok(info.holdsWebgl2 && !info.holdsWebgpu, `${profileName}/${vp.name}: labelled webgl2 but the canvas is not a WebGL2 canvas`)
      assert.ok(info.webgpuEligible === 'true' || info.webgpuEligible === 'false', `${profileName}/${vp.name}: no WebGPU eligibility recorded`)
      if (vp.isMobile && !profile.override) assert.equal(info.webgpuEligible, 'false', 'phone viewport stays in the WebGL2 tier without an override')
      assert.ok(Number.isFinite(info.firstModelFrameMs) && info.firstModelFrameMs >= 0, `${profileName}/${vp.name}: no model frame time`)
      assert.ok(colors > 100, `${profileName}/${vp.name}: blank or flat canvas (${colors} colors)`)
      assert.deepEqual(errors, [], `${profileName}/${vp.name}: page errors`)
      await context.close()
    }
  } finally {
    await browser.close()
  }
}

await writeFile(`${OUTPUT}/body-render-evidence.json`, JSON.stringify(evidence, null, 2))
const webgpuEligible = evidence.filter((r) => r.webgpuEligible === 'true').length
console.log(JSON.stringify({ measurements: evidence.length, webgpuEligible, webgl2Rendered: evidence.filter((r) => r.backend === 'webgl2').length }))

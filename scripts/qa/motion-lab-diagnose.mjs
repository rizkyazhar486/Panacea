// TEMPORARY: where does the time per analysed frame go in CI? Removed before merge.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const base = 'http://127.0.0.1:4173/'
const file = (p) => fileURLToPath(new URL(p, import.meta.url))
const clip = file('./fixtures/motion-lab/walk-side-view.webm')
const ANGLE = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

const instrument = () => {
  window.__seeks = []
  window.__gl = {}
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) {
    if (!this.isConnected) {
      const s = { start: performance.now(), end: null }
      window.__seeks.push(s)
      this.addEventListener('seeked', () => { s.end = performance.now() }, { once: true })
    }
    d.set.call(this, v)
  } })
  const P = WebGL2RenderingContext.prototype
  for (const name of Object.getOwnPropertyNames(P)) {
    const desc = Object.getOwnPropertyDescriptor(P, name)
    if (typeof desc.value !== 'function') continue
    P[name] = function (...a) {
      const t = performance.now()
      try { return desc.value.apply(this, a) } finally {
        const ds = this.canvas?.dataset ?? {}
        const key = `${ds.atlasViewer3d ? 'atlas' : ds.retargetedRig ? 'rig' : `${this.canvas?.width}x${this.canvas?.height}`}.${name}`
        const e = (window.__gl[key] ??= [0, 0]); e[0]++; e[1] += performance.now() - t
      }
    }
  }
}
const read = (page) => page.evaluate(() => ({ now: performance.now(), seeks: window.__seeks, gl: structuredClone(window.__gl) }))
const mean = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null

function report(name, a, b) {
  const s = b.seeks.slice(a.seeks.length).filter((x) => x.end)
  const next = s.slice(0, -1).map((x, i) => [x, s[i + 1]])
  const gl = Object.entries(b.gl).map(([k, [n, ms]]) => [k, n - (a.gl[k]?.[0] ?? 0), Math.round(ms - (a.gl[k]?.[1] ?? 0))]).filter((e) => e[1] > 0).sort((x, y) => y[2] - x[2]).slice(0, 7)
  console.log(`RESULT ${name}: ${s.length} frames in ${Math.round((b.now - a.now) / 1000)} s; seek ${mean(s.map((x) => x.end - x.start))} ms; model and rest ${mean(next.map(([x, y]) => y.start - x.end))} ms; first frame ${b.seeks[1] ? Math.round(b.seeks[1].start - b.seeks[0].start) : '-'} ms; gl calls [name, count, ms]: ${JSON.stringify(gl)}`)
}

async function lab(name, args, { css = '', hideRoot = false } = {}) {
  const browser = await chromium.launch({ headless: true, args })
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
    page.setDefaultTimeout(90_000)
    await page.addInitScript(instrument)
    await page.goto(`${base}#/body-explorer?folds=open`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Motion biomechanics', exact: true }).click()
    const root = page.locator('[data-biomechanics-motion-lab="v1"]')
    await root.locator('input[type="file"]').setInputFiles(clip)
    await root.getByText(/ready\. Duration 3\.\d seconds/).waitFor({ state: 'attached' })
    if (css) await page.addStyleTag({ content: css })
    await root.getByRole('button', { name: 'Analyze motion' }).click()
    if (hideRoot) await page.addStyleTag({ content: '#root{display:none!important}' })
    await page.waitForFunction(() => window.__seeks.length > 2, null, { timeout: 120_000, polling: 500 })
    const a = await read(page)
    await page.waitForTimeout(25_000)
    report(name, a, await read(page))
  } catch (e) { console.log(`RESULT ${name}: failed: ${e.message.split('\n')[0]}`) } finally { await browser.close() }
}

async function bare(name, args) {
  const browser = await chromium.launch({ headless: true, args })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(120_000)
    await page.addInitScript(instrument)
    const dir = '../../node_modules/@mediapipe/tasks-vision/'
    const serve = { 'index.html': ['text/html', '<!doctype html><title>bare</title>'], 'v.mjs': ['text/javascript', readFileSync(file(`${dir}vision_bundle.mjs`))], 'l.js': ['text/javascript', readFileSync(file(`${dir}wasm/vision_wasm_internal.js`))], 'l.wasm': ['application/wasm', readFileSync(file(`${dir}wasm/vision_wasm_internal.wasm`))], 'c.webm': ['video/webm', readFileSync(clip)] }
    await page.route('**/__mp/*', (r) => { const [contentType, body] = serve[r.request().url().split('/').pop()]; return r.fulfill({ contentType, body }) })
    await page.goto(`${base}__mp/index.html`)
    await page.evaluate(() => {
      window.__run = (async () => {
        const { PoseLandmarker } = await import('/__mp/v.mjs')
        const m = await PoseLandmarker.createFromOptions({ wasmLoaderPath: '/__mp/l.js', wasmBinaryPath: '/__mp/l.wasm' }, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 })
        const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(await (await fetch('/__mp/c.webm')).blob())
        await new Promise((r) => v.addEventListener('loadeddata', r, { once: true }))
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.currentTime = i / 15 })
          m.detectForVideo(v, i * 67 + 1)
          await new Promise((r) => setTimeout(r, 0))
        }
      })()
      window.__run.catch((e) => { window.__err = String(e) })
    })
    await page.waitForFunction(() => window.__err || window.__seeks.length > 2, null, { timeout: 120_000, polling: 500 })
    const err = await page.evaluate(() => window.__err)
    if (err) throw new Error(err)
    const a = await read(page)
    await page.waitForTimeout(15_000)
    report(name, a, await read(page))
  } catch (e) { console.log(`RESULT ${name}: failed: ${e.message.split('\n')[0]}`) } finally { await browser.close() }
}

const still = '*,*::before,*::after{animation:none!important;transition:none!important;backdrop-filter:none!important;filter:none!important}'
await bare('model alone on an empty page', ANGLE)
await lab('lab as shipped', ANGLE)
await lab('lab, no css animation or blur', ANGLE, { css: still })
await lab('lab, stage and atlas hidden too', ANGLE, { css: `${still}#panggung-anatomi,[data-atlas-viewer3d]{display:none!important}` })
await lab('lab, whole page hidden', ANGLE, { hideRoot: true })
await lab('lab, default compositor flags', ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

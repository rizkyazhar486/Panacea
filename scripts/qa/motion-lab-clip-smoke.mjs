// Motion Lab with a REAL clip of a person walking, in a real browser, desktop and phone:
// load the clip -> on-device pose tracking -> landmarks, joint angles and the skeleton rig follow the video.
// Offline tests cover the maths; only this covers the model, the video decoder, WebGL and the rig file together.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const url = process.env.MOTION_QA_URL || 'http://127.0.0.1:4173/#/body-explorer?folds=open'
const out = process.env.MOTION_QA_OUTPUT || 'test-results/motion-lab-clip'
const clip = fileURLToPath(new URL('./fixtures/motion-lab/walk-side-view.webm', import.meta.url))
mkdirSync(out, { recursive: true })

const check = (ok, message) => { if (!ok) throw new Error(message) }
const browser = await chromium.launch({
  headless: true,
  // WebGL runs in software here. Do not add --use-angle=swiftshader: it also composites the page through software GL, so
  // the page's animated blurs hold up the model's frame reads (measured 5.6 s per frame, against 0.06 s without it).
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})

async function openLab(options, { webgl = true } = {}) {
  const context = await browser.newContext(options)
  if (!webgl) {
    await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        return /webgl|webgpu/.test(kind) ? null : original.call(this, kind, ...rest)
      }
    })
  }
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const start = Date.now()
  const step = (text) => console.log(`${((Date.now() - start) / 1000).toFixed(0)} s: ${text}`)
  const lab = page.locator('[data-biomechanics-motion-lab="v1"]')
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Motion biomechanics', exact: true }).click()
    await lab.waitFor({ state: 'attached' })
    step('lab open')
    // The atlas on the same page loads its models on the main thread, which in software WebGL can hold up the file input.
    await page.getByText('Loading anatomy', { exact: false }).first().waitFor({ state: 'hidden', timeout: 120_000 })
    step('atlas loaded')
    await lab.locator('input[type="file"]').setInputFiles(clip)
    await lab.getByText(/ready\. Duration 3\.\d seconds/).waitFor({ state: 'attached' })
    step('clip loaded')
    await lab.getByRole('button', { name: 'Analyze motion' }).click()
    await analysisEnd(page, lab, errors)
  } catch (error) {
    step(`stopped; page errors: ${errors.join(' | ') || 'none'}`)
    await page.screenshot({ path: `${out}/open-failure.png` }).catch(() => {})
    await context.close()
    throw error
  }
  return { context, page, lab, errors }
}

// Logs progress while the model runs, so a CI log tells a slow runner from a stuck analysis.
async function analysisEnd(page, lab, errors) {
  const panel = lab.locator('[data-motion-analysis]')
  const start = Date.now()
  let last = ''
  while (Date.now() - start < 360_000) {
    const state = await panel.getAttribute('data-motion-analysis')
    const seconds = ((Date.now() - start) / 1000).toFixed(0)
    if (state === 'done' || state === 'error') { console.log(`analysis ${state} after ${seconds} s`); return }
    const text = (await panel.getByText(/Tracking landmarks/).textContent({ timeout: 5_000 }).catch(() => '')).trim()
    if (text !== last) { console.log(`${seconds} s: ${text}`); last = text }
    await page.waitForTimeout(2_000)
  }
  await page.screenshot({ path: `${out}/analysis-timeout.png` }).catch(() => {})
  throw new Error(`analysis did not finish in 360 s, last seen "${last}"; page errors: ${errors.join(' | ') || 'none'}`)
}

// Where the walker is in the clip, read by eye from the frames (clip pixels, shoulders to toes and hand to hand).
const WALKER = { 0.4: [770, 145, 878, 405], 0.9: [622, 145, 795, 405], 1.4: [483, 140, 665, 403] }

/** Box around the clearly drawn landmarks, in clip pixels. */
const overlayBox = (page) => page.evaluate(() => {
  const canvas = document.querySelector('[data-pose-overlay]')
  const video = document.querySelector('[data-biomechanics-motion-lab] video')
  const { width, height } = canvas
  const alpha = canvas.getContext('2d').getImageData(0, 0, width, height).data
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha[(y * width + x) * 4 + 3] < 200) continue
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
  }
  const scale = Math.min(width / video.videoWidth, height / video.videoHeight)
  const left = (width - video.videoWidth * scale) / 2
  const top = (height - video.videoHeight * scale) / 2
  return box.map((v, i) => Math.round((v - (i % 2 ? top : left)) / scale))
})

async function seek(page, t) {
  await page.evaluate((time) => new Promise((resolve) => {
    const video = document.querySelector('[data-biomechanics-motion-lab] video')
    video.pause()
    video.addEventListener('seeked', () => setTimeout(resolve, 600), { once: true })
    video.currentTime = time
  }), t)
}

// The rig canvas is transparent and the page behind it is animated, so a plain screenshot changes even when the skeleton
// does not. Everything but the canvas is hidden for the picture.
const RIG_ONLY = `
  html, body { background: #000 !important; }
  html::before, html::after, body::before, body::after { content: none !important; }
  body * { visibility: hidden !important; }
  canvas[data-retargeted-rig="true"] { visibility: visible !important; }
`

/** Where and how much two pictures of the rig differ, so a CI log can say what moved. */
const pictureDiff = (page, a, b) => page.evaluate(async (pngs) => {
  const [p, q] = await Promise.all(pngs.map(async (png) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, bitmap.width, bitmap.height)
  }))
  let count = 0, most = 0
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(p.data[i + k] - q.data[i + k])))
    if (!d) continue
    const x = (i / 4) % p.width, y = Math.floor(i / 4 / p.width)
    count++; most = Math.max(most, d)
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
  }
  return `${count} of ${p.width * p.height} pixels differ, by at most ${most}/255, inside ${box}`
}, [a, b].map((png) => png.toString('base64')))

/** The rig as drawn for the current video moment: the caption has the time, and two pictures in a row are the same. */
async function settledRig(page, lab, rig, t) {
  let caption = '', before = null, last = null
  for (let i = 0; i < 40; i++) {
    caption = await lab.getByText(/limb segments tracked/).textContent()
    const shot = await rig.screenshot({ animations: 'disabled', style: RIG_ONLY })
    if (Math.abs(Number(caption.match(/video frame at ([\d.]+) s/)?.[1]) - t) < 0.05 && before?.equals(shot)) return { caption, shot }
    last = before; before = shot
    await page.waitForTimeout(250)
  }
  writeFileSync(`${out}/unsettled-rig.png`, before)
  console.log(`the last two pictures: ${await pictureDiff(page, last, before)}`)
  throw new Error(`the skeleton did not settle at ${t} s, caption: "${caption}"`)
}

async function run(name, options) {
  const { context, page, lab, errors } = await openLab(options)
  try {
    const failure = await lab.locator('[data-motion-analysis] [role="alert"]').allTextContents()
    check(failure.length === 0, `analysis failed: ${failure.join(' ')}`)
    const [detected, frames] = (await lab.getByText(/^Frames:/).textContent()).match(/\d+/g).map(Number)
    check(frames >= 40 && detected / frames >= 0.9, `a person was found in only ${detected}/${frames} frames`)

    await page.locator('[data-retargeted-rig-state="ready"]').waitFor()
    const bones = await page.locator('[data-rig-bones]').getAttribute('data-rig-bones')
    check(bones === '10', `the rig bound ${bones}/10 limb segments`)

    const rows = async () => Object.fromEntries((await lab.locator('table').filter({ hasText: 'ROM 2D' }).locator('tbody tr').allInnerTexts())
      .map((row) => row.split('\t').map((c) => c.trim())).map(([joint, now2d, now3d, range, rom]) => [joint, { now2d, now3d, range, rom }]))
    const rig = page.locator('canvas[data-retargeted-rig="true"]')
    const panes = lab.locator('video').locator('xpath=ancestor::div[contains(@class,"grid")][1]')
    const samples = []
    for (const t of [0.4, 0.9, 1.4]) {
      await seek(page, t)
      const { caption, shot } = await settledRig(page, lab, rig, t)
      const tracked = Number(caption.match(/(\d+)\/10/)[1])
      check(tracked >= 6, `only ${tracked}/10 segments tracked at ${t} s`)
      const box = await overlayBox(page)
      const off = Math.max(...box.map((v, i) => Math.abs(v - WALKER[t][i])))
      console.log(`${name} ${t} s: landmarks span ${box}, walker is at ${WALKER[t]}, largest gap ${off} px`)
      check(off <= 40, `the landmarks are ${off} px off the walker at ${t} s`)
      samples.push({ t, tracked, box, angles: await rows(), caption, shot })
      await panes.screenshot({ path: `${out}/${name}-${t}s.png` })
    }
    // The skeleton moves with the video: different moments differ, and the same moment gives the same picture.
    check(!samples[0].shot.equals(samples[1].shot) && !samples[1].shot.equals(samples[2].shot), 'the skeleton did not move between video frames')
    await seek(page, 0.4)
    const again = await settledRig(page, lab, rig, 0.4)
    if (!again.shot.equals(samples[0].shot)) console.log(`the same moment twice: ${await pictureDiff(page, samples[0].shot, again.shot)}`)
    check(again.shot.equals(samples[0].shot), `the same video moment did not give the same skeleton pose: "${samples[0].caption}" then "${again.caption}"`)

    // Walking bends the knees: a flat line would mean the angles are not read from the person.
    const knees = Object.entries(samples[0].angles).filter(([joint]) => /knee/i.test(joint)).map(([, a]) => Number.parseFloat(a.rom))
    check(knees.length === 2 && Math.max(...knees) >= 25 && Math.max(...knees) <= 110, `knee range over the clip is ${knees.join(' and ')} degrees`)

    // Playback drives the same readout.
    await page.evaluate(() => { const v = document.querySelector('[data-biomechanics-motion-lab] video'); v.currentTime = 0; return v.play() })
    await page.waitForTimeout(2500)
    check(await page.evaluate(() => document.querySelector('[data-biomechanics-motion-lab] video').currentTime) > 0.5, 'the clip did not play')

    await lab.locator('[data-motion-analysis]').screenshot({ path: `${out}/${name}-angles.png` })
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    check(width[0] <= width[1], `the page is ${width[0]} px wide on a ${width[1]} px screen`)
    check(errors.length === 0, `page errors: ${errors.join(' | ')}`)
    return { name, detected, frames, bones, samples: samples.map(({ shot: _shot, ...s }) => s) }
  } catch (error) {
    await page.screenshot({ path: `${out}/${name}-failure.png` }).catch(() => {})
    throw new Error(`${name}: ${error.message}`)
  } finally {
    await context.close()
  }
}

async function runWithoutWebgl() {
  const { context, lab } = await openLab({ viewport: { width: 1440, height: 900 } }, { webgl: false })
  try {
    const text = (await lab.locator('[data-motion-analysis] [role="alert"]').allTextContents()).join(' ')
    check(/needs WebGL2/.test(text), `without WebGL the lab said: "${text}"`)
    return { name: 'no-webgl', message: text }
  } finally {
    await context.close()
  }
}

let failed = null
const results = []
try {
  results.push(await run('desktop', { viewport: { width: 1440, height: 900 } }))
  results.push(await run('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }))
  results.push(await runWithoutWebgl())
} catch (error) {
  failed = error
} finally {
  await browser.close()
}
writeFileSync(`${out}/result.json`, JSON.stringify({ passed: !failed, error: failed?.message ?? null, results }, null, 2))
console.log(JSON.stringify(results, null, 1))
if (failed) { console.error(`Motion Lab clip FAILED: ${failed.message}`); process.exit(1) }
console.log('Motion Lab clip passed: pose, joint angles and the skeleton follow a real walking clip on desktop and phone; no WebGL is explained.')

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
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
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
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Motion biomechanics', exact: true }).click()
  const lab = page.locator('[data-biomechanics-motion-lab="v1"]')
  await lab.locator('input[type="file"]').setInputFiles(clip)
  await lab.getByText(/ready\. Duration 3\.\d seconds/).waitFor({ state: 'attached' })
  await lab.getByRole('button', { name: 'Analyze motion' }).click()
  await page.waitForFunction(() => ['done', 'error'].includes(document.querySelector('[data-motion-analysis]')?.dataset.motionAnalysis), null, { timeout: 240_000 })
  return { context, page, lab, errors }
}

async function seek(page, t) {
  await page.evaluate((time) => new Promise((resolve) => {
    const video = document.querySelector('[data-biomechanics-motion-lab] video')
    video.pause()
    video.addEventListener('seeked', () => setTimeout(resolve, 600), { once: true })
    video.currentTime = time
  }), t)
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
      const caption = await lab.getByText(/limb segments tracked/).textContent()
      const tracked = Number(caption.match(/(\d+)\/10/)[1])
      check(tracked >= 6, `only ${tracked}/10 segments tracked at ${t} s`)
      samples.push({ t, tracked, angles: await rows(), shot: await rig.screenshot() })
      await panes.screenshot({ path: `${out}/${name}-${t}s.png` })
    }
    // The skeleton moves with the video: different moments differ, and the same moment gives the same picture.
    check(!samples[0].shot.equals(samples[1].shot) && !samples[1].shot.equals(samples[2].shot), 'the skeleton did not move between video frames')
    await seek(page, 0.4)
    check((await rig.screenshot()).equals(samples[0].shot), 'the same video moment did not give the same skeleton pose')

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
  results.push(await run('desktop', { viewport: { width: 1440, height: 900 }, recordVideo: { dir: out, size: { width: 1440, height: 900 } } }))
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

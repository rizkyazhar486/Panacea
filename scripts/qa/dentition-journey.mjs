import { chromium, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const url = process.env.ORGAN3D_QA_URL || 'http://127.0.0.1:4173/#/body-explorer'
const output = process.env.DENTITION_EVIDENCE
if (output) await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL, args: ['--enable-unsafe-swiftshader'] })
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390, reducedMotion: 'reduce' })
    page.setDefaultTimeout(45000)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const row = page.locator('#organ-dekat')
    const button = row.getByRole('button', { name: 'Gigi & gusi' })
    const loaded = page.waitForResponse(r => r.url().endsWith('/organs-atlas/dentition.glb'))
    await button.press('Enter')
    expect((await loaded).ok()).toBe(true)
    await expect(row).toContainText('Model referensi · laki-laki dewasa')
    const stage = page.locator('#panggung-anatomi')
    const canvas = stage.locator('canvas[data-organ-model3d]')
    await expect(canvas).toHaveAttribute('data-organ-mesh', '30', { timeout: 45000 })
    await stage.evaluate(el => el.scrollIntoView({ block: 'center' }))
    const box = await canvas.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const label = stage.locator('p[aria-live="polite"]')
    for (const offset of [0, -0.04, 0.04, -0.1, 0.1]) {
      if (width === 390) await page.touchscreen.tap(x, y + offset * box.height)
      else await page.mouse.click(x, y + offset * box.height)
      if (/tooth|Gingiva/i.test(await label.innerText())) break
    }
    await expect(label).toHaveText(/tooth|Gingiva/i)
    console.log(width, await label.innerText())
    if (output) await page.screenshot({ path: output + '/' + width + '.png' })
    for (const offset of [0.065, 0.09, 0.045, 0.12, -0.05]) {
      await page.mouse.click(x + 5, y + offset * Math.min(box.height, box.width))
      if (/tooth/i.test(await label.innerText())) break
    }
    await expect(label).toHaveText(/tooth/i)
    console.log(width, await label.innerText())
    async function checkControls() {
      const before = await canvas.screenshot()
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 65, y + 25, { steps: 8 })
      await page.mouse.up()
      await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)
      const rotated = await canvas.screenshot()
      await stage.getByRole('button', { name: 'Zoom In', exact: true }).click()
      await expect.poll(async () => (await canvas.screenshot()).equals(rotated)).toBe(false)
      await stage.getByRole('button', { name: 'Whole body' }).click()
      await expect(canvas).toHaveCount(0)
    }
    await checkControls()
    await row.getByRole('button', { name: 'Saraf orbita' }).press('Enter')
    await expect(canvas).toHaveAttribute('data-organ-mesh', '28')
    await stage.evaluate(el => el.scrollIntoView({ block: 'center' }))
    const selector = stage.getByLabel('Pilih struktur orbita')
    await expect(selector.locator('option')).toHaveCount(29)
    for (const name of ['Right ciliary ganglion', 'Left frontal nerve', 'Right long ciliary nerve', 'Left supra-orbital nerve', 'Right trochlear nerve',
      'Kiri (inferensi) · Short ciliary nerve · FJ1319', 'Kanan (inferensi) · Short ciliary nerve · FJ1370']) {
      const previous = await canvas.screenshot()
      await selector.selectOption({ label: name })
      await expect(label).toHaveText(name)
      await expect.poll(async () => (await canvas.screenshot()).equals(previous)).toBe(false)
    }
    if (output) await page.screenshot({ path: output + '/orbit-' + width + '.png' })
    await checkControls()
    console.log(width, 'load, pick, rotate, zoom, return passed')
    await page.close()
  }
} finally {
  await browser.close()
}

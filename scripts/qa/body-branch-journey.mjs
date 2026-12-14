import { chromium, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const out = process.env.EVIDENCE_DIR
const baseline = process.env.BASELINE === '1'
const tag = baseline ? 'before' : 'after'
const url = process.env.ORGAN3D_QA_URL
if (out) await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL, args: ['--enable-unsafe-swiftshader'] })
const routes = [
  ['Kidney & urinary tract', 'nefrologi', 'Ginjal kiri', 'Nefron', /Renal & Nephron/i],
  ['Lungs', 'paru', 'Lobus atas paru kiri', 'Alveolus', /alveolar gas equation/i],
]
try {
  console.log(browser.version(), process.platform, process.arch)
  for (const width of [390, 1280]) {
    for (const [title, id, part, detail, heading] of routes) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390, reducedMotion: 'reduce', serviceWorkers: 'block' })
      if (process.env.SLOW && width === 390) {
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        // Limit only the public GLB. Throttling Vite's thousands of source modules would measure dev tooling.
        await page.route('**/atlas/' + id + '.glb', async route => {
          const response = await route.fetch()
          const bytes = (await response.body()).length
          await new Promise(resolve => setTimeout(resolve, 150 + bytes / 500))
          await route.fulfill({ response })
        })
      }
      const prefix = out && out + '/' + tag + '-' + id + '-' + width
      const privateRoute = /\/(clinical|patients?|encounters?|emr|medical-records?)(\/|$)/i
      let sensitiveRequests = 0
      page.on('request', r => { const path = new URL(r.url()).pathname
        if (r.resourceType() === 'script' && path === '/src/components/clinical/CariStrukturCepat.tsx') return
        if (privateRoute.test(path)) sensitiveRequests++ })
      await page.addInitScript(() => {
        performance.setResourceTimingBufferSize(10000)
        // Read the entire WebGL buffer after rendering, before compositing. Rounded
        // CSS corners otherwise include pixels of the animated page behind the canvas.
        const raf = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = cb => raf(time => {
          cb(time)
          if (window.captureFrame && window.drawnCanvas) {
            window.captureFrame(window.drawnCanvas.toDataURL())
            window.captureFrame = null
          }
          window.drawnCanvas = null
        })
        const gl = WebGL2RenderingContext.prototype
        for (const method of ['drawElements', 'drawArrays']) {
          const draw = gl[method]
          gl[method] = function (...args) {
            const result = draw.apply(this, args)
            if (this.canvas.dataset?.organMesh) window.drawnCanvas = this.canvas
            if (this.canvas.dataset?.organMesh && !this.canvas.dataset.firstDraw) this.canvas.dataset.firstDraw = performance.now()
            return result
          }
        }
      })
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      const row = page.locator('#organ-dekat')
      const stage = page.locator('#panggung-anatomi')
      const canvas = stage.locator('canvas[data-organ-model3d]')
      const organ = row.getByRole('button', { name: title, exact: true })
      await organ.focus()
      await organ.evaluate(el => el.addEventListener('click', () => performance.mark('open'), { once: true }))
      await organ.press('Enter')
      await expect(canvas).toHaveAttribute('data-first-draw', /\d/, { timeout: 45000 })
      await stage.evaluate(el => el.scrollIntoView({ block: 'center' }))
      const metrics = await canvas.evaluate((el,id) => ({
        firstDrawMs: Math.round(Number(el.dataset.firstDraw) - performance.getEntriesByName('open')[0].startTime),
        navigationToDrawMs: Math.round(Number(el.dataset.firstDraw)),
        modelBytes: performance.getEntriesByType('resource').find(r => r.name.endsWith('/atlas/'+id+'.glb'))?.encodedBodySize,
        transferBytes: [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')].reduce((n,r) => n+r.transferSize,0),
      }),id)
      if (prefix) {
        await stage.screenshot({ path: prefix + '.png' })
        await canvas.evaluate(el => {
          const stream = el.captureStream(30)
          const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
          window.recording = new Promise(resolve => {
            recorder.ondataavailable = async e => resolve([...new Uint8Array(await e.data.arrayBuffer())])
          })
          window.stopRecording = () => { recorder.stop(); stream.getTracks().forEach(t => t.stop()) }
          recorder.start()
        })
      }
      const box = await canvas.boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.evaluate(() => {
        window.framesQA = []
        const frame = t => { if (window.framesQA) { window.framesQA.push(t); requestAnimationFrame(frame) } }
        requestAnimationFrame(frame)
      })
      await page.mouse.move(x + 80, y + 30, { steps: 40 })
      await page.mouse.up()
      const frames = await page.evaluate(() => { const data = window.framesQA; window.framesQA = null; return data })
      const times = frames.slice(1).map((v, i) => v - frames[i]).sort((a,b) => a-b)
      expect(times.length).toBeGreaterThan(0)
      console.log(JSON.stringify({tag, id, width, ...metrics, samples: times.length, p95: times[Math.ceil(times.length * .95)-1]}))
      if (prefix) {
        const video = await page.evaluate(() => { window.stopRecording(); return window.recording })
        await writeFile(prefix+'.webm', Buffer.from(video))
      }
      const search = page.getByRole('searchbox', { name: 'Cari struktur' })
      console.log('guided search available', await search.count())
      if (!baseline) {
        const start = performance.now()
        await search.fill(part)
        await search.press('Enter')
        await expect(page.getByRole('button', { name: 'Isolasi', exact: true })).toBeVisible()
        await expect(page.getByText(id === 'paru' ? 'Superior lobe of left lung' : 'Left kidney', { exact:true }).first()).toBeVisible()
        console.log('automated search-to-label ms', Math.round(performance.now() - start))
        const previous = await canvas.screenshot()
        await page.getByRole('button', { name: 'Isolasi', exact: true }).click()
        await expect.poll(async () => (await canvas.screenshot()).equals(previous)).toBe(false)
        const isolated = await canvas.screenshot()
        await page.getByRole('button', { name: 'axial' }).click()
        await expect.poll(async () => (await canvas.screenshot()).equals(isolated)).toBe(false)
        await expect(page.getByLabel('Posisi potongan organ')).toBeVisible()
        await page.getByRole('button', { name: 'Utuh' }).click()
        const full = await canvas.screenshot()
        await stage.getByRole('button', { name: 'Zoom In', exact: true }).click()
        await expect.poll(async () => (await canvas.screenshot()).equals(full)).toBe(false)
        await expect(page.getByRole('link', {name:'Rujukan fungsi'})).toHaveAttribute('href', /^https:/)
        if (prefix) await page.screenshot({ path: prefix + '-focus.png' })
        // Match scroll position and focus outline to the return path, including subpixel edges.
        await stage.evaluate(el => { el.focus({ preventScroll:true }); el.scrollIntoView({ block:'center' }) })
        const frame = () => page.evaluate(() => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Model did not render')), 5000)
          window.captureFrame = value => { clearTimeout(timer); resolve(value) }
        }))
        const zoomed = await frame()
        expect(zoomed.length).toBeGreaterThan(1000)
        await page.getByRole('button', {name:detail, exact:true}).click()
        await expect(page.getByRole('heading', {name:heading}).first()).toBeVisible({timeout:15000})
        await page.getByRole('button',{name:'Kembali ke struktur'}).click()
        await expect(page.getByRole('button',{name:'Tampilkan semua', exact:true})).toHaveAttribute('aria-pressed','true')
        expect((await frame()) === zoomed).toBe(true)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      await page.route('**/atlas/'+id+'.glb', route => route.abort())
      await page.reload({ waitUntil:'domcontentloaded' })
      await organ.press('Enter')
      await expect(stage.getByRole('alert')).toBeVisible({timeout:15000})
      console.log('fallback reference', await page.getByRole('link',{name:'Rujukan fungsi'}).count(), 'clinical route matches', sensitiveRequests)
      expect(sensitiveRequests).toBe(0)
      if (!baseline) await expect(page.getByRole('link',{name:'Rujukan fungsi'})).toBeVisible()
      await page.close()
    }
  }
} finally { await browser.close() }

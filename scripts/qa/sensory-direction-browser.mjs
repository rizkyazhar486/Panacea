import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'

const base = new URL(process.env.SENSORY_DIRECTION_QA_URL || 'http://127.0.0.1:4173/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use an isolated built preview for this test')
const route = new URL('/#/?t=for-you', base).href
const directions = {
  north: 'Utara',
  east: 'Timur',
  south: 'Selatan',
  west: 'Barat',
}
const patterns = { '540,880': 'north', '880,880': 'east', '880,540': 'south', '540,540': 'west' }
const accountId = 'sensory-qa-local'
const patientId = 'sensory-qa-patient'
const historyKey = 'panacea.sensory.direction.v1.' + encodeURIComponent(JSON.stringify([accountId, patientId]))

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

async function withCase({ width, height, fallback = false }, run) {
  const mobile = width < 600
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
  })
  await context.addInitScript(({ accountId, patientId, origin, fallback }) => {
    if (location.origin !== origin) return
    const account = {
      id: accountId, patientId, email: 'sensory-qa@localhost.test', name: 'Sensory QA',
      role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(),
    }
    localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
    localStorage.setItem('panacea_onboarded_v1', '1')
    localStorage.setItem('panacea_assessment_prompt_v1', '1')

    if (fallback) {
      window.AudioContext = undefined
      window.webkitAudioContext = undefined
      const nativeGetContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return /webgl/i.test(kind) ? null : nativeGetContext.call(this, kind, ...args)
      }
      return
    }

    // Observe the native audio path through a pass-through analyser. The samples
    // demonstrate signal rendering upstream of the physical output device.
    const NativeAudioContext = window.AudioContext
    window.sensoryAudioProof = []
    window.AudioContext = class extends NativeAudioContext {
      currentCue = null

      createOscillator() {
        const oscillator = super.createOscillator()
        const cue = { frequencies: [], peak: 0 }
        oscillator.addEventListener('ended', () => cue.sample?.(), { once: true })
        this.currentCue = cue
        window.sensoryAudioProof.push(cue)
        const schedule = oscillator.frequency.setValueAtTime.bind(oscillator.frequency)
        oscillator.frequency.setValueAtTime = (frequency, time) => {
          cue.frequencies.push(frequency)
          return schedule(frequency, time)
        }
        return oscillator
      }

      createGain() {
        const gain = super.createGain()
        const cue = this.currentCue
        const connect = gain.connect.bind(gain)
        gain.connect = (destination, ...args) => {
          if (!cue || destination !== this.destination) return connect(destination, ...args)

          const analyser = this.createAnalyser()
          // Retain both notes so a busy software-rendered frame cannot skip a cue.
          analyser.fftSize = 32768
          connect(analyser, ...args)
          analyser.connect(destination)
          cue.sample = () => {
            const waveform = new Float32Array(analyser.fftSize)
            analyser.getFloatTimeDomainData(waveform)
            for (const value of waveform) cue.peak = Math.max(cue.peak, Math.abs(value))
            analyser.disconnect()
            delete cue.sample
          }
          return destination
        }
        return gain
      }
    }
  }, { accountId, patientId, origin: base.origin, fallback })

  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const response = await page.goto(route, { waitUntil: 'domcontentloaded' })
    assert.ok(response?.ok(), 'Built preview is reachable')
    await run(page)
    assert.deepEqual(errors, [], 'No uncaught page errors')
  } finally {
    await context.close()
  }
}

async function openLab(page) {
  await page.getByRole('button', { name: 'Latihan arah sensorik', exact: true }).click({ timeout: 20_000 })
  const lab = page.locator('[data-sensory-lab]')
  await expect(lab).toBeVisible({ timeout: 20_000 })
  const viewport = page.viewportSize()
  const bounds = await lab.boundingBox()
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1,
    'Lab content fits inside the viewport')
  return lab
}

function control(lab, name) {
  return lab.getByRole('button', { name, exact: true })
}

async function pauseAndResume(lab) {
  await control(lab, 'Jeda').click()
  await expect(lab.getByRole('status')).toHaveText('Sesi dijeda.')
  await expect(control(lab, 'Utara')).toBeHidden()
  await expect(lab.locator('[data-sensory-progress]')).toHaveText('Percobaan 1/8')
  await control(lab, 'Lanjut').click()
  await expect(lab.locator('[data-sensory-progress]')).toHaveText('Percobaan 1/8')
}

async function audioSession(page) {
  const lab = await openLab(page)
  await expect(lab.getByRole('radio', { name: 'Audio' })).toBeChecked()
  await control(lab, 'Mulai').click()
  await pauseAndResume(lab)
  const delivered = []

  for (let i = 0; i < 8; i++) {
    await expect(lab.locator('[data-sensory-progress]')).toHaveText(`Percobaan ${i + 1}/8`)
    const offset = await page.evaluate(() => window.sensoryAudioProof.length)
    await control(lab, 'Putar isyarat').click()
    await expect(control(lab, 'Utara')).toBeVisible()
    await expect(lab.getByRole('img', { name: 'Kompas virtual siap' })).toBeAttached()
    const proof = await page.waitForFunction(offset => window.sensoryAudioProof.slice(offset)
      .find(cue => cue.frequencies.length === 2 && cue.peak > 0.005), offset, { timeout: 5000 })
    const rendered = await proof.jsonValue()
    await proof.dispose()
    assert.ok(rendered && rendered.peak > 0.005 && rendered.peak < 0.1, 'Native audio signal renders with bounded amplitude')
    const direction = patterns[rendered.frequencies.join(',')]
    assert.ok(direction, 'The cue uses one of the four published tone patterns')
    delivered.push(direction)
    await control(lab, directions[direction]).click()
  }

  await expect(lab.locator('[data-sensory-result]')).toContainText(/8\/8 tepat · \d+ ms/)
  const sessionsBefore = await page.evaluate(key => localStorage.getItem(key), historyKey)
  assert.equal(sessionsBefore, null, 'Training does not save automatically')
  await control(lab, 'Simpan di perangkat').click()
  await expect(lab.getByRole('status')).toHaveText('Sesi tersimpan di perangkat ini.')
  await expect(control(lab, 'Simpan di perangkat')).toBeDisabled()
  const [session, ...extra] = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), historyKey)
  assert.equal(extra.length, 0)
  assert.equal(session.mode, 'audio')
  assert.equal(session.protocol, 'direction-v1')
  assert.deepEqual(session.trials.map(trial => trial.target), delivered)
  assert.deepEqual(session.trials.map(trial => trial.response), delivered)
  assert.deepEqual([...delivered].sort(), Object.keys(directions).flatMap(direction => [direction, direction]).sort())
  assert.ok(session.trials.every(trial => Number.isFinite(trial.elapsedMs) && trial.elapsedMs >= 0))

  await page.reload({ waitUntil: 'domcontentloaded' })
  const reloaded = await openLab(page)
  await reloaded.getByText('Riwayat · 1', { exact: true }).click()
  await expect(reloaded.getByRole('listitem').filter({ hasText: 'Audio · 8/8' })).toBeVisible()
  console.log(`sensory-direction-browser: ${page.viewportSize().width}px native audio, 8/8, pause/resume and save/reload passed`)
}

async function visualFallback(page) {
  const lab = await openLab(page)
  await expect(lab.locator('[data-sensory-direction-scene]')).toHaveAttribute('data-sensory-direction-scene', '2d')
  await control(lab, 'Contoh Utara').click()
  await expect(lab.getByRole('status')).toHaveText('Audio tidak tersedia. Pilih mode Visual.')
  await lab.getByRole('radio', { name: 'Visual' }).check()
  await control(lab, 'Mulai').click()

  for (let i = 0; i < 8; i++) {
    await expect(lab.locator('[data-sensory-progress]')).toHaveText(`Percobaan ${i + 1}/8`)
    await control(lab, 'Tampilkan isyarat').click()
    const cue = lab.getByRole('img', { name: /^Isyarat arah / })
    await expect(cue).toBeVisible()
    const label = (await cue.getAttribute('aria-label')).replace('Isyarat arah ', '')
    assert.ok(Object.values(directions).includes(label), 'The fallback still exposes the cue direction')
    await control(lab, label).click()
  }

  await expect(lab.locator('[data-sensory-result]')).toContainText(/8\/8 tepat · \d+ ms/)
  console.log('sensory-direction-browser: mobile 2D visual fallback, 8/8 passed')
}

try {
  await withCase({ width: 1440, height: 900 }, audioSession)
  await withCase({ width: 390, height: 844 }, audioSession)
  await withCase({ width: 390, height: 844, fallback: true }, visualFallback)
} finally {
  await browser.close()
}

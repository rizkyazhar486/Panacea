// Stage 1 of the hospital companion, end to end against the REAL app and the
// REAL server: a clinician opens an intake, a patient opens the link with no
// account on a phone viewport, writes in their own words and sends it, and the
// clinician reads it back exactly as written.
//
// What this proves that a unit test cannot: the patient route exists, the page
// renders for someone who is not signed in, and the browser's own request
// reaches the server. Synthetic accounts and synthetic patient words only.
//
// Run:  QA_URL=http://localhost:5190/ QA_API=http://127.0.0.1:18790 node scripts/qa/pre-consultation-intake-journey.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const appUrl = (process.env.QA_URL || 'http://localhost:5190/').replace(/\/$/, '')
const api = (process.env.QA_API || 'http://127.0.0.1:18790').replace(/\/$/, '')
const ownerEmail = process.env.OWNER_EMAIL || 'owner-f1@example.com'
const out = process.env.QA_OUT || 'artifacts/pre-consultation-intake-evidence.json'
await mkdir('artifacts', { recursive: true })

const evidence = { ok: false, appUrl, steps: [] }
const step = (name, detail) => { evidence.steps.push({ name, detail }); }

async function call(method, path, token, body) {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, body: data }
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page = await context.newPage()
page.setDefaultTimeout(45_000)
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))

// The patient's own words for this run. Deliberately free of any identifier,
// and deliberately carrying one red-flag phrase so the notice is exercised.
const patientWords = {
  reason: 'Dada saya terasa ditekan kalau jalan agak jauh, sudah dua minggu',
  ideas: 'Mungkin karena kecapekan kerja',
  concerns: 'Takut ini jantung seperti bapak saya dulu',
}

try {
  // 1. A verified clinician opens an intake through the real API.
  const owner = await call('POST', '/api/auth/dev-login', undefined, { email: ownerEmail, role: 'pasien', name: 'Owner QA' })
  if (owner.status !== 200) throw new Error(`owner login ${owner.status}`)
  const doc = await call('POST', '/api/auth/dev-login', undefined, { email: 'pc-journey-doc@localhost.test', role: 'dokter', name: 'dr. QA' })
  if (doc.status !== 200) throw new Error(`clinician login ${doc.status}`)
  const verified = await call('POST', `/api/doctors/${doc.body.user.id}/verify`, owner.body.token, { status: 'verified' })
  if (verified.status !== 200) throw new Error(`verify clinician ${verified.status}`)
  const made = await call('POST', '/api/pre-consultation/intakes', doc.body.token, { visitLabel: 'Poli jantung, uji QA', clinicianNote: 'Isi sebelum datang.' })
  if (made.status !== 200) throw new Error(`open intake ${made.status} ${JSON.stringify(made.body)}`)
  const sharePath = made.body.sharePath
  step('clinician opens an intake', sharePath)

  // 2. The patient opens the link with no account at all.
  await context.clearCookies()
  const res = await page.goto(`${appUrl}${sharePath}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  if (res && !res.ok()) throw new Error(`intake page returned HTTP ${res.status()}`)
  const form = page.locator('main[aria-labelledby="intake-title"]')
  await form.waitFor({ state: 'visible', timeout: 60_000 })
  const firstPrompt = page.locator('#intake-reason')
  await firstPrompt.waitFor({ state: 'visible', timeout: 60_000 })
  step('patient opens the link signed out', 'intake form visible')

  // The page must not ask for anything that identifies the patient.
  const labels = (await form.locator('label').allInnerTexts()).join(' ').toLowerCase()
  for (const word of ['nama lengkap', 'nomor telepon', 'nik', 'email']) {
    if (labels.includes(word)) throw new Error(`the intake form asks for "${word}"`)
  }

  // 3. The patient writes in their own words and sends.
  await firstPrompt.fill(patientWords.reason)
  await page.locator('#intake-ideas').fill(patientWords.ideas)
  await page.locator('#intake-concerns').fill(patientWords.concerns)
  await page.getByRole('button', { name: 'Kirim ke dokter', exact: true }).click()
  const sent = page.locator('[data-intake-sent="v1"]')
  await sent.waitFor({ state: 'visible', timeout: 60_000 })
  const sentText = await sent.innerText()
  if (!/sudah sampai ke dokter/i.test(sentText)) throw new Error(`no confirmation shown: ${sentText.slice(0, 120)}`)
  // Their own words matched a red flag, so the page must tell them not to wait.
  if (!/IGD|fasilitas kesehatan/i.test(sentText)) throw new Error('a red-flag answer did not raise the urgent notice')
  step('patient sends their answers', 'confirmation and urgent notice shown')

  // 4. The clinician reads it back, unchanged.
  const mine = await call('GET', '/api/pre-consultation/intakes', doc.body.token)
  if (mine.status !== 200) throw new Error(`clinician list ${mine.status}`)
  const row = (mine.body.intakes || []).find((i) => i.id === made.body.intake.id)
  if (!row?.submission) throw new Error('the clinician cannot see the submission')
  if (row.submission.answers.reason !== patientWords.reason) {
    throw new Error(`the patient wording changed: ${row.submission.answers.reason}`)
  }
  if (!row.submission.redFlags.includes('Nyeri dada')) {
    throw new Error(`red flag missing for the clinician: ${JSON.stringify(row.submission.redFlags)}`)
  }
  step('clinician reads the patient words back', row.submission.redFlags.join(' · '))

  // 5. The link is one-shot, and the page says so rather than failing silently.
  await page.goto(`${appUrl}${sharePath}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.getByRole('alert').first().waitFor({ state: 'visible', timeout: 60_000 })
  step('answered link closes', 'the page explains instead of showing an empty form')

  const fatal = pageErrors.filter((m) => !/ResizeObserver loop/.test(m))
  if (fatal.length) throw new Error(`Browser page errors: ${fatal.join(' | ')}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 2) throw new Error(`horizontal overflow ${overflow}px`)

  await page.screenshot({ path: 'artifacts/pre-consultation-intake.png' })
  evidence.ok = true
  console.log('pre-consultation-intake-journey OK', JSON.stringify(evidence.steps))
} catch (e) {
  evidence.error = e instanceof Error ? e.message : String(e)
  await page.screenshot({ path: 'artifacts/pre-consultation-intake-failure.png' }).catch(() => {})
  console.error('pre-consultation-intake-journey FAILED:', evidence.error)
  process.exitCode = 1
} finally {
  await writeFile(out, JSON.stringify(evidence, null, 2))
  await browser.close()
}

// Self-contained synthetic browser E2E proof for clinician two-visit follow-up comparison and AI-off manual SOAP (desktop 1280x900 + mobile 390x844).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close((e) => (e ? rej(e) : res(typeof a === 'object' && a ? a.port : 0))) }) })
async function waitForHttp(url, timeoutMs = 45_000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) { try { if ((await fetch(url, { signal: AbortSignal.timeout(1500) })).ok) return } catch {} await new Promise((r) => setTimeout(r, 250)) }
  throw new Error(`Timed out waiting for ${url}`)
}

const dataDir = mkdtempSync(join(tmpdir(), 'panacea-followup-e2e-'))
const [apiPort, webPort] = await Promise.all([freePort(), freePort()])
const apiBase = `http://127.0.0.1:${apiPort}`, webBase = `http://127.0.0.1:${webPort}`, ownerEmail = 'neon-e2e-owner@localhost.test'

const serverProc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: join(ROOT, 'server'), stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, NODE_ENV: 'development', PORT: String(apiPort), CORS_ORIGINS: webBase, JWT_SECRET: randomBytes(32).toString('hex'), ALLOW_DEV_LOGIN: 'true', OWNER_EMAIL: ownerEmail, COOKIE_SECURE: 'false', PANACEA_DATA_FILE: join(dataDir, 'data.json'), PANACEA_ARCHIVE_DIR: join(dataDir, 'archive'), MONGODB_URI: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '', RESEND_API_KEY: '', GOOGLE_CLIENT_ID: '' },
})
const viteProc = spawn(join(ROOT, 'node_modules/.bin/vite'), ['--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, VITE_API_URL: apiBase } })
const call = async (method, path, token, body) => {
  const res = await fetch(`${apiBase}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  return { status: res.status, body: await res.json().catch(() => null) }
}

let browser
try {
  await Promise.all([waitForHttp(`${apiBase}/api/health`), waitForHttp(webBase)])
  assert.equal((await call('GET', '/api/health')).body.features.ai, false, 'E2E server must run with AI OFF')

  const owner = (await call('POST', '/api/auth/dev-login', undefined, { email: ownerEmail, role: 'pasien', name: 'Synthetic Owner' })).body
  const docInit = (await call('POST', '/api/auth/dev-login', undefined, { email: 'neon-e2e-doc@localhost.test', role: 'dokter', name: 'Dr. E2E Care Team' })).body
  assert.equal((await call('POST', `/api/doctors/${docInit.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const doc = (await call('POST', '/api/auth/dev-login', undefined, { email: 'neon-e2e-doc@localhost.test', role: 'dokter', name: 'Dr. E2E Care Team' })).body
  assert.equal(doc.user.role, 'dokter')

  const patientId = 'pt-e2e-fu-1'
  assert.equal((await call('POST', '/api/clinical/patient', doc.token, { patient: { id: patientId, name: 'Synthetic FollowUp Demo', sex: 'L', dob: '1980-05-10', mrn: 'SYN-E2E-001', heightCm: 170, weightKg: 74, allergies: [], chronicConditions: ['Synthetic hypertension fixture'], riskFlags: ['chronic'], avatarColor: '#00BF63' } })).status, 200)
  const blankAnam = { keluhanUtama: 'Routine chronic follow-up visit 1 (synthetic)', rps: 'Stable baseline.', rpd: 'Synthetic hypertension fixture', rpk: '', riwayatKehamilan: '', riwayatPengobatan: '', riwayatAlergi: '', riwayatTumbuhKembang: '', riwayatNutrisi: '', riwayatImunisasi: '', riwayatSosialEkonomi: '' }
  assert.equal((await call('POST', '/api/clinical/record', doc.token, { patientId, record: { id: 'enc-e2e-v1', patientId, createdAt: '2026-12-03T08:00:00.000Z', updatedAt: '2026-12-03T08:30:00.000Z', anamnesis: blankAnam, physicalExam: { general: 'Alert', vitalsNote: 'Clinic visit 1 baseline', perSystem: 'Regular heart sounds', doctorVerified: true }, problems: [{ id: 'p-1', title: 'Blood pressure monitoring', basis: 'Recorded clinic readings', assessment: 'Continue follow-up' }], plan: [{ id: 'pl-1', category: 'Monitoring', text: 'Recheck in 7 days', source: 'Dokter', status: 'diverifikasi' }], references: [], signedAt: '2026-12-03T08:30:00.000Z' } })).status, 200)
  const v2Id = (await call('POST', '/api/clinical/encounter/close', doc.token, { patientId })).body.record.id

  const patientUser = (await call('POST', '/api/auth/dev-login', undefined, { email: 'neon-e2e-patient@localhost.test', role: 'pasien', name: 'Synthetic Patient' })).body
  const linkCode = (await call('POST', `/api/clinical/patient/${patientId}/link-code`, doc.token)).body.code
  assert.equal((await call('POST', '/api/clinical/link', patientUser.token, { code: linkCode })).status, 200)

  for (const [token, vital] of [
    [doc.token, { id: 'e2e-v1-clinic', encounterId: 'enc-e2e-v1', takenAt: '2026-12-03T08:15:00.000Z', systolic: 138, diastolic: 86, heartRate: 76, respRate: 16, tempC: 36.6, spo2: 98, weightKg: 74, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system' }],
    [patientUser.token, { id: 'e2e-v2-home', encounterId: v2Id, takenAt: '2026-12-10T06:45:00.000Z', systolic: 126, diastolic: 78, heartRate: 0, respRate: 0, tempC: 0, spo2: 0, measurementMethod: 'home-cuff', sourceKind: 'manual' }],
    [doc.token, { id: 'e2e-v2-clinic', encounterId: v2Id, takenAt: '2026-12-10T09:10:00.000Z', systolic: 0, diastolic: 0, heartRate: 72, respRate: 16, tempC: 36.6, spo2: 0, weightKg: 72, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system' }],
    [doc.token, { id: 'e2e-v2-revoked', encounterId: v2Id, takenAt: '2026-12-10T09:15:00.000Z', systolic: 195, diastolic: 118, heartRate: 112, respRate: 24, tempC: 38.9, spo2: 89, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system', revokedAt: '2026-12-11T00:00:00.000Z' }],
  ]) assert.equal((await call('POST', '/api/clinical/vital', token, { patientId, vital })).status, 200)

  for (const result of [
    { id: 'e2e-hba1c-1', encounterId: 'enc-e2e-v1', takenAt: '2026-12-03T07:30:00.000Z', category: 'Lab', name: 'HbA1c', value: '7.6', unit: '%', measurementMethod: 'hplc-ngsp', sourceKind: 'clinical-system' },
    { id: 'e2e-hba1c-2', encounterId: v2Id, takenAt: '2026-12-10T08:00:00.000Z', category: 'Lab', name: 'HbA1c', value: '7.1', unit: '%', measurementMethod: 'hplc-ngsp', sourceKind: 'clinical-system' },
    { id: 'e2e-glu-1', encounterId: 'enc-e2e-v1', takenAt: '2026-12-03T07:30:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '112', unit: 'mg/dL', measurementMethod: 'venous-enzymatic', sourceKind: 'clinical-system' },
    { id: 'e2e-glu-2', encounterId: v2Id, takenAt: '2026-12-10T08:00:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '6.2', unit: 'mmol/L', measurementMethod: 'venous-enzymatic', sourceKind: 'clinical-system' },
  ]) assert.equal((await call('POST', '/api/clinical/supportive', doc.token, { patientId, result })).status, 200)

  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const pageErrors = [], cloudAiRequests = []
  const watch = (p) => { p.on('pageerror', (e) => pageErrors.push(e.message)); p.on('request', (r) => { if (/openrouter\.ai|anthropic\.com/i.test(r.url())) cloudAiRequests.push(r.url()) }) }
  watch(page)

  const sess = JSON.stringify({ loginAt: Date.now(), account: { id: doc.user.id, email: doc.user.email, name: doc.user.name, role: 'dokter', strStatus: 'verified', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } })
  await page.addInitScript(([s, t]) => { localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t) }, [sess, doc.token])
  await page.goto(`${webBase}/#/emr`, { waitUntil: 'domcontentloaded', timeout: 60_000 })

  const panel = page.locator('[data-followup-visit-comparison="active"]')
  await panel.waitFor({ timeout: 30_000 })
  const weightText = await panel.locator('[data-followup-comparable-metric="vital.weight"]').innerText()
  assert.match(weightText, /74\s*→\s*72\s*kg/); assert.match(weightText, /−2\s*kg/); assert.match(weightText, /2026-12-03\s*→\s*2026-12-10/); assert.match(weightText, /clinic-cuff/)
  assert.match(await panel.locator('[data-followup-comparable-metric="supportive.hba1c"]').innerText(), /7\.6\s*→\s*7\.1\s*%/)
  assert.equal(await panel.locator('[data-followup-comparable-metric="vital.sbp"]').count(), 0)
  const sbpText = await panel.locator('[data-followup-withheld-metric="vital.sbp"]').innerText()
  assert.match(sbpText, /No delta computed/i); assert.match(sbpText, /138\s*mmHg/); assert.match(sbpText, /126\s*mmHg/); assert.match(sbpText, /clinic-cuff/); assert.match(sbpText, /home-cuff/)
  const gluText = await panel.locator('[data-followup-withheld-metric="supportive.fasting-glucose"]').innerText()
  assert.match(gluText, /112\s*mg\/dL/); assert.match(gluText, /6\.2\s*mmol\/L/); assert.match(gluText, /No delta computed/i)
  assert.equal((await panel.innerText()).includes('195'), false)

  await panel.locator('[data-followup-insert-soap]').click()
  await panel.locator('[data-followup-insert-status]').waitFor({ timeout: 5_000 })
  const soapVal = await page.locator('label', { hasText: 'Vital Signs (clinical notes)' }).locator('..').locator('textarea').inputValue()
  assert.match(soapVal, /Weight: 74 -> 72 kg/); assert.match(soapVal, /2026-12-03: 138 mmHg/); assert.match(soapVal, /2026-12-10: 126 mmHg/); assert.equal(soapVal.includes('195'), false)
  assert.equal((await page.getByText('Awaiting doctor verification').count()) > 0, true, 'must NOT auto-sign')

  await page.getByLabel('Manual problem title').fill('Hypertension follow-up review (manual)')
  await page.getByLabel('Manual problem basis').fill('Recorded clinic weight & separated home/clinic BP')
  await page.getByLabel('Manual problem assessment').fill('Clinician manual review completed without AI')
  await page.getByRole('button', { name: 'Add manual problem' }).click()
  await page.getByLabel('Manual plan entry').fill('Recheck clinic BP in 2 weeks')
  await page.getByRole('button', { name: 'Add manual plan item' }).click()
  await page.getByRole('button', { name: 'Save Changes' }).click()
  await page.getByRole('button', { name: /Sign as Dr\. E2E Care Team/i }).click()
  await page.locator('[data-status-tanda-tangan="signed"]').waitFor({ timeout: 15_000 })

  await page.getByRole('button', { name: 'Create Patient Education' }).click()
  await page.getByRole('alert').filter({ hasText: /AI patient education is unavailable while AI is off/i }).waitFor({ timeout: 10_000 })
  assert.equal(await page.getByText(/Demo Mode/i).count(), 0)

  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300)
  const overflow = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }))
  assert.ok(overflow.scrollWidth <= overflow.clientWidth + 2)

  // Blank patient manual SOAP creation with AI OFF
  const patient2Id = 'pt-e2e-manual-0'
  assert.equal((await call('POST', '/api/clinical/patient', doc.token, { patient: { id: patient2Id, name: 'Synthetic Blank Patient', sex: 'P', dob: '1988-02-14', mrn: 'SYN-E2E-002', heightCm: 160, weightKg: 58, allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#00BF63' } })).status, 200)
  const page2 = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page2)
  await page2.addInitScript(([s, t, pid]) => { localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t); localStorage.setItem('panaceamed.state.v3', JSON.stringify({ activePatientId: pid })) }, [sess, doc.token, patient2Id])
  await page2.goto(`${webBase}/#/emr`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page2.locator('[data-start-manual-soap]').click({ timeout: 20_000 })
  await page2.getByText('S · Subjective — History').waitFor({ timeout: 15_000 })
  assert.equal(await page2.getByText(/demo simulation|EDUCATIONAL SIMULATION/i).count(), 0)

  assert.deepEqual(pageErrors, []); assert.deepEqual(cloudAiRequests, [])
  console.log('FOLLOW_UP_EMR_BROWSER_E2E_PASS ' + JSON.stringify({ desktop: '1280x900', mobile: '390x844', mobileOverflowPx: overflow.scrollWidth - overflow.clientWidth, cloudAiRequests: 0, pageErrors: 0 }))
} finally {
  if (browser) await browser.close()
  serverProc.kill('SIGTERM'); viteProc.kill('SIGTERM'); rmSync(dataDir, { recursive: true, force: true })
}

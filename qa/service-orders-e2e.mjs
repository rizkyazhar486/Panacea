// Browser test of the medication order form against a real server (run by scripts/qa/lab-result-review-e2e-gate.mjs).
// Synthetic patients. The owner verifies the doctor through the server route; that is a fixture, not a credential check.
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const API = process.env.QA_API || 'http://127.0.0.1:18788'
const URL_ = process.env.QA_URL || 'http://localhost:5188/qa/service-orders.html'
const call = async (m, p, token, body) => { const r = await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) } }
const login = async (email, role) => (await call('POST', '/api/auth/dev-login', null, { email, role, name: email })).json
const EMAIL = 'dokter-order-qa@example.com'
const owner = await login('owner-qa@example.com', 'owner')
const pending = await login(EMAIL, 'dokter')
assert.equal((await call('POST', `/api/doctors/${pending.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
const doctor = await login(EMAIL, 'dokter')
for (const [id, allergies] of [['order-e2e-allergic', ['Amoxicillin']], ['order-e2e-unknown', []]]) {
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id, name: id, sex: 'P', dob: '1991-02-03', allergies } })).status, 200)
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([s, t]) => { localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t) }, [JSON.stringify({ loginAt: Date.now(), account: { email: EMAIL, name: 'Dokter QA', role: 'dokter', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), doctor.token])
  await page.goto(URL_, { timeout: 120000 })
  await page.getByRole('button', { name: 'Orders & SBAR Handover' }).click({ timeout: 60000 })
  const form = page.getByRole('region', { name: 'Interdepartmental Clinical Orders and SBAR' })
  const send = () => form.getByRole('button', { name: 'Authorize & Dispatch Order' }).click()
  const says = (text) => form.getByText(text).first().waitFor({ timeout: 20000 })
  const orders = async (id) => (await call('GET', `/api/orchestration/orders?patientUserId=${id}`, doctor.token)).json.orders

  await form.getByLabel('Authorized Patient ID').fill('order-e2e-allergic')
  await form.getByLabel('Order Category').selectOption('pharmacy')
  assert.equal(await form.getByLabel('Destination Department').inputValue(), 'pharmacy', 'a prescription goes to the pharmacy')
  await form.getByLabel('Clinical Order Description').fill('Synthetic prescription')
  await send(); await says('Enter the generic name of the medicine')

  // The recorded allergy itself stops the order. Only the doctor can go on, with a written reason.
  await form.getByLabel('Medicine (generic name)').fill('amoxicillin')
  await send(); await says('This medicine is on the patient’s allergy list')
  assert.equal(await form.getByLabel(/I checked these allergies/).count(), 0)
  const override = form.getByLabel(/I still want to give this medicine/)
  assert.equal(await override.isChecked(), false)
  await override.check(); await send(); await says('Write why this patient should still have it')
  assert.equal((await orders('order-e2e-allergic')).length, 0)
  await form.getByLabel('Why this patient should still have it').fill('Supervised desensitisation')
  if (process.env.QA_SHOT) await form.screenshot({ path: process.env.QA_SHOT })
  await send(); await says('Clinician-authorized care task created')
  await says('Doctor decided to give it: Supervised desensitisation')
  assert.deepEqual((await orders('order-e2e-allergic'))[0].allergyCheck, { known: ['Amoxicillin'], statement: 'doctor-override', note: 'Supervised desensitisation' })
  await form.getByLabel('Authorized Patient ID').fill('order-e2e-allergic')
  await form.getByLabel('Order Category').selectOption('pharmacy')
  await form.getByLabel('Clinical Order Description').fill('Synthetic prescription')

  // Another medicine: the doctor sees the list, nothing is ticked in advance.
  await form.getByLabel('Medicine (generic name)').fill('cefadroxil')
  await send(); await says('Known allergies: Amoxicillin')
  const reviewed = form.getByLabel(/I checked these allergies/)
  assert.equal(await reviewed.isChecked(), false)
  await send(); await says('This patient has allergies on record')
  assert.equal((await orders('order-e2e-allergic')).length, 1, 'nothing more is sent before the doctor confirms')
  await reviewed.check(); await send(); await says('Clinician-authorized care task created')
  await says('Allergies: Amoxicillin')

  // Another patient starts from nothing, and an empty record is a question, not an answer.
  await form.getByLabel('Authorized Patient ID').fill('order-e2e-unknown')
  assert.equal(await form.getByLabel('Medicine (generic name)').inputValue(), '')
  await form.getByLabel('Medicine (generic name)').fill('epinephrine')
  await send(); await says('No allergy information is on record')
  assert.equal(await form.getByRole('radio', { checked: true }).count(), 0, 'no answer is preselected')
  await form.getByLabel('Emergency, and the allergies could not be asked').check()
  await send(); await says('Write why the allergies could not be asked')
  await form.getByLabel('Why they could not be asked').fill('Unconscious, no family present')
  await send(); await says('Clinician-authorized care task created')

  const first = (await orders('order-e2e-allergic')).find((o) => o.medicationGeneric === 'cefadroxil'); const [second] = await orders('order-e2e-unknown')
  assert.deepEqual(first.allergyCheck, { known: ['Amoxicillin'], statement: 'reviewed' })
  assert.deepEqual(second.allergyCheck, { known: [], statement: 'emergency-not-assessed', note: 'Unconscious, no family present' })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, 'no sideways scrolling at 390 px')
  assert.deepEqual(errors, [])
  console.log('service-orders-e2e OK')
} finally { await browser.close() }

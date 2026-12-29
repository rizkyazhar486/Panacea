// E2E antrean tinjauan hasil lab oleh KLINISI TERVERIFIKASI terhadap server nyata + peramban (Alpha B7).
// Jalankan: backend (OWNER_EMAIL=owner-qa@example.com ALLOW_DEV_LOGIN=true CORS_ORIGINS=http://localhost:5188 PANACEA_DATA_FILE=<tmp> PORT=18788 npx tsx src/index.ts)
//   + VITE_API_URL=http://127.0.0.1:18788 npx vite --port 5188, lalu
//   PLAYWRIGHT_MODULE=<path> CHROME=<path chrome> node qa/lab-result-review-clinician-e2e.mjs
// Butuh server BARU (status verifikasi dokter tersimpan di server; jalan kedua pada server yang sama gagal pada asersi 'dokter belum terverifikasi').
// Pemilik memverifikasi STR dokter lewat rute server resmi (/api/doctors/:id/verify); ini fixture uji, bukan bukti kualifikasi nyata.
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const API = process.env.QA_API || 'http://127.0.0.1:18788'
const URL_ = process.env.QA_URL || 'http://localhost:5188/qa/lab-result-review.html'
const call = async (m, p, token, body) => { const r = await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) } }
const login = async (email, role) => (await call('POST', '/api/auth/dev-login', null, { email, role, name: email })).json
const owner = await login('owner-qa@example.com', 'owner')
const dokter = await login('dokter-qa@example.com', 'dokter')
assert.ok(owner?.token && dokter?.token, 'login dev gagal')
const seed = await call('POST', '/api/lab-results', owner.token, { patientId: 'p-e2e-1', item: { name: 'Hemoglobin', value: 13.2, unit: 'g/dL', referenceRange: '12-16', collectedAt: '2026-10-09' }, source: 'lab-intake' })
assert.equal(seed.status, 201); const id = seed.json.id
// Sebelum verifikasi STR: dokter diperlakukan sebagai pasien oleh server -> tidak boleh melihat/menandai hasil lab praktik
assert.equal((await call('POST', `/api/lab-results/${id}/advance`, dokter.token, { to: 'pending_review', expectedStatus: 'received' })).status >= 400, true, 'dokter belum terverifikasi tidak boleh memajukan hasil')
assert.equal((await call('POST', `/api/doctors/${dokter.user.id}/verify`, dokter.token, { status: 'verified' })).status, 403, 'dokter tidak boleh memverifikasi dirinya sendiri')
assert.equal((await call('POST', `/api/doctors/${dokter.user.id}/verify`, owner.token, { status: 'verified' })).status, 200, 'pemilik memverifikasi STR')
// Tim perawatan (#3323): dokter terverifikasi hanya melihat pasien yang ditugaskan; pemilik menugaskannya ke pasien praktik ini.
assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: dokter.user.id, patientId: 'p-e2e-1' })).status, 200, 'pemilik menugaskan dokter ke tim perawatan p-e2e-1')
// Hasil kritis pada pasien kedua: tidak bisa ditutup tanpa tindakan yang tercatat.
const seed2 = await call('POST', '/api/lab-results', owner.token, { patientId: 'p-e2e-2', item: { name: 'Potassium', value: 6.9, unit: 'mmol/L', collectedAt: '2026-10-09' }, source: 'lab-intake' })
assert.equal(seed2.status, 201)
assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: dokter.user.id, patientId: 'p-e2e-2' })).status, 200)
const dokter2 = await login('dokter-qa@example.com', 'dokter')  // sesi baru setelah verifikasi

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([s, t]) => { localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t) }, [JSON.stringify({ loginAt: Date.now(), account: { email: 'dokter-qa@example.com', name: 'Dokter QA', role: 'dokter', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), dokter2.token])
  await page.goto(URL_, { timeout: 120000 })
  const row = page.locator('li', { hasText: 'p-e2e-1' })
  await row.getByText('Hemoglobin').waitFor({ timeout: 60000 })
  const step = async (label, expectNext, baris = row) => {
    await baris.getByRole('button', { name: label }).click()
    await baris.getByText(expectNext, { exact: true }).waitFor({ timeout: 20000 })
  }
  await step('Mark awaiting review', 'Awaiting review')
  await row.getByRole('button', { name: 'Mark reviewed' }).waitFor({ timeout: 20000 })
  await step('Mark reviewed', 'Reviewed')
  // komunikasi wajib catatan: tombol nonaktif tanpa catatan
  const comm = row.getByRole('button', { name: 'Record communication' })
  await comm.waitFor({ timeout: 20000 })
  assert.equal(await comm.isDisabled(), true, 'komunikasi tanpa catatan harus dinonaktifkan')
  await row.getByLabel('What was communicated').fill('Patient informed by phone')
  assert.equal(await comm.isDisabled(), true, 'cara menghubungi pasien tidak boleh diandaikan')
  await row.getByLabel('How the patient was told').selectOption('phone')
  assert.equal(await comm.isDisabled(), false)
  const other = page.locator('li', { hasText: 'p-e2e-2' })
  assert.equal(await other.getByLabel('What was communicated').inputValue(), '', 'catatan pasien pertama tidak boleh muncul di baris pasien kedua')
  assert.equal(await other.getByRole('button', { name: 'Record communication' }).isDisabled(), true, 'baris pasien kedua belum punya catatan sendiri')
  await step('Record communication', 'Communicated')
  await step('Close result', 'Closed')
  const kritis = page.locator('li', { hasText: 'p-e2e-2' })
  await kritis.getByRole('button', { name: 'Flag as critical' }).click()
  await kritis.getByLabel('Why this result is critical').fill('Called by the laboratory')
  await kritis.getByRole('button', { name: 'Save critical flag' }).click()
  await kritis.getByText('No action is recorded yet').waitFor({ timeout: 20000 })
  // Tindakan dicatat saat dilakukan, sebelum hasil ditinjau; hasilnya tetap terbuka.
  const catat = kritis.getByRole('button', { name: 'Record action' })
  assert.equal(await catat.isDisabled(), true, 'tindakan kosong tidak boleh tersimpan')
  await kritis.getByLabel('What was done about this critical result').fill('Sent to the emergency department')
  await catat.click()
  await kritis.getByText('Sent to the emergency department').waitFor({ timeout: 20000 })
  const ditindak = (await call('GET', `/api/lab-results/${seed2.json.id}`, dokter2.token)).json
  assert.equal(ditindak.status, 'received', 'mencatat tindakan tidak memajukan status'); assert.equal(ditindak.criticalAction?.note, 'Sent to the emergency department')
  await step('Mark awaiting review', 'Awaiting review', kritis)
  await step('Mark reviewed', 'Reviewed', kritis)
  await kritis.getByLabel('How the patient was told').selectOption('phone')
  await kritis.getByLabel('What was communicated').fill('Asked to come back now')
  await step('Record communication', 'Communicated', kritis)
  await step('Close result', 'Closed', kritis)
  assert.deepEqual((await call('GET', `/api/lab-results/${seed2.json.id}`, dokter2.token)).json.criticalAction, ditindak.criticalAction, 'waktu tindakan tetap yang asli setelah hasil ditutup')
  // server adalah otoritas: status akhir dan jejak audit utuh
  const final = (await call('GET', `/api/lab-results/${id}`, dokter2.token)).json
  assert.equal(final.status, 'closed')
  assert.deepEqual(final.trail.map((a) => a.to), ['pending_review', 'reviewed', 'communicated', 'closed'], 'jejak audit lengkap dan berurutan')
  assert.ok(final.trail.every((a) => a.actorId && a.role === 'clinician' || a.to === 'pending_review'), 'setiap langkah punya pelaku')
  const muat = async (nama) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${nama}: tidak boleh bergeser ke samping pada 390 px`)
  await muat('meja lab')

  // Panel halaman Pasien pada peramban yang sama: rujukan mendesak, penolakan tanpa kapasitas, dan pengukuran yang memicu panggilan.
  await page.goto(`${URL_}?panels=p-e2e-1`, { timeout: 120000 })
  const rujuk = page.locator('[data-referrals]'), pantau = page.locator('[data-patient-monitoring]')
  await rujuk.getByRole('button', { name: 'New referral' }).click()
  const buat = rujuk.getByRole('button', { name: 'Create referral' })
  assert.equal(await buat.isDisabled(), true, 'rujukan kosong tidak boleh tersimpan')
  await rujuk.getByLabel('Refer to').selectOption('specialist')
  await rujuk.getByLabel('Hospital or clinic').fill('RS Contoh')
  await rujuk.getByLabel('Reason').fill('Fever after surgery')
  await rujuk.getByLabel('How urgent').selectOption('urgent')
  await rujuk.getByLabel('Is the patient moved there from here?').selectOption('yes')
  await rujuk.getByLabel('Patient’s consent').selectOption('pending')
  await rujuk.getByLabel('What was discussed, and with whom').fill('Discussed with the patient')
  await muat('formulir rujukan')
  await buat.click()
  await rujuk.getByText('Waiting for RS Contoh to accept').waitFor({ timeout: 20000 })
  await rujuk.getByRole('button', { name: 'Patient refuses' }).click()
  await rujuk.getByLabel('Can weigh the options').selectOption('no')
  await rujuk.getByText('This cannot be recorded as a refusal').waitFor({ timeout: 5000 })
  assert.equal(await rujuk.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true, 'penolakan tanpa kapasitas tidak boleh tersimpan')
  await muat('formulir penolakan')
  await rujuk.getByRole('button', { name: 'Cancel', exact: true }).click()
  await rujuk.getByRole('button', { name: 'Hospital accepted' }).click()
  const simpan = rujuk.getByRole('button', { name: 'Save', exact: true })
  assert.equal(await simpan.isDisabled(), true, 'rujukan mendesak menuntut nama penerima')
  await rujuk.getByLabel('Who accepted (name and role)').fill('dr. Contoh, emergency department')
  await rujuk.getByLabel('How they confirmed').fill('Phone')
  await simpan.click()
  await rujuk.getByText('RS Contoh accepted. Nothing is arranged yet').waitFor({ timeout: 20000 })
  const rujukan = (await call('GET', '/api/referrals?patientId=p-e2e-1', dokter2.token)).json.referrals
  assert.equal(rujukan.length, 1); assert.equal(rujukan[0].acceptance.acceptedBy, 'dr. Contoh, emergency department'); assert.equal(rujukan[0].transfer, true)

  await pantau.getByRole('button', { name: 'Start monitoring' }).click()
  const mulai = pantau.getByRole('button', { name: 'Start monitoring' })
  assert.equal(await mulai.isDisabled(), true, 'rencana kosong tidak boleh tersimpan')
  await pantau.getByLabel('Why this patient is monitored').fill('Day 2 after surgery')
  await pantau.getByLabel('SpO₂', { exact: true }).check()
  await pantau.getByLabel('How often').fill('4')
  await pantau.getByLabel('Unit').selectOption('hours')
  const lusa = new Date(Date.now() + 2 * 864e5)
  await pantau.getByLabel('Until').fill(new Date(lusa.getTime() - lusa.getTimezoneOffset() * 6e4).toISOString().slice(0, 16))
  await pantau.getByLabel('Who or what set this schedule').fill('Agreed at discharge')
  await muat('formulir pemantauan')
  await mulai.click()
  await pantau.getByText('Every 4 hours').waitFor({ timeout: 20000 })
  await pantau.getByLabel('Anything that worries you').fill('Looks grey')
  await pantau.getByRole('button', { name: 'Save reading' }).click()
  await pantau.getByText('needs an urgent review').waitFor({ timeout: 20000 })
  await muat('kartu pemantauan')

  // Meja perawat: laporan kekhawatiran tanpa rencana pemantauan, dan peringatan jujur bila tidak ada klinisi yang bisa dipanggil.
  const calon = await login('perawat-qa@example.com', 'pasien')
  assert.equal((await call('POST', '/api/owner/staff-role', owner.token, { userId: calon.user.id, role: 'perawat' })).status, 200)
  for (const patientId of ['p-e2e-1', 'p-e2e-3']) assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: calon.user.id, patientId })).status, 200)
  const perawat = await login('perawat-qa@example.com', 'perawat')
  const konteks = await browser.newContext({ viewport: { width: 390, height: 844 } }), meja = await konteks.newPage()
  meja.on('pageerror', (e) => errors.push(e.message))
  await meja.addInitScript(([s, t]) => { localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t) }, [JSON.stringify({ loginAt: Date.now(), account: { email: 'perawat-qa@example.com', name: 'Perawat QA', role: 'perawat', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), perawat.token])
  await meja.goto(URL_, { timeout: 120000 })
  const cemas = meja.locator('[data-staff-concerns]')
  const laporkan = async (pasien, temuan) => {
    await cemas.getByRole('button', { name: 'Report a concern' }).click()
    const kirim = cemas.getByRole('button', { name: 'Send to the care team' })
    assert.equal(await cemas.locator('select').first().inputValue(), '', 'pasien tidak boleh dipilihkan')
    await cemas.getByLabel('What you noticed').fill(temuan)
    await cemas.getByLabel('Why it worries you').fill('Not like this in the morning')
    await cemas.getByLabel('What you need from the clinician').fill('Please examine now')
    assert.equal(await kirim.isDisabled(), true, 'tanpa pasien tidak bisa dikirim')
    await cemas.locator('select').first().selectOption(pasien)
    assert.equal(await meja.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'laporan perawat: tidak boleh bergeser ke samping pada 390 px')
    await kirim.click()
  }
  await laporkan('p-e2e-1', 'Pale and confused')
  await cemas.getByText('An in-app alert went to 1 clinician.').waitFor({ timeout: 20000 })
  await cemas.getByText('Nobody has taken this on yet.').waitFor({ timeout: 20000 })
  await laporkan('p-e2e-3', 'Breathing fast')
  await cemas.getByText('nobody was called').waitFor({ timeout: 20000 })
  const kejadian = (await call('GET', '/api/safety-events?patientId=p-e2e-1&open=1', dokter2.token)).json.events.find((x) => x.source === 'nurse')
  assert.equal(kejadian.findings, 'Pale and confused'); assert.equal(kejadian.level, 2, 'jawaban yang tidak tahu bukan rutin')
  assert.deepEqual(errors, [])
  console.log('lab-result-review-clinician-e2e OK', JSON.stringify({ id, status: final.status, steps: final.trail.length }))
} finally { await browser.close() }

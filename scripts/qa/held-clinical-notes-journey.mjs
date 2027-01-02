// Dua dokter memakai peramban yang sama, terhadap aplikasi + server NYATA (identitas dan pasien sintetis, layar 390x844).
// Dokter A mencatat vital saat server tidak terjangkau, aplikasi dimuat ulang, lalu tersambung lagi. Catatan itu tidak boleh berangkat
// sendiri, tidak boleh terbaca atau terkirim oleh dokter B, dan harus bisa dikirim dokter A setelah ia membacanya lagi.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OWNER = process.env.OWNER_EMAIL || 'owner-f1@example.com'
const PASIEN = { id: 'p-tertahan-qa', name: 'Pasien Sintetis Tertahan', sex: 'F', dob: '1980-01-01', mrn: 'QA-TERTAHAN', heightCm: 160, weightKg: 60, allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#00BF63' }
const VITAL = ['133', '87', '71', '17', '36.9', '97'] // urut sesuai formulir: Systolic, Diastolic, Pulse, RR, Temp, SpO2
const hasil = []
const langkah = async (nama, fn) => { try { await fn(); hasil.push({ nama, ok: true }); console.log('ok  ', nama) } catch (e) { hasil.push({ nama, ok: false, sebab: String(e.message).split('\n')[0] }); console.log('GAGAL', nama, '-', e.message); throw e } }
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  const json = await r.json().catch(() => ({})); assert.ok(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(json)}`); return json
}
const dokter = async (nama) => {
  const d = await call('POST', '/api/auth/dev-login', null, { email: `${nama}@example.com`, role: 'dokter', name: nama })
  await call('POST', `/api/doctors/${d.user.id}/verify`, pemilik.token, { status: 'verified' }); return d
}
const pemilik = await call('POST', '/api/auth/dev-login', null, { email: OWNER, role: 'pasien', name: 'Pemilik QA' })
const A = await dokter('tertahan-a'), B = await dokter('tertahan-b')
await call('POST', '/api/clinical/patient', A.token, { patient: PASIEN })
const vitalServer = async () => (await call('GET', '/api/clinical', A.token)).vitals?.[PASIEN.id] ?? []

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] })
let gagal = null
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  const tulisanKlinis = []
  page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/clinical\/(patient|vital|supportive|record|education)$/.test(r.url())) tulisanKlinis.push({ token: r.headers().authorization, isi: r.postData() || '' }) })
  /** Ganti sesi di peramban yang sama lalu muat ulang, seperti dokter berikutnya membuka perangkat yang sama. */
  const pakai = async (d) => {
    await page.goto(APP + '#/', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.evaluate(([akun, token]) => {
      localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: { ...akun, isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }))
      localStorage.setItem('pmd-token', token); localStorage.removeItem('panacea.explicit_logout.v1')
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
    }, [d.user, d.token])
    await buka()
  }
  const buka = async () => {
    await page.goto(APP + '#/clinical/patients', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Record Vitals' }).or(page.getByText('New Patient').first()).first().waitFor({ timeout: 90000 })
    await page.waitForTimeout(4000) // sinkron latar sempat berjalan, supaya kiriman yang tidak semestinya terlihat
  }
  const antrean = () => page.evaluate(() => JSON.parse(localStorage.getItem('pmd_antrean_klinis_v1') || '[]'))
  const banner = page.locator('[data-clinical-sync]')

  await langkah('dokter A mencatat vital saat server tidak terjangkau; catatannya tersimpan di perangkat', async () => {
    await pakai(A)
    await page.route('**/api/clinical/vital', (r) => r.abort('internetdisconnected'))
    await page.getByRole('button', { name: 'Record Vitals' }).click()
    const formulir = page.locator('div.grid', { has: page.getByRole('button', { name: 'Save', exact: true }) }).last()
    for (const [i, v] of VITAL.entries()) await formulir.locator('input').nth(i).fill(v)
    await formulir.getByRole('button', { name: 'Save', exact: true }).click()
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('pmd_antrean_klinis_v1') || '[]').length === 1, null, { timeout: 30000 })
    assert.equal((await antrean())[0].akun, A.user.id); assert.equal((await vitalServer()).length, 0)
    await page.unroute('**/api/clinical/vital'); tulisanKlinis.length = 0
  })
  await langkah('dokter B di peramban yang sama tidak bisa membaca atau mengirimnya', async () => {
    await pakai(B)
    await banner.getByText('1 clinical change from another account').waitFor({ timeout: 30000 })
    assert.equal(await page.getByRole('button', { name: 'Read held notes' }).count(), 0)
    assert.doesNotMatch(await banner.innerText(), /Tertahan|133/)
    assert.deepEqual(tulisanKlinis, [], 'ada tulisan klinis berangkat dengan sesi dokter B'); assert.equal((await vitalServer()).length, 0)
  })
  await langkah('dokter A membuka aplikasi lagi: catatan tidak berangkat sebelum ia membacanya', async () => {
    await pakai(A)
    await banner.getByText('you wrote has not reached the server').waitFor({ timeout: 30000 })
    assert.deepEqual(tulisanKlinis, []); assert.equal((await vitalServer()).length, 0)
  })
  await langkah('dokter A membacanya lalu mengirimnya; server menerima satu kali', async () => {
    await banner.getByRole('button', { name: 'Read held notes' }).click()
    await banner.getByRole('button', { name: 'Read', exact: true }).click()
    await banner.getByText('133', { exact: true }).waitFor({ timeout: 30000 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'layar melebar ke samping di 390 px')
    await banner.getByRole('button', { name: 'I have read this, send it' }).click()
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('pmd_antrean_klinis_v1') || '[]').length === 0, null, { timeout: 30000 })
    const v = await vitalServer(); assert.equal(v.length, 1); assert.equal(v[0].systolic, 133)
    assert.deepEqual(tulisanKlinis.map((t) => t.token), [`Bearer ${A.token}`]); await banner.waitFor({ state: 'detached', timeout: 30000 })
  })
} catch (e) { gagal = e } finally { await browser.close() }
if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ hasil }, null, 1))
console.log(gagal ? 'held-clinical-notes-journey: GAGAL' : `held-clinical-notes-journey: ${hasil.length} langkah lulus`)
process.exit(gagal ? 1 : 0)

// Ganti akun di peramban yang sama, terhadap aplikasi + API nyata (identitas sintetis, server segar; lihat user-journey-e2e.mjs).
// Data pribadi akun A tidak boleh terbaca akun B, tidak boleh terkirim ke server sebagai milik B, dan harus kembali untuk A.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const A = 'ganti-a@example.com', B = 'ganti-b@example.com'
// Nilai khas supaya mudah dicari di tempat mana pun ia bocor.
const MILIK_A = {
  pmd_health_profile: { weightKg: 91.37, heightCm: 158, restingHr: 77, vo2max: 33 },
  pm_bodycomp_v1: { w: 91.37, h: 158, rhr: 77, vo2: 33 },
  pmd_gratitude_v1: [{ text: 'catatan-pribadi-akun-a' }],
}
const JEJAK_A = /91\.37|catatan-pribadi-akun-a/
const hasil = []
const langkah = async (nama, fn) => { try { await fn(); hasil.push({ nama, ok: true }); console.log('ok  ', nama) } catch (e) { hasil.push({ nama, ok: false, sebab: String(e.message).split('\n')[0] }); console.log('GAGAL', nama, '-', e.message); throw e } }

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] })
let gagal = null
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  let akunSekarang = ''
  const bocorKirim = []
  page.on('request', (r) => { if (akunSekarang === B && r.url().startsWith(API) && r.method() !== 'GET' && JEJAK_A.test(r.postData() || '')) bocorKirim.push(`${r.method()} ${new URL(r.url()).pathname}`) })
  const masuk = async (email) => {
    akunSekarang = email
    await page.goto(APP + '#/', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.getByRole('button', { name: /^Masuk( \/ Daftar Gratis)?$/ }).first().click({ timeout: 60000 })
    await page.getByPlaceholder('nama@email.com').fill(email)
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /Masuk|Lanjut/ }).last().click()
    await page.getByRole('button', { name: 'Notifications' }).waitFor({ timeout: 60000 })
    const panduan = page.getByRole('dialog', { name: 'New user guide' })
    if (await panduan.waitFor({ timeout: 5000 }).then(() => true, () => false)) await panduan.getByRole('button', { name: /Get Started/ }).click()
    // Pemulihan dan sinkron latar berjalan setelah layar siap; beri waktu supaya kebocoran sempat terjadi.
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(4000)
  }
  const keluar = async () => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    const langsung = page.getByRole('button', { name: 'Log out', exact: true }).first()
    if (!(await langsung.isVisible().catch(() => false))) await page.getByRole('button', { name: 'Menu akun dan keluar' }).click()
    await langsung.click()
    await page.waitForFunction(() => !localStorage.getItem('panaceamed.session.v1'), null, { timeout: 30000 })
  }
  /** Semua kunci yang dibaca halaman, tanpa simpanan terpisah dan basis data bersama. */
  const terbaca = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => !k.startsWith('panacea.vault.v1:') && k !== 'panaceamed.state.v3').map((k) => [k, localStorage.getItem(k)])))
  const kunciBocor = async () => Object.entries(await terbaca()).filter(([, v]) => JEJAK_A.test(v)).map(([k]) => k)
  const ada = (k) => page.evaluate((x) => localStorage.getItem(x), k)

  await langkah('akun A masuk dan menyimpan data pribadi; muat ulang tidak menghilangkannya', async () => {
    await masuk(A)
    await page.evaluate((d) => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, JSON.stringify(v)) }, MILIK_A)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Notifications' }).waitFor({ timeout: 60000 })
    await page.waitForTimeout(3000)
    assert.match(await ada('pmd_health_profile') || '', /91\.37/)
    assert.match(await ada('pmd_gratitude_v1') || '', /catatan-pribadi-akun-a/)
  })
  await langkah('setelah A keluar, tidak ada kunci tanpa pemilik yang memuat datanya', async () => {
    await keluar(); assert.deepEqual((await kunciBocor()).filter((k) => !k.includes('scope_v1:') && !k.startsWith('panacea.recovery_ledger')), [])
  })
  await langkah('akun B tidak membaca, menyalin, atau mengirim data A', async () => {
    await masuk(B)
    const idB = await page.evaluate(() => JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.id)
    const milikB = (await kunciBocor()).filter((k) => !k.includes('scope_v1:') || decodeURIComponent(k).includes(idB))
    assert.deepEqual(milikB.filter((k) => !k.startsWith('panacea.recovery_ledger')), [], 'data A ada di penyimpanan akun B')
    assert.deepEqual(bocorKirim, [], 'data A dikirim ke server dengan sesi B')
    assert.doesNotMatch(await page.locator('body').innerText(), JEJAK_A, 'data A tampil di layar B')
    const token = await ada('pmd-token')
    const r = await fetch(`${API}/api/health-profile`, { headers: { authorization: `Bearer ${token}` } })
    assert.equal(r.status, 200); assert.doesNotMatch(await r.text(), JEJAK_A, 'server menyimpan data A sebagai milik B')
  })
  await langkah('akun A masuk lagi: datanya kembali', async () => {
    await keluar(); await masuk(A)
    assert.match(await ada('pmd_health_profile') || '', /91\.37/); assert.match(await ada('pmd_gratitude_v1') || '', /catatan-pribadi-akun-a/)
  })
} catch (e) { gagal = e } finally { await browser.close() }
if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ hasil }, null, 1))
console.log(gagal ? 'account-switch-smoke: GAGAL' : `account-switch-smoke: ${hasil.length} langkah lulus`)
process.exit(gagal ? 1 : 0)

// Hak pemilik atas datanya, terhadap aplikasi + server NYATA (akun sintetis, layar 390x844): pasien membuka Pengaturan, mengunduh
// datanya, menarik lalu memberi lagi persetujuan data kesehatan, serta meminta lalu membatalkan hapus akun. Penghapusan otomatis mati.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const hasil = []
const langkah = async (nama, fn) => { try { await fn(); hasil.push({ nama, ok: true }); console.log('ok  ', nama) } catch (e) { hasil.push({ nama, ok: false, sebab: String(e.message).split('\n')[0] }); console.log('GAGAL', nama, '-', e.message); throw e } }
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return { status: r.status, json: await r.json().catch(() => ({})) }
}
const masuk = async (nama) => { const r = await call('POST', '/api/auth/dev-login', null, { email: `${nama}@example.com`, role: 'pasien', name: nama }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json }
const A = await masuk('data-akun-a'), B = await masuk('data-akun-b')
for (const d of [A, B]) assert.ok((await call('PUT', '/api/health-profile', d.token, { profile: { catatan: `sintetis-${d.user.name}` } })).status < 300)

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] })
let gagal = null
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true })).newPage()
  const kartu = page.getByTestId('account-data')
  const tombol = (nama) => kartu.getByRole('button', { name: nama })
  const buka = async () => {
    await page.goto(APP + '#/settings', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await tombol(/^(Unduh data saya|Download my data)$/).waitFor({ timeout: 90000 })
  }
  const status = async () => (await call('GET', '/api/account/data', A.token)).json

  await langkah('pasien membuka Pengaturan dan melihat kartu data akunnya', async () => {
    await page.goto(APP + '#/', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.evaluate(([akun, token]) => {
      localStorage.setItem('panaceamed.session.v1', JSON.stringify({ loginAt: Date.now(), account: { ...akun, isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }))
      localStorage.setItem('pmd-token', token); localStorage.removeItem('panacea.explicit_logout.v1')
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
    }, [A.user, A.token])
    await buka()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'layar melebar ke samping di 390 px')
  })
  await langkah('unduhan berisi data akun itu sendiri, tanpa data akun lain dan tanpa token', async () => {
    const [unduhan] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), tombol(/^(Unduh data saya|Download my data)$/).click()])
    assert.match(unduhan.suggestedFilename(), /^panaceamed-data-\d{4}-\d\d-\d\d\.json$/)
    const teks = readFileSync(await unduhan.path(), 'utf8'), isi = JSON.parse(teks)
    assert.equal(isi.format, 'panaceamed-account-export'); assert.equal(isi.akun.email, A.user.email)
    assert.match(teks, /sintetis-data-akun-a/); assert.doesNotMatch(teks, /data-akun-b/); assert.ok(!teks.includes(A.token), 'token sesi ikut terunduh')
  })
  await langkah('menarik persetujuan menghentikan data kesehatan baru; memberi lagi membukanya', async () => {
    await tombol(/^(Tarik persetujuan|Withdraw consent)$/).click()
    await tombol(/^(Beri persetujuan lagi|Give consent again)$/).waitFor({ timeout: 30000 })
    assert.equal((await call('PUT', '/api/health-profile', A.token, { profile: { catatan: 'tidak boleh masuk' } })).status, 403)
    await tombol(/^(Beri persetujuan lagi|Give consent again)$/).click()
    await tombol(/^(Tarik persetujuan|Withdraw consent)$/).waitFor({ timeout: 30000 })
    assert.ok((await call('PUT', '/api/health-profile', A.token, { profile: { catatan: 'sintetis-data-akun-a' } })).status < 300)
  })
  await langkah('permintaan hapus akun butuh ketikan HAPUS, tercatat, dan tidak menghapus apa pun', async () => {
    await tombol(/^(Hapus akun|Delete account)$/).click()
    const kirim = tombol(/^(Kirim permintaan|Send request)$/)
    assert.ok(await kirim.isDisabled()); await kartu.locator('input').fill('HAPUS'); await kirim.click()
    await tombol(/^(Batalkan penghapusan|Cancel deletion)$/).waitFor({ timeout: 30000 })
    await kartu.getByText(/Penghapusan otomatis belum berjalan|Automatic deletion is not running yet/).first().waitFor()
    const s = await status(); assert.ok(s.hapusAkun); assert.equal(s.penghapusanAktif, false)
  })
  await langkah('permintaan itu masih ada setelah aplikasi dimuat ulang dan dapat dibatalkan', async () => {
    await buka()
    await tombol(/^(Batalkan penghapusan|Cancel deletion)$/).click()
    await tombol(/^(Hapus akun|Delete account)$/).waitFor({ timeout: 30000 })
    assert.equal((await status()).hapusAkun, null)
  })
} catch (e) { gagal = e } finally { await browser.close() }
if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ hasil }, null, 1))
console.log(gagal ? 'account-data-journey: GAGAL' : `account-data-journey: ${hasil.length} langkah lulus`)
process.exit(gagal ? 1 : 0)

// Mode RS: rekam SOAP dan tanda vital TIDAK bertahan di peramban. Peramban + aplikasi + API NYATA, data sintetis.
//
// QA_PROFIL=hospital (build dan server RS):
//   1. dokter membuka rekam, mengubah keluhan utama, menyimpan; mencatat vital; keduanya sampai di server;
//   2. isi NYATA localStorage, sessionStorage, IndexedDB dan Cache Storage tidak memuat penanda klinis apa pun;
//   3. muat ulang: rekam kembali dari server, bukan dari peramban;
//   4. jaringan putus: tulisan tertahan di memori, layar menyebutnya, disk tetap bersih, lalu terkirim saat tersambung;
//   5. logout: dokter lain di tab yang sama tidak melihat pasien, SOAP atau vital sesi sebelumnya;
//   6. jawaban API memakai Cache-Control: no-store;
//   7. peramban tidak bisa mengirim data langsung ke host selain aplikasi dan API-nya (penerima sintetis di loopback).
// QA_PROFIL=public (kontrol kepekaan): langkah yang sama HARUS menemukan penanda di peramban. Bila tidak, alat ukur
//   ini buta dan hasil hijau mode RS tidak berarti.
//
// Isi disk dibaca dari halaman statis se-origin yang tidak memuat aplikasi, jadi penjaga penyimpanan tidak ikut campur.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OWNER = process.env.QA_OWNER || 'owner-rs@example.com'
const PROFIL = process.env.QA_PROFIL || 'hospital'
const OUT = process.env.QA_OUT || `./hospital-browser-storage-${PROFIL}.json`
const RS = PROFIL === 'hospital'
const acak = randomBytes(4).toString('hex')
const PID = 'p-rs-sintetis'
const NAMA = `Sintetis-Pasien-${acak}`
const SOAP = `Sintetis-Soap-${acak}`
const LURING = `Sintetis-Luring-${acak}`
const GLUKOSA = '431.777'
const PENANDA = [NAMA, SOAP, LURING, GLUKOSA]

const results = []
async function step(name, fn) {
  try { const detail = await fn(); results.push({ step: name, ok: true, ...(detail ? { detail } : {}) }) } catch (e) { results.push({ step: name, ok: false, detail: String(e.message).split('\n')[0] }); throw e }
}
const call = async (m, p, token, body) => {
  const r = await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => null), cache: r.headers.get('cache-control') ?? '' }
}
const login = async (email, role) => { const r = await call('POST', '/api/auth/dev-login', null, { email, role, name: email }); assert.equal(r.status, 200, `dev-login ${email}: ${r.status}`); return r.json }
const sampai = async (apa, cek, ms = 20000) => { const batas = Date.now() + ms; for (;;) { if (await cek()) return; if (Date.now() > batas) throw new Error(`tidak tercapai: ${apa}`); await new Promise((r) => setTimeout(r, 300)) } }

const owner = await login(OWNER, 'owner')
const dokter = async (email) => {
  const d = await login(email, 'dokter')
  assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200, 'verifikasi dokter sintetis')
  return d
}
const dokterA = await dokter('dokter-a-rs@example.com')
const dokterB = await dokter('dokter-b-rs@example.com')
assert.equal((await call('POST', '/api/owner/staff-assignments', owner.token, { userId: dokterA.user.id, patientId: PID })).status, 200, 'penugasan dokter A')
assert.equal((await call('POST', '/api/clinical/patient', dokterA.token, { patient: { id: PID, name: NAMA, sex: 'L', dob: '1980-01-01', mrn: 'RS-SINTETIS-1', heightCm: 170, weightKg: 70, allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#00BF63' } })).status, 200, 'pasien sintetis')
const rekamServer = async () => JSON.stringify((await call('GET', `/api/clinical/records/${PID}`, dokterA.token)).json)
const klinisServer = async () => JSON.stringify((await call('GET', '/api/clinical', dokterA.token)).json)

// Pihak ketiga tiruan: menerima dari asal mana pun, jadi yang menahan hanya kebijakan aplikasi.
const diterima = []
const pihakKetiga = createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c }); req.on('end', () => { if (req.method !== 'OPTIONS') diterima.push(b); res.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }).end('ok') }) })
await new Promise((ok) => pihakKetiga.listen(0, '127.0.0.1', ok))
const LUAR = `http://127.0.0.1:${pihakKetiga.address().port}/unggah`

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
let failed = null
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  // Permintaan yang gagal selagi jaringan sengaja diputus memang diharapkan; dicatat terpisah, bukan disembunyikan.
  const galatLuring = []
  let luring = false
  const putus = async (ya) => { if (ya) luring = true; await ctx.setOffline(ya); if (!ya) { await page.waitForTimeout(500); luring = false } }
  page.on('pageerror', (e) => { const m = String(e.message); (luring && /failed to fetch|networkerror|load failed|dynamically imported module/i.test(m) ? galatLuring : errors).push(m) })
  page.on('dialog', (d) => { void d.accept() })
  // Halaman statis se-origin: penyimpanan yang sama, tanpa kode aplikasi.
  const keStatis = () => page.goto(`${APP}logo-mark.png`)
  const bacaDisk = () => page.evaluate(async () => {
    const isi = (s) => Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i))]))
    const basis = (await indexedDB.databases()).map((d) => d.name)
    const cache = []
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) cache.push(r.url)
    return { local: isi(localStorage), session: isi(sessionStorage), basis, cache }
  })
  const temuan = (disk) => { const teks = JSON.stringify([disk.local, disk.session]); return PENANDA.filter((p) => teks.includes(p)) }
  const periksaDisk = async (saat) => {
    await keStatis()
    const disk = await bacaDisk()
    const bocor = temuan(disk)
    const detail = { saat, kunciLocal: Object.keys(disk.local).sort(), kunciSession: Object.keys(disk.session).sort(), indexedDB: disk.basis, cache: disk.cache.length, penandaDitemukan: bocor.length }
    if (RS) {
      assert.deepEqual(bocor, [], `${saat}: penanda klinis ada di peramban`)
      assert.deepEqual(disk.basis, [], `${saat}: basis IndexedDB dibuat`)
      assert.ok(!disk.cache.some((u) => u.includes('/api/')), `${saat}: jawaban API di Cache Storage`)
      assert.ok(!('panaceamed.state.v3' in disk.local) && !('pmd_antrean_klinis_v1' in disk.local), `${saat}: state klinis ditulis`)
    }
    return detail
  }
  const pasangSesi = async (d, name) => {
    await keStatis()
    await page.evaluate(([s, t]) => {
      localStorage.setItem('panacea.simpleStart.v1', '0')
      localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t)
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
    }, [JSON.stringify({ loginAt: Date.now(), account: { id: d.user.id, email: d.user.email, name, role: 'dokter', strStatus: 'verified', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } }), d.token])
  }
  const buka = async (rute) => { await page.goto(`${APP}#/`); await page.goto(`${APP}#${rute}`); }
  // Setelah tersimpan, server mencap asal isian dan label menjadi "Chief Complaint" + lencana, jadi label dicocokkan dari awalannya.
  const keluhan = () => page.locator('label', { hasText: /^\s*Chief Complaint/ }).locator('xpath=following-sibling::textarea')

  try {
  await pasangSesi(dokterA, 'Dokter A Sintetis')

  await step('dokter menulis SOAP lewat halaman rekam dan server menyimpannya', async () => {
    await buka('/emr')
    const mulai = page.getByRole('button', { name: /manual/i }).first()
    await mulai.click({ timeout: 60000 })
    await sampai('rekam kosong di server', async () => (await rekamServer()).includes('emr-'))
    await page.waitForTimeout(500) // balasan kanonik server masuk ke layar sebelum diketik
    await keluhan().fill(SOAP)
    await page.getByRole('button', { name: 'Save Changes' }).click()
    await sampai('SOAP di server', async () => (await rekamServer()).includes(SOAP))
  })

  await step('dokter mencatat tanda vital dan server menyimpannya', async () => {
    await page.goto(`${APP}#/clinical/patients`)
    await page.getByText(NAMA).first().waitFor({ timeout: 60000 })
    await page.getByRole('button', { name: 'Record Vitals' }).click()
    // Sejak #3539 formulir mulai kosong dan Save baru aktif setelah keenam nilai diisi.
    const simpan = page.getByRole('button', { name: 'Save', exact: true })
    const terukur = { Systolic: '117', Diastolic: '73', Pulse: '71', RR: '15', Temp: '36.9', 'SpO₂': '97' }
    for (const label of Object.keys(terukur)) assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), '', `${label} harus mulai kosong`)
    await page.getByLabel('Blood Glucose', { exact: true }).fill(GLUKOSA)
    assert.equal(await simpan.isDisabled(), true, 'Save harus mati selama tanda vital belum lengkap')
    for (const [label, nilai] of Object.entries(terukur)) await page.getByLabel(label, { exact: true }).fill(nilai)
    await simpan.click()
    await sampai('vital di server', async () => (await klinisServer()).includes(GLUKOSA))
  })

  await step(RS ? 'disk peramban bersih setelah SOAP dan vital disimpan' : 'kontrol: build publik MEMANG menyimpan penanda, jadi alat ukur peka', async () => {
    await page.waitForTimeout(1200) // lewati jeda tulis state (400 ms)
    const d = await periksaDisk('setelah simpan')
    if (!RS) assert.ok(d.penandaDitemukan >= 3, `alat ukur buta: hanya ${d.penandaDitemukan} penanda`)
    return d
  })

  await step(RS ? 'peramban tidak bisa mengirim data langsung ke pihak ketiga; API tetap terjangkau' : 'kontrol: build publik MEMANG bisa mengirim ke pihak ketiga, jadi alat ukur peka', async () => {
    await buka('/clinical/patients')
    await page.getByText(NAMA).first().waitFor({ timeout: 60000 })
    const hasil = await page.evaluate(async ([luar, api, isi]) => {
      const coba = async (f) => { try { return (await f()) ? 'terkirim' : 'ditolak' } catch { return 'ditolak' } }
      const xhr = () => new Promise((ok) => { const x = new XMLHttpRequest(); x.onload = () => ok(true); x.onerror = () => ok(false); x.open('POST', luar); x.send(`${isi}-xhr`) })
      return {
        fetch: await coba(async () => (await fetch(luar, { method: 'POST', body: `${isi}-fetch` })).ok),
        xhr: await coba(xhr),
        beacon: await coba(async () => navigator.sendBeacon(luar, `${isi}-beacon`)),
        api: await coba(async () => (await fetch(`${api}/api/health`)).ok),
      }
    }, [LUAR, API, SOAP])
    await page.waitForTimeout(1000)
    assert.equal(hasil.api, 'terkirim', 'API aplikasi harus tetap terjangkau')
    const sampaiLuar = diterima.filter((b) => b.includes(SOAP)).length
    if (RS) assert.equal(sampaiLuar, 0, `${sampaiLuar} kiriman sampai ke pihak ketiga`)
    else assert.equal(sampaiLuar, 3, `alat ukur buta: hanya ${sampaiLuar} kiriman sampai`)
    return { ...hasil, sampaiKePihakKetiga: sampaiLuar }
  })

  if (RS) {
    await step('jawaban API klinis memakai no-store', async () => {
      const r = await call('GET', '/api/clinical', dokterA.token)
      assert.ok(r.cache.includes('no-store'), r.cache || '(kosong)')
      return { cacheControl: r.cache }
    })

    await step('muat ulang: rekam kembali dari server', async () => {
      await buka('/emr')
      await sampai('SOAP tampil lagi', async () => (await keluhan().inputValue({ timeout: 60000 })) === SOAP, 60000)
    })

    await step('jaringan putus: tertahan di memori, disebut di layar, disk bersih, lalu terkirim', async () => {
      await putus(true)
      await keluhan().fill(LURING)
      await page.getByRole('button', { name: 'Save Changes' }).click()
      await page.getByText('only held in this tab').first().waitFor({ timeout: 20000 })
      await page.waitForTimeout(800)
      // Tab kedua se-origin membaca localStorage yang sama tanpa menutup tab yang menahan antrean.
      await putus(false)
      const lain = await ctx.newPage()
      await lain.goto(`${APP}logo-mark.png`)
      const teks = await lain.evaluate(() => JSON.stringify(Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]))))
      await lain.close()
      assert.deepEqual(PENANDA.filter((p) => teks.includes(p)), [], 'antrean luring tertulis ke disk')
      await sampai('SOAP luring di server', async () => (await rekamServer()).includes(LURING))
    })

    await step('menutup tab dengan tulisan belum terkirim memunculkan peringatan, dan berhenti setelah terkirim', async () => {
      const dicegah = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented })
      await putus(true)
      await keluhan().fill(`${LURING}-2`)
      await page.getByRole('button', { name: 'Save Changes' }).click()
      await page.getByText('only held in this tab').first().waitFor({ timeout: 20000 })
      assert.equal(await dicegah(), true, 'penutupan tab harus diperingatkan saat ada tulisan tertunda')
      await putus(false)
      await sampai('tulisan kedua di server', async () => (await rekamServer()).includes(`${LURING}-2`))
      await sampai('peringatan berhenti', async () => !(await dicegah()))
    })

    await step('logout lalu dokter lain di tab yang sama: tidak ada sisa pasien, SOAP atau vital', async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('panacea:logout')))
      await page.waitForTimeout(1500)
      const layar = await page.locator('body').innerText()
      assert.deepEqual(PENANDA.filter((p) => layar.includes(p)), [], 'layar setelah logout')
      const d = await periksaDisk('setelah logout')
      await pasangSesi(dokterB, 'Dokter B Sintetis')
      await buka('/clinical/patients')
      await page.waitForTimeout(4000)
      const layarB = await page.locator('body').innerText()
      assert.deepEqual(PENANDA.filter((p) => layarB.includes(p)), [], 'dokter B melihat sisa dokter A')
      return d
    })
    await step('disk peramban bersih di akhir', () => periksaDisk('akhir'))
  }
  await step('tanpa galat halaman tak tertangani', async () => { assert.deepEqual(errors, []); return { galatSaatLuring: galatLuring } })
  } catch (e) {
    // Data di sini seluruhnya sintetis, jadi layar boleh dicetak untuk menemukan sebabnya.
    console.error('LAYAR SAAT GAGAL', page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 2500))
    throw e
  }
} catch (e) { failed = e; console.error(e) } finally { await browser.close(); pihakKetiga.close(); pihakKetiga.closeAllConnections() }
writeFileSync(OUT, JSON.stringify({ profil: PROFIL, lulus: !failed, langkah: results }, null, 2))
for (const r of results) console.log(r.ok ? 'PASS' : 'FAIL', r.step, r.detail ? JSON.stringify(r.detail) : '')
process.exit(failed ? 1 : 0)

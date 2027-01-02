// E4 P0 (2027-01-02): inferensi klinis HANYA lokal, di profil mana pun. Server NYATA, data SINTETIS, kunci cloud terpasang.
// Kunci cloud yang ada, runtime 'external', model lokal yang mati, atau pengaturan yang salah TIDAK boleh membuka jalan keluar.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { startIsolatedServer } from './support/isolatedServer.ts'

const TANDA = `SINTETIS-${randomBytes(6).toString('hex')}`
const CLOUD = { ANTHROPIC_API_KEY: 'fixture-bukan-kunci', OPENROUTER_API_KEY: 'fixture-bukan-kunci' }
const pencatat = new URL('./support/catatFetchKeluar.mjs', import.meta.url).href
const AI = /anthropic|openrouter|openai|googleapis|perplexity|tavily/

type Orang = { token: string; user: { id: string } }
type Panggil = (m: string, p: string, t?: string, b?: unknown) => Promise<{ status: number; body: any }>

async function adegan(nama: string, env: Record<string, string>, uji: (c: { call: Panggil; dokter: Orang; pasien: Orang; pemilik: Orang; keluar: () => { host: string; body: string }[] }) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'keluar-'))
  const catatan = join(dir, 'fetch.ndjson')
  const emailPemilik = `lokal-${nama}-owner@localhost.test`
  const s = await startIsolatedServer(`lokal-${nama}`, emailPemilik, { captureLogs: true, env: { ...CLOUD, NODE_OPTIONS: `--import=${pencatat}`, CATATAN_FETCH: catatan, ...env } })
  const keluar = () => (existsSync(catatan) ? readFileSync(catatan, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { host: string; body: string }) : [])
  try {
    const masuk = async (email: string, role: string) => { const r = await s.call('POST', '/api/auth/dev-login', undefined, { email, role, name: 'Akun Sintetis' }); assert.equal(r.status, 200); return r.body as Orang }
    const pemilik = await masuk(emailPemilik, 'pasien')
    const calon = await masuk(`lokal-${nama}-dok@localhost.test`, 'dokter')
    assert.equal((await s.call('POST', `/api/doctors/${calon.user.id}/verify`, pemilik.token, { status: 'verified' })).status, 200)
    await uji({ call: s.call, dokter: calon, pasien: await masuk(`lokal-${nama}-pas@localhost.test`, 'pasien'), pemilik, keluar })
    const bocor = keluar().filter((k) => k.body.includes(TANDA))
    assert.deepEqual(bocor.map((k) => k.host), [], `${nama}: isi klinis sintetis keluar dari server`)
    assert.ok(!s.logs().includes(TANDA), `${nama}: isi klinis sintetis masuk ke log server`)
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }) }
}

const obrolan = { system: 'uji', messages: [{ role: 'user', content: `Nyeri perut tiga hari ${TANDA}` }], max_tokens: 300 }
const gambar = { image: 'data:image/png;base64,iVBORw0KGgo=', prompt: `Foto luka ${TANDA}` }
const terjemah = { text: `Pasien demam ${TANDA}`, from: 'id', to: 'en', register: 'klinis' }
const kasus = { currentDiagnosis: `Gastritis ${TANDA}`, symptoms: 'mual', currentTreatment: '', history: '' }
const kunjungan = { encounterId: 'enc-lokal-1', rawClinicalNote: `Demam tiga hari ${TANDA}`, useRemoteModel: true }

/** Semua pintu masuk yang bisa membawa data kesehatan; semuanya wajib gagal tertutup tanpa model lokal. */
async function semuaTertutup({ call, dokter, pasien }: { call: Panggil; dokter: Orang; pasien: Orang }) {
  for (const orang of [pasien, dokter]) {
    for (const [jalur, isi] of [['/api/ai/messages', obrolan], ['/api/ai/consult', { messages: obrolan.messages, idempotencyKey: `aic_${'0'.repeat(24)}` }], ['/api/ai/vision', gambar], ['/api/translate', terjemah]] as const) {
      const r = await call('POST', jalur, orang.token, isi)
      assert.ok(r.status >= 400, `${jalur} harus gagal tertutup, dapat ${r.status}`)
      assert.ok(!JSON.stringify(r.body).includes('BALASAN-TIRUAN-LUAR'), `${jalur} menjawab dari AI luar`)
    }
  }
  // Pekerjaan manual tetap jalan: kasus diterima untuk ditinjau dokter, dan kernel deterministik tetap menjawab.
  assert.equal((await call('POST', '/api/second-opinion', pasien.token, kasus)).status, 200)
  const r = await call('POST', '/api/ai/codemax/doctor-emr', dokter.token, kunjungan)
  assert.equal(r.status, 200); assert.equal(r.body.result.fallbackUsed, true)
}

await Promise.all([
  // 1) Profil publik dengan kunci cloud: keadaan produksi saat kebocoran ditemukan.
  adegan('publik', {}, async (c) => {
    await semuaTertutup(c)
    const h = (await c.call('GET', '/api/health')).body
    assert.equal(h.features.clinicalAi, false, 'peramban diberi tahu bahwa AI klinis tidak tersedia')
    // Pencarian rujukan dijawab layanan luar: istilah boleh, catatan atau transkrip yang ditempel tidak.
    const cari = (jalur: string, q: string) => c.call('GET', `${jalur}?q=${encodeURIComponent(q)}`, c.dokter.token)
    const sebelum = c.keluar().length
    for (const jalur of ['/api/evidence/pubmed', '/api/trials', '/api/icd/search', '/api/genes/info']) {
      for (const q of [`${'demam tiga hari, batuk, '.repeat(12)}${TANDA}`, `baris satu\n${TANDA}`, 'pasien no rm: AB12345678']) assert.equal((await cari(jalur, q)).status, 400, jalur)
    }
    assert.equal(c.keluar().length, sebelum, 'pencarian yang ditolak tidak menyentuh jaringan')
    await cari('/api/evidence/pubmed', 'gastritis')
    assert.ok(c.keluar().length > sebelum, 'istilah biasa tetap bisa dicari')
    // Yang boleh keluar hanya perintah tetap milik pemilik, tanpa teks dari pengguna.
    const b = await c.call('POST', '/api/ai/operator', c.pemilik.token, { mode: 'content' })
    assert.equal(b.status, 200)
    assert.deepEqual([...new Set(c.keluar().filter((k) => AI.test(k.host)).map((k) => k.host))], ['openrouter.ai'])
  }),
  // 2) Pengaturan 'external' eksplisit tidak menang atas kebijakan klinis.
  adegan('paksa-luar', { PANACEA_AI_RUNTIME: 'external' }, semuaTertutup),
  // 3) Model lokal salah nama, lalu model lokal mati: tetap tertutup, tidak beralih ke cloud.
  adegan('lokal-salah', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'nama tidak sah!' }, semuaTertutup),
  adegan('lokal-mati', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'model-sintetis', PANACEA_LOCAL_AI_PORT: '1' }, semuaTertutup),
  // 4) Model lokal hidup: dijawab lokal, tidak ada yang keluar, dan gambar tetap ditolak (jalur lokal hanya teks).
  (async () => {
    let panggilan = 0
    const model = createServer((req, res) => { req.resume(); req.on('end', () => { panggilan++; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: 'Draf lokal sintetis.' } }] })) }) })
    const port = await new Promise<number>((ok) => model.listen(0, '127.0.0.1', () => ok((model.address() as { port: number }).port)))
    try {
      await adegan('lokal-hidup', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'model-sintetis', PANACEA_LOCAL_AI_PORT: String(port) }, async ({ call, dokter }) => {
        const r = await call('POST', '/api/ai/messages', dokter.token, obrolan)
        assert.equal(r.status, 200); assert.equal(r.body.text, 'Draf lokal sintetis.'); assert.equal(panggilan, 1)
        assert.ok((await call('POST', '/api/ai/vision', dokter.token, gambar)).status >= 400); assert.equal(panggilan, 1)
        assert.equal((await call('GET', '/api/health')).body.features.clinicalAi, true)
      })
    } finally { model.close() }
  })(),
])
console.log('klinisHanyaLokalHttp: publik, dipaksa luar, lokal salah/mati/hidup; tidak ada isi klinis sintetis yang keluar atau masuk log; kerja manual tetap jalan')

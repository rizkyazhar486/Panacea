// P0 rumah sakit (2026-12-14): data pasien tidak keluar ke AI publik. Empat kondisi, server NYATA, data SINTETIS.
//  1) model lokal hidup        → draf dari loopback saja; tidak ada panggilan ke host luar.
//  2) model mati / salah atur  → AI gagal tertutup, SOAP manual tetap tersimpan, tidak beralih ke cloud.
//  3) akun di luar tim klinis  → ditolak; model lokal tidak dipanggil.
//  4) provider publik terisi keliru (kunci cloud + runtime 'external') → tetap tidak ada panggilan keluar.
// Ditambah: gerbang fetch menolak host luar SEBELUM koneksi; basis data di luar loopback ditolak saat boot.
// Yang diperiksa hanya jumlah panggilan dan host (dari /api/health), bukan isi; penanda sintetis tidak boleh ada di log.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { startIsolatedServer, serverRoot } from './support/isolatedServer.ts'
import { bungkusFetch, kebijakanEgressProfil, hostMongo, periksaPenyimpananKeluar, ringkasanEgressKeluar, aturUlangEgressKeluar } from '../src/domains/observability/egressKeluar.js'

const MARKER = `SYNTH-PHI-${randomBytes(6).toString('hex')}`
// Profil rumah sakit wajib punya kunci enkripsi berkas data (enkripsiDiam); kunci sintetis per jalan uji.
const DATA_KEY = randomBytes(32).toString('hex')
// URI basis data dirakit saat jalan (kredensial fixture), supaya teks sumber tidak menyerupai alamat email.
const CLOUD_DB = 'cluster0.example.mongodb.net'
const uriCloud = (cred: string) => `mongodb+srv://${cred}@${CLOUD_DB}/db`
const CLOUD = { ANTHROPIC_API_KEY: 'sk-ant-fixture-not-real', OPENROUTER_API_KEY: 'sk-or-fixture-not-real' }
const freePort = () => new Promise<number>((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => res(p)) }) })

// ── Unit: gerbang fetch dan basis data ─────────────────────────────────────────────────────────────
{
  assert.equal(kebijakanEgressProfil({}), null, 'public profile is unchanged')
  const izin = kebijakanEgressProfil({ PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_EGRESS_ALLOWLIST: 'satusehat.rs.internal, *.evil.test, bad host' })!
  for (const h of ['127.0.0.1:8000', 'localhost', '[::1]:9000', 'satusehat.rs.internal', 'SATUSEHAT.rs.internal:443']) assert.ok(izin(h), `allowed: ${h}`)
  for (const h of ['api.anthropic.com', 'openrouter.ai', 'api.openai.com', 'eutils.ncbi.nlm.nih.gov', 'x.evil.test', '(tak dikenal)', '127.0.0.1.attacker.test']) assert.ok(!izin(h), `denied: ${h}`)
  assert.ok(!kebijakanEgressProfil({ PANACEA_DEPLOYMENT_PROFILE: 'unknown-profile' })!('api.anthropic.com'), 'an unknown profile fails closed')
  aturUlangEgressKeluar()
  let jaringan = 0
  const f = bungkusFetch((async () => { jaringan++; return new Response('{}') }) as typeof fetch, izin)
  await assert.rejects(f('https://api.anthropic.com/v1/messages', { method: 'POST', body: MARKER }), /egress_blocked_by_deployment_profile/)
  assert.equal(jaringan, 0, 'a denied host never reaches the network layer')
  await f('http://127.0.0.1:1/x')
  assert.equal(jaringan, 1)
  const r = ringkasanEgressKeluar(10)
  assert.deepEqual(r.find((x) => x.host === 'api.anthropic.com'), { host: 'api.anthropic.com', panggilan: 0, bytesBadan: 0, badanTakDiketahui: 0, galat: 0, ditolak: 1 })
  assert.ok(!JSON.stringify(r).includes(MARKER), 'the egress record holds host and counts, never content')
  assert.deepEqual(hostMongo(`${uriCloud('u:p')}?x=1`), ['cluster0.example.mongodb.net'])
  assert.deepEqual(hostMongo('mongodb://a:27017,b:27017/db'), ['a:27017', 'b:27017'])
  const rs = { PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_EGRESS_ALLOWLIST: 'db.rs.internal:27017' }
  assert.throws(() => periksaPenyimpananKeluar(rs, uriCloud('u:p')), /egress_blocked_by_deployment_profile:storage/)
  assert.throws(() => periksaPenyimpananKeluar(rs, 'mongodb://db.rs.internal:27017,other.cloud.test:27017/db'), /storage/, 'every replica host must be allowed')
  assert.throws(() => periksaPenyimpananKeluar(rs, 'not-a-uri'), /storage/)
  periksaPenyimpananKeluar(rs, 'mongodb://db.rs.internal:27017/db')
  periksaPenyimpananKeluar(rs, 'mongodb://127.0.0.1:27017/db')
  periksaPenyimpananKeluar({}, uriCloud('u:p')) // profil publik tidak berubah
}

// ── Alihan: host yang diizinkan tidak boleh meneruskan data ke host yang tidak diizinkan ───────────
{
  const terima: { url: string; metode: string; badan: string; otorisasi: string }[] = []
  const catat = (nama: string, jawab: (req: IncomingMessage, res: ServerResponse) => void) => new Promise<{ port: number; tutup: () => void }>((ok) => {
    const s = createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c }); req.on('end', () => { terima.push({ url: `${nama}${req.url}`, metode: req.method!, badan: b, otorisasi: String(req.headers.authorization ?? '') }); jawab(req, res) }) })
    s.listen(0, '127.0.0.1', () => ok({ port: (s.address() as { port: number }).port, tutup: () => { s.close(); s.closeAllConnections() } }))
  })
  const luar = await catat('luar', (_q, res) => res.end('luar'))
  const tetangga = await catat('tetangga', (_q, res) => res.end('tetangga'))
  const dalam = await catat('dalam', (req, res) => {
    const [, status, ke] = req.url!.split('/')
    if (!status || status === 'akhir') return void res.end('akhir')
    const tujuan = ke === 'luar' ? `http://127.0.0.1:${luar.port}/` : ke === 'tetangga' ? `http://127.0.0.1:${tetangga.port}/` : ke === 'putar' ? req.url! : '/akhir'
    res.writeHead(Number(status), { location: tujuan }).end()
  })
  const diizinkan = new Set([`127.0.0.1:${dalam.port}`, `127.0.0.1:${tetangga.port}`])
  const f = bungkusFetch(fetch, (h) => diizinkan.has(h))
  const kirim = (jalur: string, init: RequestInit = {}) => { terima.length = 0; return f(`http://127.0.0.1:${dalam.port}${jalur}`, { method: 'POST', body: MARKER, headers: { authorization: 'Bearer sintetis' }, ...init }) }

  // Kontrol kepekaan: tanpa kebijakan, alihan 307 MEMANG mengirim ulang badannya ke host luar.
  terima.length = 0
  await (await bungkusFetch(fetch)(`http://127.0.0.1:${dalam.port}/307/luar`, { method: 'POST', body: MARKER })).text()
  assert.ok(terima.some((t) => t.url.startsWith('luar') && t.badan === MARKER), 'control: the runtime replays the body to the redirect target')

  for (const status of [301, 302, 303, 307, 308]) {
    await assert.rejects(kirim(`/${status}/luar`), /egress_blocked_by_deployment_profile/, `redirect ${status} to a host outside the allowlist`)
    assert.ok(!terima.some((t) => t.url.startsWith('luar')), `redirect ${status}: the outside host is never contacted`)
  }
  assert.equal(await (await kirim('/307/akhir')).text(), 'akhir')
  assert.deepEqual(terima.at(-1), { url: 'dalam/akhir', metode: 'POST', badan: MARKER, otorisasi: 'Bearer sintetis' }, '307 on the same allowed host keeps method and body')
  await kirim('/302/akhir')
  assert.deepEqual(terima.at(-1), { url: 'dalam/akhir', metode: 'GET', badan: '', otorisasi: 'Bearer sintetis' }, '302 after POST becomes GET without a body')
  await kirim('/307/tetangga')
  assert.deepEqual(terima.at(-1), { url: 'tetangga/', metode: 'POST', badan: MARKER, otorisasi: '' }, 'credentials are not forwarded to another allowed origin')
  await assert.rejects(kirim('/307/putar'), /egress_too_many_redirects/)
  assert.equal((await kirim('/307/luar', { redirect: 'manual' })).status, 307, 'an explicit manual redirect is returned, not followed')
  await assert.rejects(kirim('/307/akhir', { body: new Blob([MARKER]).stream(), duplex: 'half' } as RequestInit), /egress_redirect_body_not_replayable/)
  await assert.rejects(f(new Request(`http://127.0.0.1:${dalam.port}/307/luar`, { method: 'POST', body: MARKER })), /egress_/, 'a Request object cannot escape either')
  assert.ok(!terima.some((t) => t.url.startsWith('luar')))
  dalam.tutup(); luar.tutup(); tetangga.tutup()
}

// ── Model lokal sintetis (meniru vLLM, loopback) ───────────────────────────────────────────────────
let panggilanModel = 0
const model = createServer((req: IncomingMessage, res: ServerResponse) => {
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    panggilanModel++
    assert.equal(req.url, '/v1/chat/completions')
    assert.ok(!/authorization|x-api-key/i.test(Object.keys(req.headers).join(',')), 'no provider credential is sent to the local model')
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: 'Synthetic local draft for clinician review.' } }] }))
  })
})
const modelPort = await new Promise<number>((r) => model.listen(0, '127.0.0.1', () => r((model.address() as { port: number }).port)))

type Who = { token: string; user: { id: string } }
async function scenario(label: string, env: Record<string, string>, run: (ctx: { call: (m: string, p: string, t?: string, b?: unknown) => Promise<{ status: number; body: any }>, owner: Who, doctor: Who, patient: Who, unverified: Who }) => Promise<void>) {
  const ownerEmail = `hosp-${label}-owner@localhost.test`
  const s = await startIsolatedServer(`hosp-${label}`, ownerEmail, { captureLogs: true, env: { PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: DATA_KEY, ...env } })
  try {
    const login = async (email: string, role: string) => { const r = await s.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email }); assert.equal(r.status, 200); return r.body as Who }
    const owner = await login(ownerEmail, 'pasien')
    const raw = await login(`hosp-${label}-doc@localhost.test`, 'dokter')
    assert.equal((await s.call('POST', `/api/doctors/${raw.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
    const doctor = await login(`hosp-${label}-doc@localhost.test`, 'dokter')
    const patient = await login(`hosp-${label}-pt@localhost.test`, 'pasien')
    const unverified = await login(`hosp-${label}-unv@localhost.test`, 'dokter')
    await run({ call: s.call, owner, doctor, patient, unverified })
    // Bukti jaringan dari sisi server: tidak ada satu pun panggilan fetch yang benar-benar keluar.
    const health = (await s.call('GET', '/api/health')).body
    assert.equal(health.deploymentProfile, 'hospital', `${label}: /api/health tells the browser it is a hospital deployment`)
    const vendor = (health.egress?.vendor ?? []) as Array<{ host: string; panggilan: number; ditolak?: number }>
    assert.deepEqual(vendor.filter((v) => v.panggilan > 0), [], `${label}: no outbound fetch left the server`)
    assert.ok(!vendor.some((v) => /anthropic|openrouter|openai/.test(v.host)), `${label}: public AI was never even attempted`)
    assert.ok(!s.logs().includes(MARKER), `${label}: synthetic clinical content is absent from server logs`)
    console.log(`hospitalAiEgressHttp ${label}: outbound fetch 0, blocked ${JSON.stringify(vendor.map((v) => [v.host, v.ditolak ?? 0]))}, local model calls ${panggilanModel}`)
  } finally { await s.stop() }
}
const encounter = (id: string) => ({ encounterId: id, rawClinicalNote: `Synthetic encounter ${MARKER}: fever 3 days, no red flags.`, useRemoteModel: true })
const chat = { messages: [{ role: 'user', content: `Summarize synthetic note ${MARKER}` }], max_tokens: 200 }

// 1) Model lokal hidup (+ kunci cloud ikut terisi keliru: tetap lokal).
await scenario('local-up', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'synthetic-model', PANACEA_LOCAL_AI_PORT: String(modelPort), ...CLOUD }, async ({ call, doctor, patient, unverified }) => {
  const before = panggilanModel
  const r = await call('POST', '/api/ai/codemax/doctor-emr', doctor.token, encounter('enc-up-1'))
  assert.equal(r.status, 200)
  assert.equal(r.body.result.modelRouteUsed, 'local/synthetic-model', 'the draft came from the local model')
  assert.equal(r.body.result.fallbackUsed, false)
  assert.equal(r.body.result.strSignOffRequired, true, 'an AI draft still needs the doctor sign-off')
  assert.equal(r.body.result.autoPrescriptionBlocked, true)
  const m = await call('POST', '/api/ai/messages', doctor.token, chat)
  assert.equal(m.status, 200, 'chat drafts work through the local model')
  assert.ok(JSON.stringify(m.body).includes('Synthetic local draft'))
  assert.equal(panggilanModel - before, 2, 'exactly two local model calls')
  // 3) Akun di luar tim klinis: pasien dan dokter tanpa STR ditolak, model tidak dipanggil.
  assert.equal((await call('POST', '/api/ai/codemax/doctor-emr', patient.token, encounter('enc-up-2'))).status, 403)
  assert.equal((await call('POST', '/api/ai/codemax/doctor-emr', unverified.token, encounter('enc-up-3'))).status, 403)
  assert.equal(panggilanModel - before, 2, 'refused accounts cause no model call')
  // Gerbang fetch: rujukan PubMed (host luar) ditolak sebelum koneksi, isi kueri tidak ke log.
  const pub = await call('GET', `/api/evidence/pubmed?q=${encodeURIComponent(MARKER)}`, doctor.token)
  assert.equal(pub.status, 200); assert.deepEqual(pub.body.articles, [])
})

// 2a) Model mati (port tertutup): AI gagal tertutup; SOAP manual tetap jalan.
const closedPort = await freePort()
await scenario('model-down', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'synthetic-model', PANACEA_LOCAL_AI_PORT: String(closedPort), ...CLOUD }, async ({ call, owner, doctor }) => {
  const r = await call('POST', '/api/ai/codemax/doctor-emr', doctor.token, encounter('enc-down-1'))
  assert.equal(r.status, 200)
  assert.equal(r.body.result.fallbackUsed, true, 'deterministic kernel only, no remote synthesis')
  assert.equal(r.body.result.modelRouteUsed, 'deterministic/codemax-clinical-kernel-v1')
  const m = await call('POST', '/api/ai/messages', doctor.token, chat)
  assert.ok(m.status >= 500, `chat fails closed while the model is down (got ${m.status})`)
  assert.ok(!JSON.stringify(m.body).includes('Synthetic local draft'))
  // SOAP manual oleh dokter tanpa AI.
  const pid = 'hosp-manual-01'
  await call('POST', '/api/owner/staff-assignments', owner.token, { userId: doctor.user.id, patientId: pid }) // tersedia bila tim perawatan (#3323) sudah ada
  assert.equal((await call('POST', '/api/clinical/patient', doctor.token, { patient: { id: pid, name: 'Synthetic subject' } })).status, 200)
  const rec = { id: 'soap-1', patientId: pid, anamnesis: { keluhanUtama: `Manual SOAP ${MARKER}` }, assessment: 'Synthetic assessment', plan: 'Synthetic plan' }
  assert.equal((await call('POST', '/api/clinical/record', doctor.token, { patientId: pid, record: rec })).status, 200, 'manual SOAP saves with AI down')
  const back = await call('GET', `/api/clinical/records/${pid}`, doctor.token)
  assert.equal(back.status, 200); assert.ok(JSON.stringify(back.body).includes('soap-1'), 'manual SOAP is readable')
})

// 2b) Salah konfigurasi (nama model tidak sah) → AI mati, bukan cloud.
await scenario('misconfigured', { PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'bad model name!', PANACEA_LOCAL_AI_PORT: String(modelPort), ...CLOUD }, async ({ call, doctor }) => {
  const before = panggilanModel
  assert.equal((await call('POST', '/api/ai/messages', doctor.token, chat)).status, 503)
  const r = await call('POST', '/api/ai/codemax/doctor-emr', doctor.token, encounter('enc-mis-1'))
  assert.equal(r.status, 200); assert.equal(r.body.result.fallbackUsed, true)
  assert.equal(r.body.result.modelRouteUsed, 'deterministic/codemax-clinical-kernel-v1')
  assert.equal(panggilanModel, before)
})

// 4) Provider publik terkonfigurasi keliru: runtime 'external' + kunci cloud di profil rumah sakit.
await scenario('public-misconfigured', { PANACEA_AI_RUNTIME: 'external', ...CLOUD }, async ({ call, doctor }) => {
  assert.equal((await call('POST', '/api/ai/messages', doctor.token, chat)).status, 503, 'hospital never selects external AI')
  assert.equal((await call('POST', '/api/ai/vision', doctor.token, { image: 'data:image/png;base64,iVBORw0KGgo=', prompt: MARKER })).status, 503)
  const r = await call('POST', '/api/ai/codemax/doctor-emr', doctor.token, encounter('enc-pub-1'))
  assert.equal(r.status, 200); assert.equal(r.body.result.fallbackUsed, true)
  assert.notEqual(r.body.result.modelRouteUsed, process.env.AI_EMR_MODEL ?? 'z-ai/glm-5.2')
  const env = await call('GET', '/api/ai/codemax/environment', doctor.token)
  assert.equal(env.body.environment.aiProviderConfigured, false, 'cloud keys alone do not make AI available')
})

// Basis data cloud di profil rumah sakit: server menolak naik, tanpa membocorkan URI.
{
  const dir = mkdtempSync(join(tmpdir(), 'hosp-db-'))
  const port = await freePort()
  let log = ''
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], { cwd: serverRoot, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), NODE_ENV: 'development', PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: DATA_KEY, MONGODB_URI: uriCloud('fixtureuser:fixturepw'), PANACEA_DATA_FILE: join(dir, 'd.json'), JWT_SECRET: randomBytes(32).toString('hex'), OWNER_EMAIL: 'o@localhost.test' } })
  for (const st of [child.stdout, child.stderr]) st?.on('data', (c: Buffer) => { log += c.toString() })
  const code = await new Promise<number | null>((r) => { const t = setTimeout(() => { child.kill('SIGKILL'); r(-1) }, 60_000); child.once('exit', (c) => { clearTimeout(t); r(c) }) })
  assert.notEqual(code, 0, 'the server must not run against a cloud database in hospital mode')
  assert.notEqual(code, -1, 'the server must stop, not hang')
  assert.ok(log.includes('egress_blocked_by_deployment_profile:storage'), 'the refusal is named')
  assert.ok(!log.includes('fixturepw') && !log.includes(CLOUD_DB), 'the database URI is not logged')
}

model.close()
console.log('hospitalAiEgressHttp: local up, model down, misconfigured, out-of-team accounts and public-provider misconfiguration send nothing outside the server; manual SOAP works with AI down; cloud database refused at boot; passed')

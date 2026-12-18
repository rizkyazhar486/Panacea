// Enkripsi saat disimpan (OMEGA XVIII): berkas data dan arsip terenkripsi AES-256-GCM bila PANACEA_DATA_KEY dipasang.
// Unit + server NYATA (mode berkas terisolasi, identitas SINTETIS). Penanda sintetis tidak boleh terbaca di disk.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { startIsolatedServer, serverRoot } from './support/isolatedServer.ts'
import { bukaTeks, kunciDataDiam, periksaKunciProfil, segelTeks, PENANDA_ENKRIPSI, GALAT_KUNCI_SALAH, GALAT_KUNCI_TIDAK_ADA, GALAT_KUNCI_WAJIB } from '../src/domains/security/enkripsiDiam.js'

const KUNCI = randomBytes(32).toString('hex')
const KUNCI_LAIN = randomBytes(32).toString('hex')
const MARKER = `SYNTH-PHI-${randomBytes(6).toString('hex')}`

// ── Unit ───────────────────────────────────────────────────────────────────────────────────────────
{
  assert.equal(kunciDataDiam({}), null, 'no key, no encryption')
  assert.throws(() => kunciDataDiam({ PANACEA_DATA_KEY: 'too-short' }), /key_invalid/, 'a malformed key is an error, never silent plaintext')
  const k = kunciDataDiam({ PANACEA_DATA_KEY: KUNCI })!
  const k2 = kunciDataDiam({ PANACEA_DATA_KEY: KUNCI_LAIN })!
  const teks = JSON.stringify({ users: [{ name: MARKER }] })
  const s1 = segelTeks(teks, k, 'data'); const s2 = segelTeks(teks, k, 'data')
  assert.notEqual(s1, s2, 'fresh IV per write')
  assert.ok(!s1.includes(MARKER) && s1.includes(PENANDA_ENKRIPSI))
  assert.deepEqual(bukaTeks(s1, k, 'data'), { teks, terenkripsi: true })
  assert.deepEqual(bukaTeks(teks, k, 'data'), { teks, terenkripsi: false }, 'legacy plaintext still loads')
  assert.throws(() => bukaTeks(s1, null, 'data'), new RegExp(GALAT_KUNCI_TIDAK_ADA))
  assert.throws(() => bukaTeks(s1, k2, 'data'), new RegExp(GALAT_KUNCI_SALAH))
  assert.throws(() => bukaTeks(s1, k, 'arsip'), new RegExp(GALAT_KUNCI_SALAH), 'data ciphertext cannot pass as archive')
  const ubah = JSON.parse(s1); ubah.ct = Buffer.from(Buffer.from(ubah.ct, 'base64').map((b, i) => i === 0 ? b ^ 1 : b)).toString('base64')
  assert.throws(() => bukaTeks(JSON.stringify(ubah), k, 'data'), new RegExp(GALAT_KUNCI_SALAH), 'tampering is detected')
  periksaKunciProfil({})
  assert.throws(() => periksaKunciProfil({ PANACEA_DEPLOYMENT_PROFILE: 'hospital' }), new RegExp(GALAT_KUNCI_WAJIB))
  periksaKunciProfil({ PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: KUNCI })
}

// Server mentah untuk kasus yang harus gagal hidup atau memakai berkas yang sudah ada.
const freePort = () => new Promise<number>((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => res(p)) }) })
async function jalankan(dir: string, env: Record<string, string>): Promise<{ hidup: boolean; kode: number | null; base: string; henti: () => Promise<void> }> {
  const port = await freePort()
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: serverRoot, stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'development', PORT: String(port), JWT_SECRET: randomBytes(32).toString('hex'), ALLOW_DEV_LOGIN: 'true', COOKIE_SECURE: 'false',
      PANACEA_DATA_FILE: join(dir, 'data.json'), PANACEA_ARCHIVE_DIR: join(dir, 'archive'), MONGODB_URI: '', ANTHROPIC_API_KEY: '', OPENROUTER_API_KEY: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', ...env },
  })
  const keluar = new Promise<number | null>((r) => child.once('exit', (c) => r(c)))
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) return { hidup: false, kode: child.exitCode, base, henti: async () => {} }
    try { if ((await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) return { hidup: true, kode: null, base, henti: async () => { child.kill('SIGTERM'); await keluar } } } catch { /* belum siap */ }
    await new Promise((r) => setTimeout(r, 250))
  }
  const kode = await Promise.race([keluar, new Promise<null>((r) => setTimeout(() => r(null), 3000))])
  if (kode === null) child.kill('SIGKILL')
  return { hidup: false, kode, base, henti: async () => {} }
}
const devLogin = async (base: string, email: string) => {
  const r = await fetch(base + '/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, role: 'pasien', name: `${MARKER} ${email}` }) })
  assert.equal(r.status, 200); return (await r.json()) as { token: string; user: { id: string } }
}

// ── HTTP: data di disk terenkripsi, bertahan restart ───────────────────────────────────────────────
const ownerEmail = 'enc-owner@localhost.test'
const running = await startIsolatedServer('enc-at-rest', ownerEmail, { env: { PANACEA_DATA_KEY: KUNCI } })
const tmp = mkdtempSync(join(tmpdir(), 'panacea-enc-neg-'))
try {
  const a = await devLogin(running.origin, 'enc-pt@localhost.test')
  const mentah = readFileSync(running.dataFile, 'utf8')
  assert.ok(mentah.startsWith(`{"enc":"${PENANDA_ENKRIPSI}"`), 'the data file on disk is an encrypted envelope')
  for (const s of [MARKER, 'enc-pt@localhost.test', ownerEmail]) assert.ok(!mentah.includes(s), 'no synthetic identity readable on disk')
  assert.equal(statSync(running.dataFile).mode & 0o777, 0o600, 'encrypted data file is owner-only')
  await running.restart()
  const b = await devLogin(running.origin, 'enc-pt@localhost.test')
  assert.equal(b.user.id, a.user.id, 'data survives a restart with the same key')

  const salinan = join(tmp, 'salinan'); spawnSync('mkdir', ['-p', salinan])
  copyFileSync(running.dataFile, join(salinan, 'data.json'))
  const sebelum = readFileSync(join(salinan, 'data.json'))
  // Kunci salah / tanpa kunci: proses berhenti, berkas tidak dipindah dan tidak ditimpa.
  for (const env of [{ PANACEA_DATA_KEY: KUNCI_LAIN }, { PANACEA_DATA_KEY: '' }]) {
    const r = await jalankan(salinan, env)
    assert.equal(r.hidup, false, 'server refuses to start without the right key'); assert.notEqual(r.kode, 0)
    assert.ok(readFileSync(join(salinan, 'data.json')).equals(sebelum), 'the encrypted file is left untouched')
  }
  // Profil rumah sakit tanpa kunci: menolak hidup.
  const rs = join(tmp, 'rs'); spawnSync('mkdir', ['-p', rs])
  const h = await jalankan(rs, { PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: '' })
  assert.equal(h.hidup, false, 'hospital profile without a data key refuses to start')

  // Migrasi: berkas polos lama + kunci → terbaca, tulisan berikutnya terenkripsi, akun lama tetap ada.
  const lama = join(tmp, 'lama'); spawnSync('mkdir', ['-p', lama])
  writeFileSync(join(lama, 'data.json'), bukaTeks(sebelum.toString('utf8'), kunciDataDiam({ PANACEA_DATA_KEY: KUNCI }), 'data').teks)
  const m = await jalankan(lama, { PANACEA_DATA_KEY: KUNCI })
  assert.ok(m.hidup)
  try {
    const c = await devLogin(m.base, 'enc-pt@localhost.test')
    assert.equal(c.user.id, a.user.id, 'legacy plaintext data is kept')
    await devLogin(m.base, 'enc-new@localhost.test') // a new account forces a save
    assert.ok(readFileSync(join(lama, 'data.json'), 'utf8').startsWith(`{"enc":"${PENANDA_ENKRIPSI}"`), 'the next save encrypts it')
  } finally { await m.henti() }

  // Backup CLI membaca berkas terenkripsi dan memulihkan tetap terenkripsi.
  const BK = randomBytes(32).toString('hex')
  const cli = (args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'src/domains/security/backupRestoreCli.ts', ...args], { cwd: serverRoot, encoding: 'utf8', env: { ...process.env, PANACEA_DATA_KEY: KUNCI, PANACEA_BACKUP_KEY: BK } })
  const bk = cli(['backup', '--source', join(salinan, 'data.json'), '--out', join(tmp, 'b.json')])
  assert.equal(bk.status, 0, bk.stderr)
  const rt = cli(['restore', '--backup', join(tmp, 'b.json'), '--target', join(tmp, 'pulih.json')])
  assert.equal(rt.status, 0, rt.stderr)
  const pulih = readFileSync(join(tmp, 'pulih.json'), 'utf8')
  assert.ok(pulih.startsWith(`{"enc":"${PENANDA_ENKRIPSI}"`) && !pulih.includes(MARKER), 'restored file is encrypted at rest too')
  const kk = kunciDataDiam({ PANACEA_DATA_KEY: KUNCI })
  assert.equal(bukaTeks(pulih, kk, 'data').teks, bukaTeks(sebelum.toString('utf8'), kk, 'data').teks, 'restore returns the same data')
}
finally {
  await running.stop()
  rmSync(tmp, { recursive: true, force: true })
}
console.log('enkripsiDiamHttp: data file encrypted with AES-256-GCM at rest (archive lines use the same codec); no synthetic identity on disk; survives restart; wrong or missing key refuses to start without touching the file; hospital profile requires a key; legacy plaintext migrates on next save; backup and restore keep it encrypted; passed')

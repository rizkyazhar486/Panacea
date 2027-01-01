// Gladi langkah docs/security/HOSPITAL_STAGING_VERIFICATION.md terhadap server NYATA profil RS, data sintetis.
//
// INI BUKAN VERIFIKASI STAGING RS. Mesin ini bukan host RS: log firewall RS, penyimpan rahasia RS, model lokal RS dan
// perangkat bersama sungguhan tidak ada di sini. Hasilnya menyebut langkah mana yang jalan dan apa yang tetap terbuka.
//
//   server/node_modules/.bin/tsx scripts/qa/hospital-staging-rehearsal.ts
// Dijalankan CI di dalam `unshare -n` (hanya loopback), jadi kunjungan lengkap terbukti tidak butuh jaringan luar.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { startIsolatedServer, assignCareTeam, serverRoot } from '../../server/uji/support/isolatedServer.ts'

type Hasil = { langkah: string; hasil: 'lulus' | 'gagal'; bukti?: unknown; belumTerbukti?: string }
const hasil: Hasil[] = []
async function langkah(nama: string, belumTerbukti: string, fn: () => Promise<unknown>) {
  try { hasil.push({ langkah: nama, hasil: 'lulus', bukti: await fn(), belumTerbukti }) } catch (e) { hasil.push({ langkah: nama, hasil: 'gagal', bukti: String((e as Error).message).split('\n')[0], belumTerbukti }) }
}

const PENANDA = `Sintetis-Staging-${randomBytes(4).toString('hex')}`
const kunci = () => randomBytes(32).toString('hex')
const DATA_KEY = kunci()
const BACKUP_KEY = kunci()
const ownerEmail = 'staging-owner@localhost.test'
const dir = mkdtempSync(join(tmpdir(), 'rs-staging-'))
const PID = 'staging-pasien-01'
const LUAR = Object.values(networkInterfaces()).flat().filter((i) => i && !i.internal).length
const s = await startIsolatedServer('staging', ownerEmail, { captureLogs: true, env: { PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: DATA_KEY, PANACEA_EGRESS_ALLOWLIST: '', PANACEA_AI_RUNTIME: 'local-only', PANACEA_LOCAL_AI_MODEL: 'synthetic-model', PANACEA_LOCAL_AI_PORT: '9' } })
const cli = (perintah: string, args: string[], backupKey?: string) => {
  const env: NodeJS.ProcessEnv = { ...process.env, PANACEA_DATA_KEY: DATA_KEY }
  delete env.PANACEA_BACKUP_KEY
  if (backupKey) env.PANACEA_BACKUP_KEY = backupKey
  return spawnSync(process.execPath, ['--import', 'tsx', 'src/domains/security/backupRestoreCli.ts', perintah, ...args], { cwd: serverRoot, env, encoding: 'utf8' })
}
try {
  const { call } = s
  const login = async (email: string, role: string) => { const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email }); assert.equal(r.status, 200); return r.body as { token: string; user: { id: string } } }
  const owner = await login(ownerEmail, 'pasien')
  const dokter = await login('staging-dokter@localhost.test', 'dokter')
  const luar = await login('staging-luar@localhost.test', 'dokter')
  for (const d of [dokter, luar]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  await assignCareTeam(call, owner.token, dokter.user.id, [PID])
  assert.equal((await call('POST', '/api/clinical/patient', dokter.token, { patient: { id: PID, name: PENANDA } })).status, 200)
  const vendor = async () => ((await call('GET', '/api/health')).body.egress?.vendor ?? []) as Array<{ host: string; panggilan: number; ditolak?: number }>

  await langkah('1. SHA yang diuji dicatat', 'Deploy ke host staging RS', async () => ({ sha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: serverRoot, encoding: 'utf8' }).trim() }))
  await langkah('2. Profil RS aktif, daftar izin keluar kosong', 'Build frontend RS di host RS (build RS diuji di journey peramban)', async () => {
    const h = (await call('GET', '/api/health')).body
    assert.equal(h.deploymentProfile, 'hospital')
    return { deploymentProfile: h.deploymentProfile }
  })
  await langkah('3. Kunci baru dibuat dan berkas data terenkripsi', 'Kunci disimpan di penyimpan rahasia RS', async () => {
    await new Promise((r) => setTimeout(r, 1500))
    const mentah = readFileSync(s.dataFile, 'utf8')
    assert.ok(!mentah.includes(PENANDA) && !mentah.includes(ownerEmail), 'berkas data memuat teks terbaca')
    return { byte: mentah.length }
  })
  await langkah('4. Kunjungan sintetis lengkap tanpa sambungan keluar', 'Log firewall RS', async () => {
    assert.equal((await call('POST', '/api/clinical/record', dokter.token, { patientId: PID, record: { id: 'staging-soap-1', patientId: PID, anamnesis: { keluhanUtama: PENANDA }, assessment: 'Synthetic', plan: 'Synthetic' } })).status, 200)
    assert.equal((await call('POST', '/api/clinical/vital', dokter.token, { patientId: PID, vital: { id: 'v1', takenAt: '2026-12-22T00:00:00Z', systolic: 120, diastolic: 80 } })).status, 200)
    assert.equal((await call('POST', '/api/lab-results', dokter.token, { patientId: PID, item: { name: 'Glucose', value: 5.5, unit: 'mmol/L', collectedAt: '2026-12-21' }, source: 'lab-intake' })).status, 201)
    const ai = await call('POST', '/api/ai/codemax/doctor-emr', dokter.token, { encounterId: 'staging-1', rawClinicalNote: `Synthetic ${PENANDA}`, useRemoteModel: true })
    assert.equal(ai.status, 200)
    const v = await vendor()
    assert.deepEqual(v.filter((x) => x.panggilan > 0 && !/^(127\.|localhost|\[::1\])/.test(x.host)), [], 'ada sambungan keluar')
    return { antarmukaJaringanLuar: LUAR, ruteAi: ai.body.result?.modelRouteUsed, hostDitolak: v.map((x) => [x.host, x.ditolak ?? 0]) }
  })
  await langkah('5. Model lokal mati: SOAP manual tetap tersimpan', 'Model lokal RS yang sebenarnya', async () => {
    const chat = await call('POST', '/api/ai/messages', dokter.token, { messages: [{ role: 'user', content: PENANDA }], max_tokens: 50 })
    assert.ok(chat.status >= 500, `chat AI harus gagal tertutup, dapat ${chat.status}`)
    assert.equal((await call('POST', '/api/clinical/record', dokter.token, { patientId: PID, record: { id: 'staging-soap-1', patientId: PID, anamnesis: { keluhanUtama: `${PENANDA}-manual` }, assessment: 'Synthetic', plan: 'Synthetic' } })).status, 200)
    assert.ok(JSON.stringify((await call('GET', `/api/clinical/records/${PID}`, dokter.token)).body).includes(`${PENANDA}-manual`))
    assert.ok(!s.logs().includes(PENANDA), 'isi klinis masuk log server')
    return { statusChatAi: chat.status }
  })
  await langkah('6. Cadangan, verifikasi, pemulihan; kunci salah atau kosong ditolak', 'Cadangan terjadwal dan salinan di luar host RS', async () => {
    await new Promise((r) => setTimeout(r, 1500))
    const arsip = join(dir, 'cadangan.enc.json'); const pulih = join(dir, 'pulih.json'); const tak = join(dir, 'tidak-boleh-ada.json')
    const bukti = await s.restartWithStoreOffline((dataFile) => {
      const b = cli('backup', ['--source', dataFile, '--out', arsip], BACKUP_KEY); assert.equal(b.status, 0, `backup: ${b.stderr}`)
      assert.equal(statSync(arsip).mode & 0o777, 0o600)
      assert.ok(!readFileSync(arsip, 'utf8').includes(PENANDA), 'cadangan memuat teks terbaca')
      assert.equal(cli('verify', ['--backup', arsip], BACKUP_KEY).status, 0)
      for (const [nama, k] of [['salah', kunci()], ['kosong', undefined]] as const) {
        assert.notEqual(cli('verify', ['--backup', arsip], k).status, 0, `verify kunci ${nama}`)
        assert.notEqual(cli('restore', ['--backup', arsip, '--target', tak], k).status, 0, `restore kunci ${nama}`)
      }
      assert.ok(!existsSync(tak), 'berkas tujuan tertulis walau kunci salah')
      const r = cli('restore', ['--backup', arsip, '--target', pulih], BACKUP_KEY); assert.equal(r.status, 0, `restore: ${r.stderr}`)
      assert.ok(!readFileSync(pulih, 'utf8').includes(PENANDA), 'hasil pulih tidak terenkripsi di disk')
      copyFileSync(pulih, dataFile)
      return { kunciSalahDitolak: true, kunciKosongDitolak: true }
    })
    assert.ok(JSON.stringify((await call('GET', `/api/clinical/records/${PID}`, dokter.token)).body).includes(`${PENANDA}-manual`), 'SOAP terbaca dari hasil pemulihan')
    return bukti
  })
  await langkah('7. Rantai audit utuh', '', async () => {
    const v = await call('GET', '/api/audit/verify', owner.token)
    assert.equal(v.status, 200); assert.equal(v.body.ok, true)
    return { ok: v.body.ok }
  })
  await langkah('8. Dokter di luar tim ditolak; akses darurat sekali dengan alasan dan tercatat', 'Isolasi antar rumah sakit (belum ada batas organisasi)', async () => {
    const baca = async () => (await call('GET', `/api/clinical/records/${PID}`, luar.token)).status
    assert.equal(await baca(), 403)
    assert.equal((await call('POST', '/api/clinical/break-glass', luar.token, { patientId: PID, reason: 'EMERGENCY_CONSULTATION', note: 'Synthetic staging rehearsal' })).status, 200)
    assert.equal(await baca(), 200)
    assert.ok(JSON.stringify((await call('GET', '/api/audit', owner.token)).body).includes('emr.break_glass:EMERGENCY_CONSULTATION'))
    return { sebelum: 403, sesudah: 200 }
  })
} finally { await s.stop(); rmSync(dir, { recursive: true, force: true }) }
const laporan = { jenis: 'gladi-bukan-staging-rs', stagingRsTerverifikasi: false, langkah: hasil }
if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify(laporan, null, 2))
for (const h of hasil) console.log(h.hasil === 'lulus' ? 'PASS' : 'FAIL', h.langkah, JSON.stringify(h.bukti ?? ''), h.belumTerbukti ? `| belum terbukti: ${h.belumTerbukti}` : '')
process.exit(hasil.some((h) => h.hasil === 'gagal') ? 1 : 0)

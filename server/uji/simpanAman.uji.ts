import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AMBANG_PERINGATAN,
  amankanBerkasRusak,
  catatBerhasil,
  catatGagal,
  penyimpananSehat,
  status,
  tulisAtomik,
} from '../src/simpanAman.js'
import {
  BACKUP_SCHEMA,
  createBackupArchive,
  parseBackupEncryptionKey,
  restoreBackupArchive,
  verifyBackupArchive,
} from '../src/domains/security/backupRestore.js'
import { serverRoot, startIsolatedServer } from './support/isolatedServer.ts'

const dir = mkdtempSync(join(tmpdir(), 'simpan-'))
const f = join(dir, 'data.json')
tulisAtomik(f, '{"a":1}')
assert.equal(readFileSync(f, 'utf8'), '{"a":1}')
assert.deepEqual(readdirSync(dir), ['data.json'], 'berkas sementara tertinggal')

// Berkas rusak dipindahkan, tidak dihapus/ditimpa.
writeFileSync(f, '{"users":[{"email":"x"')
const ke = amankanBerkasRusak(f, new Date('2026-09-25T00:00:00Z'))
assert.ok(ke && existsSync(ke) && !existsSync(f), 'berkas rusak tidak diamankan')
assert.equal(readFileSync(ke!, 'utf8'), '{"users":[{"email":"x"')

// Kegagalan dan ukuran tampak.
catatBerhasil(100); assert.equal(penyimpananSehat(), true)
catatGagal(new Error('network')); catatGagal(new Error('network'))
assert.equal(status.gagalBeruntun, 2); assert.equal(penyimpananSehat(), false, 'kegagalan simpan tidak tampak')
catatBerhasil(100); assert.equal(status.gagalBeruntun, 0)
catatBerhasil(AMBANG_PERINGATAN); assert.equal(penyimpananSehat(), false, 'dokumen mendekati 16 MB tidak tampak')
catatBerhasil(100)

// store.ts: tidak lagi menelan kegagalan MongoDB, dan berkas rusak diamankan saat muat.
const store = readFileSync('src/store.ts', 'utf8')
assert.ok(!/updateOne\([^)]*\)[^\n]*\.catch\(\(\) => \{\}\)/.test(store), 'simpan MongoDB kembali menelan galat')
// Berkas terenkripsi tanpa kunci yang cocok berhenti dulu (enkripsiDiam); berkas yang memang rusak tetap diamankan.
assert.match(store, /catch \(e\) \{\s*(?:\/\/[^\n]*\n\s*if \(galatKunci\(e\)\)[^\n]*\n\s*)?\/\/[^\n]*\n\s*const ke = amankanBerkasRusak\(DB_PATH\)/, 'muat berkas rusak tidak mengamankan berkas')
assert.match(store, /tulisAtomik\(DB_PATH, kunci \? segelTeks\(teks, kunci, 'data'\) : teks/, 'simpan berkas tidak atomik')
console.log('simpanAman: tulis atomik, berkas rusak diamankan, kegagalan & ukuran tampak')

// ── SEC-DATA-01 / SEC-DATA-02: Authenticated encrypted backup, tamper rejection, & real-server restore drill ──
const backupDir = mkdtempSync(join(tmpdir(), 'panacea-backup-sec-'))
const keyHex = randomBytes(32).toString('hex')
const wrongKeyHex = randomBytes(32).toString('hex')
const keyBase64 = randomBytes(32).toString('base64')
const ownerEmail = 'backup-owner@localhost.test'
const srv = await startIsolatedServer('backup-drill', ownerEmail)

try {
  // 1. Key parsing rules: accept 64-hex and 32-byte base64, fail closed on weak/short/malformed keys
  assert.equal(parseBackupEncryptionKey(keyHex).byteLength, 32)
  assert.equal(parseBackupEncryptionKey(keyBase64).byteLength, 32)
  for (const badKey of ['', 'short', 'deadbeef', 'z'.repeat(64), randomBytes(16).toString('base64')]) {
    assert.throws(() => parseBackupEncryptionKey(badKey), /backup_key_invalid/, `must reject bad key: ${badKey}`)
  }

  // 2. Real isolated HTTP server: write synthetic clinical patient + encounter record + audit trail
  const login = async (email: string, role: string, name = email) => {
    const r = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name })
    assert.equal(r.status, 200)
    return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien', 'Backup Owner')
  const doctor = await login('backup-doctor@localhost.test', 'dokter', 'dr. Backup')
  assert.equal((await srv.call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  const syntheticPatient = {
    id: 'pat-backup-1',
    name: 'Synthetic Disaster Patient',
    sex: 'L',
    dob: '1988-05-05',
    mrn: 'MRN-BACKUP-999',
    allergies: [],
    chronicConditions: [],
    riskFlags: [],
  }
  const syntheticRecord = {
    id: 'rec-backup-1',
    patientId: 'pat-backup-1',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    anamnesis: { keluhanUtama: 'nyeri dada substernal — evaluasi lanjutan' },
    physicalExam: { general: 'alert' },
    problems: [],
    plan: [],
    references: [],
  }
  assert.equal((await srv.call('POST', '/api/clinical/patient', doctor.token, { patient: syntheticPatient })).status, 200)
  assert.equal((await srv.call('POST', '/api/clinical/record', doctor.token, { patientId: 'pat-backup-1', record: syntheticRecord })).status, 200)

  const preDisasterClinical = await srv.call('GET', '/api/clinical', doctor.token)
  assert.equal(preDisasterClinical.status, 200)
  assert.ok(preDisasterClinical.body.patients.some((p: { id: string }) => p.id === 'pat-backup-1'))
  assert.equal(preDisasterClinical.body.records['pat-backup-1'].anamnesis.keluhanUtama, 'nyeri dada substernal — evaluasi lanjutan')

  // 3. Reject creating unencrypted backup unless explicitly opted in; refuse corrupt/invalid source & same-path conflict
  const encryptedArchivePath = join(backupDir, 'panacea-backup.enc.json')
  assert.throws(
    () => createBackupArchive({ sourcePath: srv.dataFile, backupPath: srv.dataFile, encryptionKey: keyHex }),
    /backup_path_conflict/,
  )
  assert.throws(
    () => createBackupArchive({ sourcePath: srv.dataFile, backupPath: encryptedArchivePath }),
    /backup_encryption_key_required/,
  )
  const corruptSource = join(backupDir, 'corrupt-source.json')
  writeFileSync(corruptSource, '{"users":[]')
  assert.throws(
    () => createBackupArchive({ sourcePath: corruptSource, backupPath: encryptedArchivePath, encryptionKey: keyHex }),
    /backup_source_invalid/,
  )

  // 4. Create AES-256-GCM encrypted backup: mode 0o600 and ZERO plaintext clinical/PHI strings in archive
  const manifest = createBackupArchive({
    sourcePath: srv.dataFile,
    backupPath: encryptedArchivePath,
    encryptionKey: keyHex,
  })
  assert.equal(manifest.schema, BACKUP_SCHEMA)
  assert.equal(manifest.alg, 'aes-256-gcm')
  assert.ok(manifest.recordCounts.patients >= 1)
  assert.ok(manifest.recordCounts.records >= 1)
  assert.equal(statSync(encryptedArchivePath).mode & 0o777, 0o600, 'encrypted archive must have 0o600 permissions')

  const rawArchiveText = readFileSync(encryptedArchivePath, 'utf8')
  for (const sensitive of ['Synthetic Disaster Patient', 'MRN-BACKUP-999', 'nyeri dada substernal', keyHex]) {
    assert.ok(!rawArchiveText.includes(sensitive), `encrypted archive must not expose plaintext marker: ${sensitive}`)
  }

  // 5. Negative crypto/integrity/truncation/path-conflict tests
  assert.throws(
    () => restoreBackupArchive({ backupPath: encryptedArchivePath, targetPath: encryptedArchivePath, encryptionKey: keyHex }),
    /backup_path_conflict/,
  )
  const truncatedArchivePath = join(backupDir, 'truncated.enc.json')
  writeFileSync(truncatedArchivePath, rawArchiveText.slice(0, 60))
  assert.throws(() => verifyBackupArchive({ backupPath: truncatedArchivePath, encryptionKey: keyHex }), /backup_archive_invalid/)
  assert.throws(() => verifyBackupArchive({ backupPath: encryptedArchivePath }), /backup_key_required/)
  assert.throws(() => verifyBackupArchive({ backupPath: encryptedArchivePath, encryptionKey: wrongKeyHex }), /backup_integrity_failed/)

  const tamperedCipherPath = join(backupDir, 'tampered-cipher.enc.json')
  const envObj = JSON.parse(rawArchiveText)
  const cipherBuf = Buffer.from(envObj.ciphertext as string, 'base64')
  cipherBuf[0] = (cipherBuf[0] ?? 0) ^ 0xff
  writeFileSync(tamperedCipherPath, JSON.stringify({ ...envObj, ciphertext: cipherBuf.toString('base64') }))
  assert.throws(() => verifyBackupArchive({ backupPath: tamperedCipherPath, encryptionKey: keyHex }), /backup_integrity_failed/)

  const tamperedAadPath = join(backupDir, 'tampered-aad.enc.json')
  writeFileSync(tamperedAadPath, JSON.stringify({ ...envObj, createdAt: '1999-01-01T00:00:00.000Z' }))
  assert.throws(() => verifyBackupArchive({ backupPath: tamperedAadPath, encryptionKey: keyHex }), /backup_integrity_failed/)

  // Downgrade & plaintext tamper checks
  const plainArchivePath = join(backupDir, 'panacea-backup.plain.json')
  createBackupArchive({ sourcePath: srv.dataFile, backupPath: plainArchivePath, allowUnencrypted: true })
  assert.throws(() => verifyBackupArchive({ backupPath: plainArchivePath }), /backup_unencrypted_refused/)
  assert.throws(
    () => verifyBackupArchive({ backupPath: plainArchivePath, encryptionKey: keyHex, allowUnencrypted: true }),
    /backup_downgrade_refused/,
  )
  const plainObj = JSON.parse(readFileSync(plainArchivePath, 'utf8'))
  const tamperedPlainPath = join(backupDir, 'tampered-plain.json')
  const sameLenPayload = (plainObj.payload as string).replace('Synthetic Disaster Patient', 'Synthetic Disast3r Patient')
  assert.notEqual(sameLenPayload, plainObj.payload)
  assert.equal(Buffer.byteLength(sameLenPayload, 'utf8'), Buffer.byteLength(plainObj.payload as string, 'utf8'))
  writeFileSync(tamperedPlainPath, JSON.stringify({ ...plainObj, payload: sameLenPayload }))
  assert.throws(
    () => verifyBackupArchive({ backupPath: tamperedPlainPath, allowUnencrypted: true }),
    /backup_integrity_failed/,
  )

  // Failed restore (tampered or truncated) MUST leave target untouched!
  const beforeFailedRestore = readFileSync(srv.dataFile, 'utf8')
  for (const badArchive of [tamperedCipherPath, truncatedArchivePath]) {
    assert.throws(
      () => restoreBackupArchive({ backupPath: badArchive, targetPath: srv.dataFile, encryptionKey: keyHex }),
    )
    assert.equal(readFileSync(srv.dataFile, 'utf8'), beforeFailedRestore, 'failed restore must not mutate target store')
  }

  // Edge-case recovery drills: corrupted non-JSON target, deleted/missing target, & same-millisecond snapshot non-overwrite
  const corruptTargetPath = join(backupDir, 'corrupt-target.json')
  writeFileSync(corruptTargetPath, '{"users":[{"broken')
  const fixedNow = new Date('2026-12-15T05:00:00.000Z')
  const corruptRestore = restoreBackupArchive({
    backupPath: encryptedArchivePath,
    targetPath: corruptTargetPath,
    encryptionKey: keyHex,
    now: fixedNow,
  })
  assert.equal(corruptRestore.postRestoreVerified, true)
  assert.ok(corruptRestore.preRestoreBackupPath && existsSync(corruptRestore.preRestoreBackupPath))
  assert.equal(statSync(corruptRestore.preRestoreBackupPath).mode & 0o777, 0o600, 'pre-restore snapshot must be 0o600')
  assert.equal(readFileSync(corruptRestore.preRestoreBackupPath, 'utf8'), '{"users":[{"broken')

  const secondSameMsRestore = restoreBackupArchive({
    backupPath: encryptedArchivePath,
    targetPath: corruptTargetPath,
    encryptionKey: keyHex,
    now: fixedNow,
  })
  assert.ok(secondSameMsRestore.preRestoreBackupPath)
  assert.notEqual(secondSameMsRestore.preRestoreBackupPath, corruptRestore.preRestoreBackupPath, 'same-ms restore must not overwrite earlier snapshot')
  assert.equal(statSync(secondSameMsRestore.preRestoreBackupPath).mode & 0o777, 0o600)
  assert.equal(readFileSync(corruptRestore.preRestoreBackupPath, 'utf8'), '{"users":[{"broken')

  const missingTargetPath = join(backupDir, 'deleted-target.json')
  const missingRestore = restoreBackupArchive({
    backupPath: encryptedArchivePath,
    targetPath: missingTargetPath,
    encryptionKey: keyHex,
  })
  assert.equal(missingRestore.preRestoreBackupPath, null)
  assert.equal(missingRestore.postRestoreVerified, true)
  assert.equal(statSync(missingTargetPath).mode & 0o777, 0o600)

  // 6. Catastrophic wipe drill + fail-closed restore + rollback drill + real server reboot readback over HTTP
  await srv.restart((data) => {
    data.clinical = { patients: [], vitals: {}, supportive: {}, records: {}, education: {} }
    data.audit = []
  })
  const wipedClinical = await srv.call('GET', '/api/clinical', doctor.token)
  assert.equal(wipedClinical.status, 200)
  assert.equal(wipedClinical.body.patients.length, 0, 'clinical store must be empty after simulated wipe')

  const restoreRes = await srv.restartWithStoreOffline(async (targetPath) => {
    // A restore drill must not race a live writer. Verify the old listener is down.
    await assert.rejects(fetch(srv.origin + '/api/health', { signal: AbortSignal.timeout(1000) }), { name: 'TypeError' })
    const result = restoreBackupArchive({ backupPath: encryptedArchivePath, targetPath, encryptionKey: keyHex })
    assert.equal(result.postRestoreVerified, true)
    assert.ok(result.preRestoreBackupPath && existsSync(result.preRestoreBackupPath), 'pre-restore safety snapshot must exist')
    assert.equal(statSync(result.preRestoreBackupPath).mode & 0o777, 0o600)
    assert.equal(statSync(targetPath).mode & 0o777, 0o600)
    return { snapshotPath: result.preRestoreBackupPath }
  })
  const restoredClinical = await srv.call('GET', '/api/clinical', doctor.token)
  assert.equal(restoredClinical.status, 200)
  assert.ok(restoredClinical.body.patients.some((p: { id: string; mrn: string }) => p.id === 'pat-backup-1' && p.mrn === 'MRN-BACKUP-999'))
  assert.equal(restoredClinical.body.records['pat-backup-1'].anamnesis.keluhanUtama, 'nyeri dada substernal — evaluasi lanjutan')
  const restoredAudit = await srv.call('GET', '/api/audit', owner.token)
  assert.equal(restoredAudit.status, 200)
  assert.ok((restoredAudit.body.entries as Array<unknown>).length > 0, 'audit trail must survive wipe+restore')

  // Operator rollback drill from .pre-restore-* snapshot, followed by re-restore
  await srv.restartWithStoreOffline(targetPath => tulisAtomik(targetPath, readFileSync(restoreRes.snapshotPath, 'utf8'), 0o600))
  const rolledBackClinical = await srv.call('GET', '/api/clinical', doctor.token)
  assert.equal(rolledBackClinical.status, 200)
  assert.equal(rolledBackClinical.body.patients.length, 0, 'rollback from .pre-restore-* must cleanly restore pre-restore state')
  await srv.restartWithStoreOffline(targetPath => restoreBackupArchive({ backupPath: encryptedArchivePath, targetPath, encryptionKey: keyHex }))

  // 7. Operational CLI end-to-end verification (base64 key via env var; zero key or PHI output)
  const cliPath = join(serverRoot, 'src/domains/security/backupRestoreCli.ts')
  const cliArchivePath = join(backupDir, 'cli-backup.enc.json')
  const cliTargetPath = join(backupDir, 'cli-restored-store.json')
  writeFileSync(cliTargetPath, '{"users":[],"clinical":{"patients":[]}}')

  const runCli = (args: string[], keyEnv: string) =>
    spawnSync(process.execPath, ['--import', 'tsx', cliPath, ...args], {
      cwd: serverRoot,
      env: { ...process.env, PANACEA_BACKUP_KEY: keyEnv },
      encoding: 'utf8',
    })

  for (const args of [
    ['backup', '--source', srv.dataFile, '--out', cliArchivePath],
    ['verify', '--backup', cliArchivePath],
    ['restore', '--backup', cliArchivePath, '--target', cliTargetPath],
  ]) {
    const out = runCli(args, keyBase64)
    assert.equal(out.status, 0, `CLI ${args[0]} failed: ${out.stderr}`)
    const combined = `${out.stdout}\n${out.stderr}`
    for (const secretOrPhi of [keyBase64, 'Synthetic Disaster Patient', 'MRN-BACKUP-999', 'nyeri dada substernal']) {
      assert.ok(!combined.includes(secretOrPhi), `CLI output must not leak ${secretOrPhi}`)
    }
    assert.equal(JSON.parse(out.stdout.trim()).ok, true)
  }

  const badCli = runCli(['verify', '--backup', cliArchivePath], wrongKeyHex)
  assert.notEqual(badCli.status, 0, 'CLI verify with wrong key must fail non-zero')
  assert.ok(!`${badCli.stdout}\n${badCli.stderr}`.includes(wrongKeyHex))

  console.log('backupRestore: AES-256-GCM encrypted backup, tamper/downgrade rejection, real-server wipe+restore recovery, and CLI checks PASSED')
} finally {
  await srv.stop()
  rmSync(dir, { recursive: true, force: true })
  rmSync(backupDir, { recursive: true, force: true })
}

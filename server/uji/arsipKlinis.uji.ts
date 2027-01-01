// Catatan audit/klinis yang tergeser batas ukuran harus diarsipkan, bukan dihapus.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = mkdtempSync(join(tmpdir(), 'arsip-'))
process.env.PANACEA_DATA_FILE = join(dir, 'data.json')
const { addLabAudit, listLabAudit, addAudit, getAudit } = await import('../src/store.js')
for (let i = 0; i < 5003; i++) addLabAudit({ waktu: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z`, pasienEmail: i < 3 ? 'lama@x' : 'baru@x', aktor: 'd@x', aksi: 'dibaca-dokter', izinId: `i${i}` })
assert.equal(listLabAudit('lama@x').length, 0, 'catatan tertua seharusnya keluar dari dokumen utama')
const f = join(dir, 'arsip', 'labAudit.jsonl')
assert.ok(existsSync(f), 'catatan audit yang tergeser DIHAPUS, tidak diarsipkan')
const baris = readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
assert.deepEqual(baris.map((b) => b.c.izinId), ['i0', 'i1', 'i2'])
assert.ok(baris.every((b) => b.c.pasienEmail === 'lama@x' && b.diarsipkan))
console.log('arsipKlinis: audit yang tergeser batas diarsipkan append-only, tidak hilang')

// Audit umum: batas 5000 adalah batas hot set, bukan izin membuang sejarah.
const syntheticUser = { id: 'audit-fixture-owner', email: 'audit-fixture-owner@localhost.test' }
for (let i = 0; i < 5003; i++) addAudit(syntheticUser as never, `action-${i}`, 'synthetic-target')
const hot = getAudit(5003)
assert.equal(hot.length, 5000, 'general audit hot set remains capped at 5000')
assert.equal(hot[0].action, 'action-5002', 'most recent entry remains first')
assert.equal(hot[4999].action, 'action-3', 'oldest resident entry is retained at cutoff')
const generalArchive = join(dir, 'arsip', 'audit.jsonl')
assert.ok(existsSync(generalArchive), 'evicted general audit entries must be archived, not deleted')
const generalRows = readFileSync(generalArchive, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
assert.deepEqual(generalRows.map((entry) => entry.c.action), ['action-0', 'action-1', 'action-2'], 'three oldest entries archived exactly once in order')
assert.ok(generalRows.every((entry) => entry.c.userId === syntheticUser.id && entry.diarsipkan), 'archive keeps actor and archive timestamp')
console.log('arsipKlinis: lab + general audits preserve evicted entries without changing the hot set')

// Failure injection: put a regular file where the archive directory should be.
// The append must fail, but action-3 and newer entries must remain in the hot log.
const archiveDir = join(dir, 'arsip'), backupDir = join(dir, 'arsip-backup')
renameSync(archiveDir, backupDir)
writeFileSync(archiveDir, 'archive path intentionally blocked by fixture')
addAudit(syntheticUser as never, 'action-5003', 'synthetic-target')
addLabAudit({ waktu: '2026-01-02T00:00:00Z', pasienEmail: 'gagal@x', aktor: 'd@x', aksi: 'dibaca-dokter', izinId: 'i5003' })
assert.equal(getAudit(5005).length, 5001, 'failed archive preserves the 5001st audit entry')
assert.equal(getAudit(5005).at(-1)?.action, 'action-3', 'the oldest resident audit survives a write failure')
assert.equal(readFileSync(join(backupDir, 'audit.jsonl'), 'utf8').trim().split(String.fromCharCode(10)).length, 3, 'archive remains unmodified on write failure')
// Recovery: restore the directory and cross the threshold again. Both
// postponed evictions must be archived exactly once.
unlinkSync(archiveDir)
renameSync(backupDir, archiveDir)
addAudit(syntheticUser as never, 'action-5004', 'synthetic-target')
assert.equal(getAudit(5005).length, 5000, 'successful retry returns to bounded hot log')
addLabAudit({ waktu: '2026-01-02T00:00:01Z', pasienEmail: 'gagal@x', aktor: 'd@x', aksi: 'dibaca-dokter', izinId: 'i5004' })
assert.deepEqual(readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l).c.izinId), ['i0', 'i1', 'i2', 'i3', 'i4'], 'lab audit evicted during the archive failure is archived after recovery, not lost')
const afterRecovery = readFileSync(generalArchive, 'utf8').trim().split(String.fromCharCode(10)).map((line) => JSON.parse(line).c.action)
assert.deepEqual([...afterRecovery].sort(), ['action-0', 'action-1', 'action-2', 'action-3', 'action-4'], 'all overflow events survive exactly once after recovery')
console.log('arsipKlinis: general-audit file archive failure does not discard history, recovery catches up')

// Arsip asinkron (MongoDB): dibuang dari set panas hanya setelah penulisan diakui.
{
  const { buatPemindah } = await import('../src/domains/observability/pindahArsip.js')
  const panas = { audit: ['a', 'b', 'c', 'd'].map((id) => ({ id })) }
  const arsip: string[] = []
  const galat: string[] = []
  let simpan = 0
  let akui: (ok: boolean) => void = () => {}
  const p = buatPemindah({
    daftar: (n) => (panas as Record<string, unknown[]>)[n],
    tulis: (_n, baris) => new Promise((ok, tolak) => { akui = (y) => { if (y) { arsip.push(...baris.map((b) => (b.c as { id: string }).id)); ok(0) } else tolak(new Error('putus')) } }),
    simpan: () => { simpan++ },
    gagal: (_n, e) => { galat.push((e as Error).message) },
  })
  const isi = () => panas.audit.map((x) => x.id).join('')
  const jeda = () => new Promise((r) => setTimeout(r, 0))
  p.pindahkan('audit', panas.audit.slice(2))
  assert.equal(isi(), 'abcd', 'nothing leaves the hot set before the archive acknowledges')
  p.pindahkan('audit', panas.audit.slice(1)) // selagi berjalan: tidak ada tulisan ganda
  akui(false); await jeda()
  assert.deepEqual([isi(), arsip, galat, simpan], ['abcd', [], ['putus'], 0], 'a failed archive write keeps every entry and reports the failure')
  p.pindahkan('audit', panas.audit.slice(2))
  panas.audit.unshift({ id: 'z' }) // catatan baru datang selagi arsip berjalan
  akui(true); await jeda()
  assert.deepEqual([isi(), arsip, simpan], ['zab', ['c', 'd'], 1], 'after acknowledgement only the archived entries leave, once, and the hot set is saved')
}
console.log('arsipKlinis: asynchronous archive evicts only after acknowledgement')

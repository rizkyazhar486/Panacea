// Menjalankan sinkron ketika ada sinyal. Semua I/O lewat port (transport, repository, jam),
// sehingga skenario putus koneksi, restart dan bandwidth buruk bisa diuji tanpa jaringan.
import type { OfflineEncounter, OutboxEntry, OutboxQueue, ServerOpResult } from '../model/types.ts'
import { applyResults, failBatch, pruneDone, recoverExpiredLeases, releaseBackoff, takeBatch } from '../engine/outbox.ts'
import { canonicalJson, type Sha256 } from '../engine/canonical.ts'
import { encounterToRecord } from '../engine/soapToRecord.ts'
import type { OfflineCareRepository } from './offlineCareRepository.ts'

export type TransportResponse =
  | { kind: 'ok'; results: ServerOpResult[] }
  | { kind: 'http'; status: number; error?: string }
  | { kind: 'network' }
  | { kind: 'timeout' }

export interface SyncTransport {
  deviceStatus(deviceId: string): Promise<{ kind: 'ok'; revoked: boolean } | { kind: 'other_account' } | { kind: 'unknown' } | { kind: 'http'; status: number } | { kind: 'network' } | { kind: 'timeout' }>
  sendBatch(deviceId: string, ops: Record<string, unknown>[]): Promise<TransportResponse>
}

export interface SyncReport {
  outcome: 'complete' | 'offline' | 'not_enrolled' | 'needs_login' | 'device_revoked_wiped' | 'wrong_account' | 'device_unknown' | 'server_error' | 'locked'
  sent: number
  applied: number
  conflicts: number
  rejected: number
  batches: number
}

/** Bangun isi operasi untuk entri yang belum dibekukan. Null = entri basi (revisi lebih baru sudah ada). */
async function buildPayloads(repo: OfflineCareRepository, q: OutboxQueue, sha256: Sha256): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>()
  for (const e of q.entries) {
    if (e.state !== 'pending' || e.payload) continue
    if (e.kind === 'encounter.upsert') {
      const enc = await repo.getEncounter(e.entityId).catch(() => undefined)
      if (!enc || enc.revision !== e.revision) continue
      const record = encounterToRecord(enc)
      out.set(e.opId, {
        opId: e.opId, kind: e.kind, patientId: enc.patientId, record,
        recordDigest: await sha256(canonicalJson(record)),
        base: enc.syncBase ? { hash: enc.syncBase.hash, fields: enc.syncBase.fields } : null,
      })
    } else {
      const p = await repo.getPatient(e.entityId).catch(() => undefined)
      if (!p) continue
      const patient: Record<string, unknown> = {
        id: p.id, name: p.name, ...(p.sex ? { sex: p.sex } : {}), dob: p.dob ?? '', mrn: '',
        allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#0f766e', registeredOffline: true,
        ...(p.birthYearEstimate !== undefined ? { birthYearEstimate: p.birthYearEstimate } : {}),
        ...(p.village ? { village: p.village } : {}),
      }
      out.set(e.opId, { opId: e.opId, kind: e.kind, patient, recordDigest: await sha256(canonicalJson(patient)) })
    }
  }
  return out
}

async function applyToEncounters(repo: OfflineCareRepository, batch: OutboxEntry[], results: ServerOpResult[], now: string): Promise<{ applied: number; conflicts: number; rejected: number }> {
  let applied = 0, conflicts = 0, rejected = 0
  for (const r of results) {
    const entry = batch.find((b) => b.opId === r.opId)
    if (!entry) continue
    if (r.status === 'applied' || r.status === 'unchanged') applied++
    else if (r.status === 'conflict') conflicts++
    else rejected++
    if (entry.kind !== 'encounter.upsert') continue
    await repo.updateEncounter(entry.entityId, (enc): OfflineEncounter => {
      if (r.status === 'applied' || r.status === 'unchanged') {
        const masihTerbaru = enc.revision === entry.revision
        return { ...enc, syncBase: r.syncBase ?? enc.syncBase, syncedRevision: entry.revision, status: masihTerbaru ? 'synced' : 'queued', lastError: undefined, conflict: undefined }
      }
      if (r.status === 'conflict') return { ...enc, status: 'conflict', conflict: { reason: r.reason, fields: r.fields, server: r.server, serverBase: r.serverBase ?? null, detectedAt: now } }
      return r.status === 'rejected' ? { ...enc, status: 'rejected', lastError: r.error } : enc
    })
  }
  return { applied, conflicts, rejected }
}

/**
 * Satu putaran sinkron. Antrean disimpan SEBELUM tiap pengiriman (entri ditandai inflight dengan isi beku),
 * jadi bila perangkat mati di tengah unggahan, putaran berikutnya mengirim isi yang sama dengan opId sama.
 */
export async function runSync(
  repo: OfflineCareRepository,
  transport: SyncTransport,
  clock: () => string,
  sha256: Sha256,
  opts: { maxBatches?: number; ignoreBackoff?: boolean } = {},
): Promise<SyncReport> {
  const report: SyncReport = { outcome: 'complete', sent: 0, applied: 0, conflicts: 0, rejected: 0, batches: 0 }
  if (!repo.vault.isUnlocked()) return { ...report, outcome: 'locked' }
  const ws = await repo.load()
  if (!ws.device) return { ...report, outcome: 'not_enrolled' }
  const deviceId = ws.device.deviceId

  const status = await transport.deviceStatus(deviceId)
  if (status.kind === 'network' || status.kind === 'timeout') return { ...report, outcome: 'offline' }
  if (status.kind === 'http') return { ...report, outcome: status.status === 401 ? 'needs_login' : 'server_error' }
  // Akun lain sedang masuk: jangan kirim apa pun dan jangan hapus apa pun; antrean menunggu akun pemiliknya.
  if (status.kind === 'other_account') return { ...report, outcome: 'wrong_account' }
  if (status.kind === 'unknown') return { ...report, outcome: 'device_unknown' }
  if (status.revoked) {
    // Perangkat dilaporkan hilang/dicuri: hapus seluruh data klinis lokal begitu tersambung.
    await repo.vault.wipe()
    return { ...report, outcome: 'device_revoked_wiped' }
  }

  // Setiap perubahan antrean diterapkan pada isi terbarunya: petugas bisa menyimpan selagi unggahan berjalan.
  let q = await repo.updateQueue((cur) => {
    const pulih = recoverExpiredLeases(cur, clock())
    return opts.ignoreBackoff ? releaseBackoff(pulih, clock()) : pulih
  })
  const maxBatches = opts.maxBatches ?? 200
  while (report.batches < maxBatches) {
    const now = clock()
    const payloads = await buildPayloads(repo, q, sha256)
    let batch: OutboxEntry[] = []
    q = await repo.updateQueue((cur) => {
      const taken = takeBatch(cur, now, (e) => payloads.get(e.opId) ?? null)
      batch = taken.batch
      return taken.queue
    })
    if (batch.length === 0) break
    report.batches++
    report.sent += batch.length
    const ids = batch.map((b) => b.opId)
    const res = await transport.sendBatch(deviceId, batch.map((b) => b.payload!))
    const after = clock()
    if (res.kind === 'ok') {
      q = await repo.updateQueue((cur) => applyResults(cur, ids, res.results, after))
      const c = await applyToEncounters(repo, batch, res.results, after)
      report.applied += c.applied; report.conflicts += c.conflicts; report.rejected += c.rejected
      continue
    }
    if (res.kind === 'http' && res.status === 403 && res.error === 'device_revoked') {
      await repo.vault.wipe()
      return { ...report, outcome: 'device_revoked_wiped' }
    }
    const reason = res.kind === 'timeout' ? 'timeout' : res.kind === 'network' ? 'offline' : res.status === 413 ? 'too_large' : 'server_error'
    q = await repo.updateQueue((cur) => failBatch(cur, ids, after, reason))
    if (reason === 'too_large' || (reason === 'timeout' && q.batchSize > 1)) continue
    report.outcome = res.kind === 'http' && res.status === 401 ? 'needs_login' : reason === 'server_error' ? 'server_error' : 'offline'
    break
  }
  await repo.updateQueue((cur) => pruneDone(cur, clock()))
  await repo.saveDevice({ ...ws.device, lastSyncAt: clock() })
  return report
}

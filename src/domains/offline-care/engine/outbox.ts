// Antrean keluar (outbox) sinkron offline — mesin status MURNI. Waktu disuntikkan (now: ISO string).
//
// Jaminan yang diuji (scripts/uji/offline-care-*.mts):
// - Bisa dilanjutkan: status disimpan setelah setiap langkah; entri 'inflight' yang lease-nya habis
//   (perangkat mati di tengah unggahan) kembali dikirim dengan isi yang SAMA (opId sama -> server idempoten).
// - Satu entitas, satu operasi di jalan: revisi baru menunggu yang lama selesai, supaya dasar sinkronnya benar.
// - Revisi lokal yang belum pernah dikirim digabung: hanya revisi terbaru yang dikirim.
// - Bandwidth buruk: ukuran batch mengecil saat timeout/413 dan membesar perlahan saat lancar.
// - Mundur bertahap deterministik (tanpa Math.random) agar tidak membanjiri server saat sinyal kembali.
import type { OutboxEntry, OutboxKind, OutboxQueue, ServerOpResult } from '../model/types.ts'

export const MAX_BATCH = 25
export const MIN_BATCH = 1
export const LEASE_MS = 2 * 60_000
const BACKOFF_BASE_MS = 5_000
const BACKOFF_MAX_MS = 30 * 60_000

export function emptyQueue(): OutboxQueue { return { entries: [], batchSize: 10 } }

const ms = (iso: string) => Date.parse(iso)
const plus = (iso: string, delta: number) => new Date(ms(iso) + delta).toISOString()

function hashKecil(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** Jeda percobaan ke-n: eksponensial dengan jitter deterministik dari opId (±20 %). */
export function backoffMs(attempts: number, opId: string): number {
  const dasar = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1))
  const jitter = ((hashKecil(opId) % 41) - 20) / 100
  return Math.round(dasar * (1 + jitter))
}

export function opIdFor(deviceId: string, kind: OutboxKind, entityId: string, revision: number): string {
  return `${deviceId}:${kind === 'patient.register' ? 'pt' : 'enc'}:${entityId}:${revision}`
}

/** Tambah operasi untuk revisi baru suatu entitas. Revisi lama yang belum dikirim diganti. */
export function enqueue(q: OutboxQueue, input: { opId: string; kind: OutboxKind; entityId: string; revision: number }, now: string): OutboxQueue {
  const entries = q.entries.filter((e) => !(e.entityId === input.entityId && e.kind === input.kind && e.state === 'pending' && !e.payload && e.revision < input.revision))
  if (entries.some((e) => e.opId === input.opId)) return { ...q, entries }
  // Revisi baru menggantikan konflik/penolakan lama: manusia sudah menyunting ulang.
  const tanpaLama = entries.filter((e) => !(e.entityId === input.entityId && e.kind === input.kind && (e.state === 'conflict' || e.state === 'rejected')))
  return { ...q, entries: [...tanpaLama, { ...input, state: 'pending', attempts: 0, nextAttemptAt: now }] }
}

/** Kembalikan entri 'inflight' yang lease-nya habis (mis. perangkat restart) ke 'pending' dengan isi beku. */
export function recoverExpiredLeases(q: OutboxQueue, now: string): OutboxQueue {
  return {
    ...q,
    entries: q.entries.map((e) => (e.state === 'inflight' && e.leaseUntil && ms(e.leaseUntil) <= ms(now) ? { ...e, state: 'pending', leaseUntil: undefined, nextAttemptAt: now } : e)),
  }
}

/**
 * Ambil batch berikutnya. `build` membekukan isi operasi pada pengiriman pertama; pengiriman ulang
 * memakai isi beku yang sama. Mengembalikan antrean baru (entri ditandai inflight) dan daftar operasi.
 */
export function takeBatch(
  q: OutboxQueue,
  now: string,
  build: (e: OutboxEntry) => Record<string, unknown> | null,
): { queue: OutboxQueue; batch: OutboxEntry[] } {
  const sibuk = new Set(q.entries.filter((e) => e.state === 'inflight').map((e) => `${e.kind}/${e.entityId}`))
  const dipilih = new Set<string>()
  const batch: OutboxEntry[] = []
  // Pasien harus terdaftar sebelum kunjungannya: urutkan registrasi dulu, lalu revisi terkecil.
  const urut = [...q.entries].sort((a, b) => (a.kind === b.kind ? a.revision - b.revision : a.kind === 'patient.register' ? -1 : 1))
  const pasienTertunda = new Set(q.entries.filter((e) => e.kind === 'patient.register' && e.state !== 'done').map((e) => e.entityId))
  const entries = q.entries.slice()
  for (const e of urut) {
    if (batch.length >= q.batchSize) break
    if (e.state !== 'pending' || ms(e.nextAttemptAt) > ms(now)) continue
    const kunci = `${e.kind}/${e.entityId}`
    if (sibuk.has(kunci) || dipilih.has(kunci)) continue
    const payload = e.payload ?? build(e)
    if (!payload) continue
    if (e.kind === 'encounter.upsert' && pasienTertunda.has(String(payload.patientId)) && !batch.some((b) => b.kind === 'patient.register' && b.entityId === payload.patientId)) continue
    const inflight: OutboxEntry = { ...e, payload, state: 'inflight', leaseUntil: plus(now, LEASE_MS) }
    entries[entries.findIndex((x) => x.opId === e.opId)] = inflight
    batch.push(inflight)
    dipilih.add(kunci)
  }
  return { queue: { ...q, entries }, batch }
}

/** Kegagalan transport (offline, timeout, 5xx): kembalikan batch ke pending dengan mundur bertahap. */
export function failBatch(q: OutboxQueue, opIds: string[], now: string, reason: 'offline' | 'timeout' | 'server_error' | 'too_large'): OutboxQueue {
  const set = new Set(opIds)
  const shrink = reason === 'timeout' || reason === 'too_large'
  return {
    batchSize: shrink ? Math.max(MIN_BATCH, Math.floor(q.batchSize / 2)) : q.batchSize,
    entries: q.entries.map((e) => {
      if (!set.has(e.opId) || e.state !== 'inflight') return e
      const attempts = e.attempts + 1
      // Batch terlalu besar bukan kesalahan operasinya: coba lagi segera dengan batch lebih kecil.
      const delay = reason === 'too_large' ? 0 : backoffMs(attempts, e.opId)
      return { ...e, state: 'pending', attempts, leaseUntil: undefined, lastError: reason, nextAttemptAt: plus(now, delay) }
    }),
  }
}

/** Petugas menekan Sinkronkan atau sinyal baru kembali: entri yang sedang menunggu jeda mundur boleh dicoba sekarang. */
export function releaseBackoff(q: OutboxQueue, now: string): OutboxQueue {
  return { ...q, entries: q.entries.map((e) => (e.state === 'pending' && ms(e.nextAttemptAt) > ms(now) ? { ...e, nextAttemptAt: now } : e)) }
}

/** Terapkan hasil per operasi dari server. Operasi tanpa hasil dianggap gagal sementara. */
export function applyResults(q: OutboxQueue, sent: string[], results: ServerOpResult[], now: string): OutboxQueue {
  const byId = new Map(results.map((r) => [r.opId, r]))
  const hilang = sent.filter((id) => !byId.has(id))
  let next: OutboxQueue = {
    batchSize: Math.min(MAX_BATCH, q.batchSize + 1),
    entries: q.entries.map((e) => {
      const r = byId.get(e.opId)
      if (!r || e.state !== 'inflight') return e
      if (r.status === 'applied' || r.status === 'unchanged') return { ...e, state: 'done', leaseUntil: undefined, completedAt: now, lastError: undefined }
      if (r.status === 'conflict') return { ...e, state: 'conflict', leaseUntil: undefined, lastError: r.reason, completedAt: now }
      if (r.status === 'rejected') return { ...e, state: 'rejected', leaseUntil: undefined, lastError: r.error, completedAt: now }
      return e
    }),
  }
  if (hilang.length) next = failBatch(next, hilang, now, 'server_error')
  return next
}

/** Buang entri selesai yang lebih tua dari `keepMs` agar penyimpanan perangkat murah tidak penuh. */
export function pruneDone(q: OutboxQueue, now: string, keepMs = 7 * 24 * 3600_000): OutboxQueue {
  return { ...q, entries: q.entries.filter((e) => !(e.state === 'done' && e.completedAt && ms(now) - ms(e.completedAt) > keepMs)) }
}

export interface OutboxSummary { pending: number; inflight: number; conflict: number; rejected: number; done: number; nextAttemptAt: string | null }
export function summarize(q: OutboxQueue): OutboxSummary {
  const s: OutboxSummary = { pending: 0, inflight: 0, conflict: 0, rejected: 0, done: 0, nextAttemptAt: null }
  for (const e of q.entries) {
    s[e.state]++
    if (e.state === 'pending' && (!s.nextAttemptAt || ms(e.nextAttemptAt) < ms(s.nextAttemptAt))) s.nextAttemptAt = e.nextAttemptAt
  }
  return s
}

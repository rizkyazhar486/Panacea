// Durable, multi-instance, idempotent reservation ledger for paid Deep AI Consultations.
//
// Invariants:
//   1. Atomic reserve BEFORE upstream AI generation: conditional `$gte` debit in
//      a MongoDB ACID transaction (`snapshot`/`majority`/`primary`) + debit ledger
//      row + `reserved` hold doc commit BEFORE `callAnthropic(...)` is invoked.
//   2. Idempotency: optional `Idempotency-Key` (header or body) uniquely binds
//      `(userId, idempotencyKey)` with a SHA-256 request fingerprint. Mismatched
//      replays fail with 409; settled replays return the stored report for the
//      exact same authenticated user with zero extra debit or AI spend.
//   3. At-most-once refund: only a conditional `reserved -> refunded` transition
//      credits `+price` with unique ref `${consultId}:refund`. Concurrent calls
//      or process restarts can never double-refund or double-charge.
//   4. Fail closed: never fall back from MongoDB/production to an ephemeral file.

import { createHash, randomUUID } from 'node:crypto'
import { KOLEKSI_IRISAN } from '../../irisanPenyimpanan.js'
import type { MongoLikeClient } from './mongoTransactionSettlement.js'

export const KOLEKSI_KONSULTASI_AI = 'reservasi_konsultasi_ai'
export const AI_CONSULT_IDEM_KEY_RE = /^[A-Za-z0-9_-]{8,96}$/

export type AiConsultHoldStatus = 'reserved' | 'settled' | 'refunded'

export interface AiConsultHoldRecord {
  id: string
  userId: string
  pricePnc: number
  idempotencyKey?: string
  fingerprint: string
  status: AiConsultHoldStatus
  resultText?: string
  reason?: string
  createdAt: string
  updatedAt: string
}

export interface AiConsultTxRecord {
  id: string
  userId: string
  type: 'purchase' | 'deposit'
  amountPnc: number
  note: string
  at: string
  ref: string
}

interface MongoLikeCollection {
  createIndex?(keys: Record<string, 1 | -1>, opts?: Record<string, unknown>): Promise<unknown>
  findOne(filter: Record<string, unknown>, opts?: Record<string, unknown>): Promise<Record<string, unknown> | null>
  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null>
  insertOne(doc: Record<string, unknown>, opts?: Record<string, unknown>): Promise<unknown>
}

export interface AiConsultMongoDb {
  collection(name: string): MongoLikeCollection
  createCollection?(name: string): Promise<unknown>
}

const TX_OPTS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
}

export const AI_CONSULT_COLLECTIONS = [
  KOLEKSI_IRISAN.wallets,
  KOLEKSI_IRISAN.txs,
  KOLEKSI_KONSULTASI_AI,
] as const

export function parseAiConsultIdempotencyKey(raw: unknown): { ok: true; key?: string } | { ok: false; error: 'invalid_idempotency_key' } {
  if (raw === undefined || raw === null || raw === '') return { ok: true }
  if (typeof raw !== 'string') return { ok: false, error: 'invalid_idempotency_key' }
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true }
  if (!AI_CONSULT_IDEM_KEY_RE.test(trimmed)) return { ok: false, error: 'invalid_idempotency_key' }
  return { ok: true, key: trimmed }
}

export function aiConsultFingerprint(system: string, messages: unknown, maxTokens: number, pricePnc: number): string {
  return createHash('sha256')
    .update(JSON.stringify([system, messages, maxTokens, pricePnc]))
    .digest('hex')
}

export async function ensureAiConsultCollections(db: AiConsultMongoDb): Promise<void> {
  if (db.createCollection) {
    for (const name of AI_CONSULT_COLLECTIONS) {
      try {
        await db.createCollection(name)
      } catch (err) {
        const e = err as { code?: unknown; codeName?: unknown } | null
        if (e?.code !== 48 && e?.codeName !== 'NamespaceExists') throw err
      }
    }
  }
  const col = db.collection(KOLEKSI_KONSULTASI_AI)
  if (col.createIndex) {
    await col.createIndex(
      { userId: 1, idempotencyKey: 1 },
      { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } }, name: 'uniq_ai_consult_user_idem' },
    )
    await col.createIndex({ status: 1, createdAt: -1 }, { name: 'idx_ai_consult_status' })
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  const e = err as { code?: unknown } | null
  return e?.code === 11000
}

function isTransactionsUnsupportedError(err: unknown): boolean {
  const e = err as { code?: unknown; codeName?: unknown; message?: unknown } | null
  if (e?.code === 20 || e?.codeName === 'IllegalOperation') return true
  const msg = typeof e?.message === 'string' ? e.message : ''
  return /replica set|transactions are not supported|mongos/i.test(msg)
}

class InsufficientBalanceAbort extends Error {
  constructor(readonly balance: number) {
    super('insufficient_balance')
  }
}

class HoldConflictAbort extends Error {
  constructor() {
    super('hold_conflict')
  }
}

function toHoldRecord(doc: Record<string, unknown>): AiConsultHoldRecord {
  return {
    id: String(doc.id ?? doc._id),
    userId: String(doc.userId),
    pricePnc: Number(doc.pricePnc),
    ...(typeof doc.idempotencyKey === 'string' ? { idempotencyKey: doc.idempotencyKey } : {}),
    fingerprint: String(doc.fingerprint),
    status: doc.status as AiConsultHoldStatus,
    ...(typeof doc.resultText === 'string' ? { resultText: doc.resultText } : {}),
    ...(typeof doc.reason === 'string' ? { reason: doc.reason } : {}),
    createdAt: String(doc.createdAt),
    updatedAt: String(doc.updatedAt),
  }
}

export type ReserveAiConsultResult =
  | { kind: 'reserved'; record: AiConsultHoldRecord; balance: number; tx?: AiConsultTxRecord }
  | { kind: 'replay'; record: AiConsultHoldRecord; balance: number }
  | { kind: 'error'; status: 400 | 402 | 409 | 503; error: string; balance?: number; consultId?: string }

export interface ReserveAiConsultInput {
  userId: string
  pricePnc: number
  fingerprint: string
  idempotencyKey?: string
  now?: Date
}

function resolveExistingHold(existing: AiConsultHoldRecord, fingerprint: string, currentBalance: number): ReserveAiConsultResult {
  if (existing.fingerprint !== fingerprint) {
    return { kind: 'error', status: 409, error: 'idempotency_key_conflict', consultId: existing.id }
  }
  if (existing.status === 'reserved') {
    return { kind: 'error', status: 409, error: 'consult_in_progress', consultId: existing.id }
  }
  if (existing.status === 'refunded') {
    return { kind: 'error', status: 409, error: 'consult_already_refunded', consultId: existing.id, balance: currentBalance }
  }
  return { kind: 'replay', record: existing, balance: currentBalance }
}

export async function reserveAiConsultMongo(
  client: MongoLikeClient,
  db: AiConsultMongoDb,
  input: ReserveAiConsultInput,
): Promise<ReserveAiConsultResult> {
  const now = input.now ?? new Date()
  const at = now.toISOString()
  const urutan = -now.getTime()
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const holds = db.collection(KOLEKSI_KONSULTASI_AI)

  const session = client.startSession()
  try {
    let out: ReserveAiConsultResult | null = null
    await session.withTransaction(async () => {
      if (input.idempotencyKey) {
        const existingDoc = await holds.findOne({ userId: input.userId, idempotencyKey: input.idempotencyKey }, { session })
        if (existingDoc) {
          const wDoc = await wallets.findOne({ _id: input.userId }, { session })
          const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
          out = resolveExistingHold(toHoldRecord(existingDoc), input.fingerprint, bal)
          return
        }
      }

      const wDoc = await wallets.findOne({ _id: input.userId }, { session })
      const currentBal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
      let nextBal = currentBal
      let tx: AiConsultTxRecord | undefined
      const consultId = `aic-${randomUUID()}`

      if (input.pricePnc > 0) {
        if (currentBal < input.pricePnc) {
          throw new InsufficientBalanceAbort(currentBal)
        }
        const debited = await wallets.findOneAndUpdate(
          { _id: input.userId, saldo: { $gte: input.pricePnc } },
          { $inc: { saldo: -input.pricePnc } },
          { session, returnDocument: 'after' },
        )
        if (!debited || typeof debited.saldo !== 'number') {
          throw new InsufficientBalanceAbort(currentBal)
        }
        nextBal = debited.saldo
        const txId = randomUUID()
        tx = {
          id: txId,
          userId: input.userId,
          type: 'purchase',
          amountPnc: -input.pricePnc,
          note: 'Konsultasi AI Mendalam (reservasi)',
          at,
          ref: consultId,
        }
        await txs.insertOne({ _id: txId, urutan, ...tx }, { session })
      }

      const record: AiConsultHoldRecord = {
        id: consultId,
        userId: input.userId,
        pricePnc: input.pricePnc,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        fingerprint: input.fingerprint,
        status: 'reserved',
        createdAt: at,
        updatedAt: at,
      }
      await holds.insertOne({ _id: consultId, urutan, ...record }, { session })
      out = { kind: 'reserved', record, balance: nextBal, tx }
    }, TX_OPTS)

    return out ?? { kind: 'error', status: 503, error: 'ai_consult_commit_failed' }
  } catch (err) {
    if (err instanceof InsufficientBalanceAbort) {
      return { kind: 'error', status: 402, error: 'insufficient_balance', balance: err.balance }
    }
    if (isDuplicateKeyError(err) && input.idempotencyKey) {
      const existingDoc = await holds.findOne({ userId: input.userId, idempotencyKey: input.idempotencyKey })
      if (existingDoc) {
        const wDoc = await wallets.findOne({ _id: input.userId })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        return resolveExistingHold(toHoldRecord(existingDoc), input.fingerprint, bal)
      }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { kind: 'error', status: 503, error: 'atomic_ai_consult_storage_required' }
    }
    return { kind: 'error', status: 503, error: 'ai_consult_commit_failed' }
  } finally {
    await session.endSession()
  }
}

export type FinalizeAiConsultResult =
  | { kind: 'ok'; record: AiConsultHoldRecord; balance: number; refundTx?: AiConsultTxRecord }
  | { kind: 'conflict'; record: AiConsultHoldRecord; balance: number }
  | { kind: 'not_found' }
  | { kind: 'error'; status: 503; error: string }

export interface FinalizeAiConsultInput {
  consultId: string
  targetStatus: 'settled' | 'refunded'
  resultText?: string
  reason?: string
  now?: Date
}

export async function finalizeAiConsultMongo(
  client: MongoLikeClient,
  db: AiConsultMongoDb,
  input: FinalizeAiConsultInput,
): Promise<FinalizeAiConsultResult> {
  const now = input.now ?? new Date()
  const at = now.toISOString()
  const urutan = -now.getTime()
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const holds = db.collection(KOLEKSI_KONSULTASI_AI)

  const session = client.startSession()
  try {
    let out: FinalizeAiConsultResult | null = null
    await session.withTransaction(async () => {
      const existingDoc = await holds.findOne({ _id: input.consultId }, { session })
      if (!existingDoc) {
        out = { kind: 'not_found' }
        return
      }
      const existing = toHoldRecord(existingDoc)
      if (existing.status !== 'reserved') {
        const wDoc = await wallets.findOne({ _id: existing.userId }, { session })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        out = { kind: 'conflict', record: existing, balance: bal }
        return
      }

      const patch: Record<string, unknown> = { status: input.targetStatus, updatedAt: at }
      if (input.targetStatus === 'settled' && typeof input.resultText === 'string') {
        patch.resultText = input.resultText.slice(0, 65_536)
      }
      if (input.reason) patch.reason = input.reason

      const updatedDoc = await holds.findOneAndUpdate(
        { _id: input.consultId, status: 'reserved' },
        { $set: patch },
        { session, returnDocument: 'after' },
      )
      if (!updatedDoc) throw new HoldConflictAbort()

      let nextBal: number
      let refundTx: AiConsultTxRecord | undefined
      if (input.targetStatus === 'refunded' && existing.pricePnc > 0) {
        const refundRef = `${input.consultId}:refund`
        if (await txs.findOne({ ref: refundRef }, { session })) {
          throw new HoldConflictAbort()
        }
        const credited = await wallets.findOneAndUpdate(
          { _id: existing.userId },
          { $inc: { saldo: existing.pricePnc } },
          { session, upsert: true, returnDocument: 'after' },
        )
        nextBal = typeof credited?.saldo === 'number' ? credited.saldo : existing.pricePnc
        const refundId = randomUUID()
        refundTx = {
          id: refundId,
          userId: existing.userId,
          type: 'deposit',
          amountPnc: existing.pricePnc,
          note: `Pengembalian reservasi Konsultasi AI (${input.reason || 'gagal'})`,
          at,
          ref: refundRef,
        }
        await txs.insertOne({ _id: refundId, urutan, ...refundTx }, { session })
      } else {
        const wDoc = await wallets.findOne({ _id: existing.userId }, { session })
        nextBal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
      }

      out = { kind: 'ok', record: toHoldRecord(updatedDoc), balance: nextBal, refundTx }
    }, TX_OPTS)

    return out ?? { kind: 'error', status: 503, error: 'ai_consult_finalize_failed' }
  } catch (err) {
    if (err instanceof HoldConflictAbort) {
      const existingDoc = await holds.findOne({ _id: input.consultId })
      if (existingDoc) {
        const existing = toHoldRecord(existingDoc)
        const wDoc = await wallets.findOne({ _id: existing.userId })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        return { kind: 'conflict', record: existing, balance: bal }
      }
      return { kind: 'not_found' }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { kind: 'error', status: 503, error: 'atomic_ai_consult_storage_required' }
    }
    return { kind: 'error', status: 503, error: 'ai_consult_finalize_failed' }
  } finally {
    await session.endSession()
  }
}

// Durable, multi-instance, crash-safe PNC withdrawal state machine.
//
// Invariants:
//   1. Reserve BEFORE external payout: balance debit (`$gte` conditional in
//      MongoDB ACID tx) + debit ledger row + `reserved` withdrawal document
//      commit atomically BEFORE `disburse(...)` is ever invoked.
//   2. Idempotency: optional `Idempotency-Key` (header or body) binds
//      `(userId, idempotencyKey)` uniquely. Same key + different request
//      fingerprint fails with 409. Same key + same fingerprint replays the
//      recorded outcome without double-debiting or re-disbursing.
//   3. Ambiguous external outcomes NEVER auto-refund: timeout, network drop,
//      408/429/5xx, missing reference_no, or post-create failures transition
//      durably to `pending_reconciliation` with funds STILL reserved.
//   4. Refunds execute AT MOST ONCE: only a definite provider rejection
//      (`definiteFailure === true`) or explicit owner reconciliation
//      (`confirm_failed_refund` with non-empty reason) transitions conditionally
//      from `reserved | pending_reconciliation` -> `failed_refunded` and credits
//      `+amountPnc` with unique ref `${withdrawalId}:refund`.
//   5. Fail closed: never fall back from MongoDB/production to an ephemeral file.

import { createHash, randomUUID } from 'node:crypto'
import { KOLEKSI_IRISAN } from '../../irisanPenyimpanan.js'
import type { MongoLikeClient } from './mongoTransactionSettlement.js'

export const KOLEKSI_PENARIKAN = 'penarikan_dana'

export type WithdrawalStatus =
  | 'reserved'
  | 'manual'
  | 'queued'
  | 'processed'
  | 'pending_reconciliation'
  | 'failed_refunded'

export interface WithdrawalRecord {
  id: string
  userId: string
  userEmail: string
  amountPnc: number
  amountIdr: number
  bank: string
  accountNumber: string
  accountHolder: string
  idempotencyKey?: string
  fingerprint: string
  status: WithdrawalStatus
  referenceNo?: string
  detail?: string
  reason?: string
  reconciledBy?: string
  reconciledAt?: string
  createdAt: string
  updatedAt: string
}

export interface WithdrawalTxRecord {
  id: string
  userId: string
  type: 'withdraw' | 'deposit'
  amountPnc: number
  note: string
  at: string
  ref: string
}

export interface WithdrawalAuditRecord {
  id: string
  userId: string
  userEmail: string
  action: string
  target: string
  at: string
}

interface MongoLikeCollection {
  createIndex?(keys: Record<string, 1 | -1>, opts?: Record<string, unknown>): Promise<unknown>
  find(filter: Record<string, unknown>, opts?: Record<string, unknown>): {
    sort(spec: Record<string, 1 | -1>): {
      limit(n: number): { toArray(): Promise<Record<string, unknown>[]> }
    }
  }
  findOne(filter: Record<string, unknown>, opts?: Record<string, unknown>): Promise<Record<string, unknown> | null>
  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null>
  insertOne(doc: Record<string, unknown>, opts?: Record<string, unknown>): Promise<unknown>
}

export interface WithdrawalMongoDb {
  collection(name: string): MongoLikeCollection
  createCollection?(name: string): Promise<unknown>
}

const TX_OPTS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
}

export const WITHDRAWAL_COLLECTIONS = [
  KOLEKSI_IRISAN.wallets,
  KOLEKSI_IRISAN.txs,
  KOLEKSI_IRISAN.audit,
  KOLEKSI_PENARIKAN,
] as const

export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,96}$/

export function parseIdempotencyKey(raw: unknown): { ok: true; key?: string } | { ok: false; error: 'invalid_idempotency_key' } {
  if (raw === undefined || raw === null || raw === '') return { ok: true }
  if (typeof raw !== 'string') return { ok: false, error: 'invalid_idempotency_key' }
  const trimmed = raw.trim()
  if (trimmed === '') return { ok: true }
  if (!IDEMPOTENCY_KEY_RE.test(trimmed)) return { ok: false, error: 'invalid_idempotency_key' }
  return { ok: true, key: trimmed }
}

export function withdrawalFingerprint(args: {
  amountPnc: number
  bank: string
  accountNumber: string
  accountHolder: string
}): string {
  return createHash('sha256')
    .update(JSON.stringify([
      args.amountPnc,
      args.bank.trim().toLowerCase(),
      args.accountNumber.replace(/\s+/g, ''),
      args.accountHolder.trim().toLowerCase(),
    ]))
    .digest('hex')
}

export async function ensureWithdrawalCollections(db: WithdrawalMongoDb): Promise<void> {
  if (db.createCollection) {
    for (const name of WITHDRAWAL_COLLECTIONS) {
      try {
        await db.createCollection(name)
      } catch (err) {
        const e = err as { code?: unknown; codeName?: unknown } | null
        if (e?.code !== 48 && e?.codeName !== 'NamespaceExists') throw err
      }
    }
  }
  const col = db.collection(KOLEKSI_PENARIKAN)
  if (col.createIndex) {
    await col.createIndex(
      { userId: 1, idempotencyKey: 1 },
      { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } }, name: 'uniq_user_idempotency_key' },
    )
    await col.createIndex({ status: 1, createdAt: -1 }, { name: 'idx_status_created_at' })
  }
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  if (txs.createIndex) {
    await txs.createIndex(
      { ref: 1 },
      { unique: true, partialFilterExpression: { ref: { $type: 'string' } }, name: 'uniq_tx_ref' },
    ).catch(() => {
      // Existing legacy databases may already contain non-unique historical refs;
      // withdrawal state-transition conditions still enforce at-most-once refunds.
    })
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

class InsufficientFundsAbort extends Error {
  constructor(readonly balance: number) {
    super('insufficient_funds')
  }
}

class TransitionConflictAbort extends Error {
  constructor(readonly currentStatus?: string) {
    super('transition_conflict')
  }
}

function toWithdrawalRecord(doc: Record<string, unknown>): WithdrawalRecord {
  return {
    id: String(doc.id ?? doc._id),
    userId: String(doc.userId),
    userEmail: String(doc.userEmail),
    amountPnc: Number(doc.amountPnc),
    amountIdr: Number(doc.amountIdr),
    bank: String(doc.bank),
    accountNumber: String(doc.accountNumber),
    accountHolder: String(doc.accountHolder),
    ...(typeof doc.idempotencyKey === 'string' ? { idempotencyKey: doc.idempotencyKey } : {}),
    fingerprint: String(doc.fingerprint),
    status: doc.status as WithdrawalStatus,
    ...(typeof doc.referenceNo === 'string' ? { referenceNo: doc.referenceNo } : {}),
    ...(typeof doc.detail === 'string' ? { detail: doc.detail } : {}),
    ...(typeof doc.reason === 'string' ? { reason: doc.reason } : {}),
    ...(typeof doc.reconciledBy === 'string' ? { reconciledBy: doc.reconciledBy } : {}),
    ...(typeof doc.reconciledAt === 'string' ? { reconciledAt: doc.reconciledAt } : {}),
    createdAt: String(doc.createdAt),
    updatedAt: String(doc.updatedAt),
  }
}

export type ReserveWithdrawalResult =
  | {
      kind: 'reserved'
      record: WithdrawalRecord
      balance: number
      tx: WithdrawalTxRecord
    }
  | {
      kind: 'replay'
      record: WithdrawalRecord
      balance: number
    }
  | {
      kind: 'error'
      status: 400 | 409 | 503
      error: string
      balance?: number
      withdrawalId?: string
      withdrawalStatus?: WithdrawalStatus
    }

export interface ReserveWithdrawalInput {
  user: { id: string; email: string }
  amountPnc: number
  amountIdr: number
  bank: string
  accountNumber: string
  accountHolder: string
  idempotencyKey?: string
  now?: Date
}

function resolveExistingRecord(existing: WithdrawalRecord, fingerprint: string, currentBalance: number): ReserveWithdrawalResult {
  if (existing.fingerprint !== fingerprint) {
    return { kind: 'error', status: 409, error: 'idempotency_key_conflict', withdrawalId: existing.id, withdrawalStatus: existing.status }
  }
  if (existing.status === 'reserved') {
    return { kind: 'error', status: 409, error: 'withdrawal_in_progress', withdrawalId: existing.id, withdrawalStatus: existing.status }
  }
  return { kind: 'replay', record: existing, balance: currentBalance }
}

export async function reserveWithdrawalMongo(
  client: MongoLikeClient,
  db: WithdrawalMongoDb,
  input: ReserveWithdrawalInput,
): Promise<ReserveWithdrawalResult> {
  const now = input.now ?? new Date()
  const at = now.toISOString()
  const urutan = -now.getTime()
  const fingerprint = withdrawalFingerprint(input)
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const withdrawals = db.collection(KOLEKSI_PENARIKAN)

  const session = client.startSession()
  try {
    let out: ReserveWithdrawalResult | null = null
    await session.withTransaction(async () => {
      if (input.idempotencyKey) {
        const existingDoc = await withdrawals.findOne(
          { userId: input.user.id, idempotencyKey: input.idempotencyKey },
          { session },
        )
        if (existingDoc) {
          const wDoc = await wallets.findOne({ _id: input.user.id }, { session })
          const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
          out = resolveExistingRecord(toWithdrawalRecord(existingDoc), fingerprint, bal)
          return
        }
      }

      const walletDoc = await wallets.findOne({ _id: input.user.id }, { session })
      const currentBal = typeof walletDoc?.saldo === 'number' && Number.isFinite(walletDoc.saldo) ? walletDoc.saldo : 0
      if (currentBal < input.amountPnc) {
        throw new InsufficientFundsAbort(currentBal)
      }

      const debited = await wallets.findOneAndUpdate(
        { _id: input.user.id, saldo: { $gte: input.amountPnc } },
        { $inc: { saldo: -input.amountPnc } },
        { session, returnDocument: 'after' },
      )
      if (!debited || typeof debited.saldo !== 'number') {
        throw new InsufficientFundsAbort(currentBal)
      }

      const withdrawalId = `wd-${randomUUID()}`
      const record: WithdrawalRecord = {
        id: withdrawalId,
        userId: input.user.id,
        userEmail: input.user.email,
        amountPnc: input.amountPnc,
        amountIdr: input.amountIdr,
        bank: input.bank,
        accountNumber: input.accountNumber,
        accountHolder: input.accountHolder,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        fingerprint,
        status: 'reserved',
        createdAt: at,
        updatedAt: at,
      }
      const txId = randomUUID()
      const tx: WithdrawalTxRecord = {
        id: txId,
        userId: input.user.id,
        type: 'withdraw',
        amountPnc: -input.amountPnc,
        note: `Tarik Rp${input.amountIdr.toLocaleString('id-ID')} ke ${input.bank} ${input.accountNumber} a.n. ${input.accountHolder} (reservasi)`,
        at,
        ref: withdrawalId,
      }

      await withdrawals.insertOne({ _id: withdrawalId, urutan, ...record }, { session })
      await txs.insertOne({ _id: txId, urutan, ...tx }, { session })
      out = { kind: 'reserved', record, balance: debited.saldo, tx }
    }, TX_OPTS)

    return out ?? { kind: 'error', status: 503, error: 'withdrawal_commit_failed' }
  } catch (err) {
    if (err instanceof InsufficientFundsAbort) {
      return { kind: 'error', status: 400, error: 'insufficient_funds', balance: err.balance }
    }
    if (isDuplicateKeyError(err) && input.idempotencyKey) {
      const existingDoc = await withdrawals.findOne({ userId: input.user.id, idempotencyKey: input.idempotencyKey })
      if (existingDoc) {
        const wDoc = await wallets.findOne({ _id: input.user.id })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        return resolveExistingRecord(toWithdrawalRecord(existingDoc), fingerprint, bal)
      }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { kind: 'error', status: 503, error: 'atomic_withdrawal_storage_required' }
    }
    return { kind: 'error', status: 503, error: 'withdrawal_commit_failed' }
  } finally {
    await session.endSession()
  }
}

export type FinalizeWithdrawalResult =
  | {
      kind: 'ok'
      record: WithdrawalRecord
      balance: number
      refundTx?: WithdrawalTxRecord
      audit?: WithdrawalAuditRecord
    }
  | {
      kind: 'not_found'
    }
  | {
      kind: 'conflict'
      record: WithdrawalRecord
      balance: number
    }
  | {
      kind: 'error'
      status: 503
      error: string
    }

export interface FinalizeWithdrawalInput {
  withdrawalId: string
  actor: { id: string; email: string }
  targetStatus: Exclude<WithdrawalStatus, 'reserved'>
  referenceNo?: string
  detail?: string
  reason?: string
  reconciledBy?: string
  allowedFrom?: WithdrawalStatus[]
  auditAction: string
  auditTarget: string
  now?: Date
}

export async function finalizeWithdrawalMongo(
  client: MongoLikeClient,
  db: WithdrawalMongoDb,
  input: FinalizeWithdrawalInput,
): Promise<FinalizeWithdrawalResult> {
  const now = input.now ?? new Date()
  const at = now.toISOString()
  const urutan = -now.getTime()
  const allowedFrom = input.allowedFrom ?? ['reserved']
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const auditCol = db.collection(KOLEKSI_IRISAN.audit)
  const withdrawals = db.collection(KOLEKSI_PENARIKAN)

  const session = client.startSession()
  try {
    let out: FinalizeWithdrawalResult | null = null
    await session.withTransaction(async () => {
      const existingDoc = await withdrawals.findOne({ _id: input.withdrawalId }, { session })
      if (!existingDoc) {
        out = { kind: 'not_found' }
        return
      }
      const existing = toWithdrawalRecord(existingDoc)
      if (!allowedFrom.includes(existing.status)) {
        const wDoc = await wallets.findOne({ _id: existing.userId }, { session })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        out = { kind: 'conflict', record: existing, balance: bal }
        return
      }

      const patch: Record<string, unknown> = {
        status: input.targetStatus,
        updatedAt: at,
      }
      if (input.referenceNo !== undefined) patch.referenceNo = input.referenceNo
      if (input.detail !== undefined) patch.detail = input.detail
      if (input.reason !== undefined) patch.reason = input.reason
      if (input.reconciledBy !== undefined) {
        patch.reconciledBy = input.reconciledBy
        patch.reconciledAt = at
      }

      const updatedDoc = await withdrawals.findOneAndUpdate(
        { _id: input.withdrawalId, status: { $in: allowedFrom } },
        { $set: patch },
        { session, returnDocument: 'after' },
      )
      if (!updatedDoc) {
        throw new TransitionConflictAbort(existing.status)
      }

      let refundTx: WithdrawalTxRecord | undefined
      let nextBalance: number
      if (input.targetStatus === 'failed_refunded') {
        const refundRef = `${input.withdrawalId}:refund`
        const priorRefund = await txs.findOne({ ref: refundRef }, { session })
        if (priorRefund) {
          throw new TransitionConflictAbort('already_refunded')
        }
        const credited = await wallets.findOneAndUpdate(
          { _id: existing.userId },
          { $inc: { saldo: existing.amountPnc } },
          { session, upsert: true, returnDocument: 'after' },
        )
        nextBalance = typeof credited?.saldo === 'number' ? credited.saldo : existing.amountPnc
        const refundId = randomUUID()
        refundTx = {
          id: refundId,
          userId: existing.userId,
          type: 'deposit',
          amountPnc: existing.amountPnc,
          note: `Pengembalian reservasi penarikan Rp${existing.amountIdr.toLocaleString('id-ID')} (${input.reason || 'dibatalkan'})`,
          at,
          ref: refundRef,
        }
        await txs.insertOne({ _id: refundId, urutan, ...refundTx }, { session })
      } else {
        const wDoc = await wallets.findOne({ _id: existing.userId }, { session })
        nextBalance = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
      }

      const auditId = randomUUID()
      const audit: WithdrawalAuditRecord = {
        id: auditId,
        userId: input.actor.id,
        userEmail: input.actor.email,
        action: input.auditAction,
        target: input.auditTarget,
        at,
      }
      await auditCol.insertOne({ _id: auditId, urutan, ...audit }, { session })

      out = { kind: 'ok', record: toWithdrawalRecord(updatedDoc), balance: nextBalance, refundTx, audit }
    }, TX_OPTS)

    return out ?? { kind: 'error', status: 503, error: 'withdrawal_finalize_failed' }
  } catch (err) {
    if (err instanceof TransitionConflictAbort) {
      const existingDoc = await withdrawals.findOne({ _id: input.withdrawalId })
      if (existingDoc) {
        const existing = toWithdrawalRecord(existingDoc)
        const wDoc = await wallets.findOne({ _id: existing.userId })
        const bal = typeof wDoc?.saldo === 'number' && Number.isFinite(wDoc.saldo) ? wDoc.saldo : 0
        return { kind: 'conflict', record: existing, balance: bal }
      }
      return { kind: 'not_found' }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { kind: 'error', status: 503, error: 'atomic_withdrawal_storage_required' }
    }
    return { kind: 'error', status: 503, error: 'withdrawal_finalize_failed' }
  } finally {
    await session.endSession()
  }
}

export async function listWithdrawalsMongo(
  db: WithdrawalMongoDb,
  statusFilter?: string,
  limit = 100,
): Promise<WithdrawalRecord[]> {
  const filter: Record<string, unknown> = statusFilter ? { status: statusFilter } : {}
  const docs = await db.collection(KOLEKSI_PENARIKAN).find(filter).sort({ createdAt: -1 }).limit(Math.min(Math.max(1, limit), 500)).toArray()
  return docs.map(toWithdrawalRecord)
}

export async function readBalanceMongo(db: WithdrawalMongoDb, userId: string): Promise<number> {
  const doc = await db.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId })
  return typeof doc?.saldo === 'number' && Number.isFinite(doc.saldo) ? doc.saldo : 0
}

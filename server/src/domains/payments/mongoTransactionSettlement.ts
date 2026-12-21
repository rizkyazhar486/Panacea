// Durable, multi-writer MongoDB ACID subscription settlement.
//
// Why this module exists separately from store.ts:
//   `store.ts:settleSubscription` only permits the single-writer isolated-file
//   fixture and returns 503 whenever MongoDB is active, because store.ts's
//   debounced snapshot queue writes collections separately and cannot provide
//   cross-collection atomicity.
//
// This adapter executes all five writes inside a single MongoDB replica-set
// transaction (`snapshot` read concern, `majority` write concern, `primary`
// read preference) against the canonical `KOLEKSI_IRISAN` collections plus
// `struk_langganan` (unique `_id = JSON.stringify([userId, purchaseId])`):
//   1. dompet (conditional atomic `$gte` balance debit)
//   2. pengaturan (server-owned subscription expiry update)
//   3. transaksi (immutable purchase debit ledger entry)
//   4. jejak_audit (purchase audit entry)
//   5. struk_langganan (exactly-once idempotency receipt)
//
// SAFETY GATE:
//   Remains strictly disabled (HTTP 503) unless the caller passes
//   `enabled: true` (intended to be wired from `PNC_MONGO_SALES_ENABLED === '1'`
//   only after independent security/finance review and staging verification).
//   Standalone MongoDB (no replica set) fails closed with HTTP 503 — never
//   falling back to non-atomic writes.

import { randomUUID } from 'node:crypto'
import { KOLEKSI_IRISAN } from '../../irisanPenyimpanan.js'
import { decidePurchase, entitlementsFrom, type PlanId } from './subscriptions.js'

export const KOLEKSI_STRUK_LANGGANAN = 'struk_langganan'

export interface MongoSettlementUser {
  id: string
  email: string
}

export interface MongoSettlementReceipt {
  ok: true
  plan: PlanId
  purchaseId: string
  expires: string
  plus: { active: boolean; expires: string | null }
  pro: { active: boolean; expires: string | null; lifetime: boolean }
  tier: 'free' | 'plus' | 'pro'
  balance: number
}

export interface MongoCommittedDelta {
  balance: number
  settingKey: 'longevitySubExpires' | 'chronicSubExpires'
  expires: string
  tx: {
    id: string
    userId: string
    type: 'purchase'
    amountPnc: number
    note: string
    at: string
    ref: string
  }
  audit: {
    id: string
    userId: string
    userEmail: string
    action: string
    target: string
    at: string
  }
}

export interface MongoSettlementResult {
  status: number
  body: MongoSettlementReceipt | Record<string, unknown>
  /** Present only on a newly committed transaction (never serialized over HTTP). */
  committed?: MongoCommittedDelta
}

interface MongoLikeDb {
  collection(name: string): MongoLikeCollection
  createCollection?(name: string): Promise<unknown>
}

export const SETTLEMENT_COLLECTIONS = [
  KOLEKSI_IRISAN.wallets,
  KOLEKSI_IRISAN.settings,
  KOLEKSI_IRISAN.txs,
  KOLEKSI_IRISAN.audit,
  KOLEKSI_STRUK_LANGGANAN,
] as const

/** Pre-create collections before the first snapshot transaction (ignores NamespaceExists code 48). */
export async function ensureSettlementCollections(db: MongoLikeDb): Promise<void> {
  if (!db.createCollection) return
  for (const name of SETTLEMENT_COLLECTIONS) {
    try {
      await db.createCollection(name)
    } catch (err) {
      const e = err as { code?: unknown; codeName?: unknown } | null
      if (e?.code !== 48 && e?.codeName !== 'NamespaceExists') throw err
    }
  }
}

interface MongoLikeCollection {
  findOne(filter: Record<string, unknown>, opts?: Record<string, unknown>): Promise<Record<string, unknown> | null>
  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null>
  updateOne(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ): Promise<unknown>
  insertOne(doc: Record<string, unknown>, opts?: Record<string, unknown>): Promise<unknown>
}

interface MongoLikeSession {
  withTransaction<T>(fn: () => Promise<T>, opts?: Record<string, unknown>): Promise<T>
  endSession(): Promise<void>
}

export interface MongoLikeClient {
  startSession(): MongoLikeSession
}

export interface SettleSubscriptionMongoOptions {
  client: MongoLikeClient
  db: MongoLikeDb
  user: MongoSettlementUser
  plan: unknown
  purchaseId: unknown
  tokenToIdr: number
  /** Must be explicitly true; callers gate on PNC_MONGO_SALES_ENABLED === '1'. */
  enabled: boolean
  now?: Date
  /** Optional fault-injection hook for replica-set rollback tests. */
  beforeCommit?: () => Promise<void> | void
}

const TX_OPTS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
}

class InsufficientBalanceAbort extends Error {
  constructor(readonly pricePnc: number, readonly balance: number) {
    super('insufficient_balance')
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

function toPublicReceipt(doc: Record<string, unknown>): MongoSettlementReceipt {
  return {
    ok: true,
    plan: doc.plan as PlanId,
    purchaseId: String(doc.purchaseId),
    expires: String(doc.expires),
    plus: doc.plus as { active: boolean; expires: string | null },
    pro: doc.pro as { active: boolean; expires: string | null; lifetime: boolean },
    tier: doc.tier as 'free' | 'plus' | 'pro',
    balance: Number(doc.balance),
  }
}

export async function settleSubscriptionMongo(
  opts: SettleSubscriptionMongoOptions,
): Promise<MongoSettlementResult> {
  if (!opts.enabled) {
    return { status: 503, body: { error: 'atomic_subscription_storage_required' } }
  }
  const { purchaseId, plan, user, tokenToIdr, client, db } = opts
  if (typeof purchaseId !== 'string' || !/^[A-Za-z0-9_-]{16,96}$/.test(purchaseId)) {
    return { status: 400, body: { error: 'invalid_purchase_id' } }
  }
  const now = opts.now ?? new Date()
  const receiptId = JSON.stringify([user.id, purchaseId])
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const settingsCol = db.collection(KOLEKSI_IRISAN.settings)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const audit = db.collection(KOLEKSI_IRISAN.audit)
  const receipts = db.collection(KOLEKSI_STRUK_LANGGANAN)

  const session = client.startSession()
  try {
    let outcome: MongoSettlementResult | null = null
    await session.withTransaction(async () => {
      const existing = await receipts.findOne({ _id: receiptId }, { session })
      if (existing) {
        outcome = existing.plan === plan
          ? { status: 200, body: toPublicReceipt(existing) }
          : { status: 409, body: { error: 'purchase_id_conflict' } }
        return
      }

      const walletDoc = await wallets.findOne({ _id: user.id }, { session })
      const currentBalance = typeof walletDoc?.saldo === 'number' && Number.isFinite(walletDoc.saldo)
        ? walletDoc.saldo
        : 0
      const settingsDoc = await settingsCol.findOne({ _id: user.id }, { session })
      const currentSettings = (settingsDoc?.nilai && typeof settingsDoc.nilai === 'object')
        ? settingsDoc.nilai as Record<string, unknown>
        : {}

      const decision = decidePurchase({
        plan,
        balancePnc: currentBalance,
        tokenToIdr,
        settings: currentSettings,
        now,
      })
      if (!decision.ok) {
        const { ok: _ok, status, ...body } = decision
        outcome = { status, body }
        return
      }

      const { pricePnc, newExpiry, plan: selected } = decision
      const debited = await wallets.findOneAndUpdate(
        { _id: user.id, saldo: { $gte: pricePnc } },
        { $inc: { saldo: -pricePnc } },
        { session, returnDocument: 'after' },
      )
      if (!debited || typeof debited.saldo !== 'number') {
        throw new InsufficientBalanceAbort(pricePnc, currentBalance)
      }
      const nextBalance = debited.saldo

      await settingsCol.updateOne(
        { _id: user.id },
        { $set: { [`nilai.${selected.settingKey}`]: newExpiry } },
        { session, upsert: true },
      )

      const at = now.toISOString()
      // Negative epoch ms matches irisanPenyimpanan.ts `urut()` ascending order
      // so newly committed entries load ahead of older rows (unshift order).
      const urutan = -now.getTime()
      const txId = randomUUID()
      const txRecord = {
        id: txId,
        userId: user.id,
        type: 'purchase' as const,
        amountPnc: -pricePnc,
        note: `Langganan ${selected.name} ${selected.days} hari (${pricePnc} PNC)`,
        at,
        ref: purchaseId,
      }
      await txs.insertOne({ _id: txId, urutan, ...txRecord }, { session })

      const auditId = randomUUID()
      const auditRecord = {
        id: auditId,
        userId: user.id,
        userEmail: user.email,
        action: 'subscription.purchase',
        target: `${selected.id} · ${pricePnc} PNC · ${newExpiry} · ${purchaseId}`,
        at,
      }
      await audit.insertOne({ _id: auditId, urutan, ...auditRecord }, { session })

      const nextSettings = { ...currentSettings, [selected.settingKey]: newExpiry }
      const publicReceipt: MongoSettlementReceipt = {
        ok: true,
        plan: selected.id,
        purchaseId,
        expires: newExpiry,
        ...entitlementsFrom(nextSettings, now),
        balance: nextBalance,
      }
      await receipts.insertOne({
        _id: receiptId,
        userId: user.id,
        at,
        ...publicReceipt,
      }, { session })

      if (opts.beforeCommit) await opts.beforeCommit()
      outcome = {
        status: 200,
        body: publicReceipt,
        committed: {
          balance: nextBalance,
          settingKey: selected.settingKey,
          expires: newExpiry,
          tx: txRecord,
          audit: auditRecord,
        },
      }
    }, TX_OPTS)

    return outcome ?? { status: 503, body: { error: 'subscription_commit_failed' } }
  } catch (err) {
    if (err instanceof InsufficientBalanceAbort) {
      return {
        status: 402,
        body: { error: 'insufficient_balance', pricePnc: err.pricePnc, balance: err.balance },
      }
    }
    if (isDuplicateKeyError(err)) {
      const committed = await receipts.findOne({ _id: receiptId })
      if (committed) {
        return committed.plan === plan
          ? { status: 200, body: toPublicReceipt(committed) }
          : { status: 409, body: { error: 'purchase_id_conflict' } }
      }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { status: 503, body: { error: 'atomic_subscription_storage_required' } }
    }
    return { status: 503, body: { error: 'subscription_commit_failed' } }
  } finally {
    await session.endSession()
  }
}

// Durable, multi-instance, idempotent Midtrans order settlement.
//
// Invariants:
//   1. Atomic state transition + fulfillment inside a single MongoDB ACID
//      replica-set transaction (`snapshot`/`majority`/`primary`):
//        - `pesanan` transitions conditionally (`status: { $ne: 'paid' }` -> 'paid')
//        - wallet credit (`$inc` + immutable `transaksi` with `ref: order.id`)
//          OR entitlement flag (`pengaturan`) commits in the EXACT same transaction.
//   2. Duplicate concurrent webhooks across multiple instances settle strictly
//      ONCE (`already_paid` returned on replay; caller suppresses duplicate emails/pushes).
//   3. Delayed `deny`/`cancel`/`expire` webhooks never downgrade an already-paid
//      order (`status: { $ne: 'paid' }` guard).
//   4. Fail closed (`503`) if MongoDB/production storage is unavailable so
//      Midtrans retries the webhook rather than losing a confirmed payment.

import { randomUUID } from 'node:crypto'
import { KOLEKSI_IRISAN } from '../../irisanPenyimpanan.js'
import { extendExpiry } from './subscriptions.js'
import type { MongoLikeClient } from './mongoTransactionSettlement.js'

export interface OrderLike {
  id: string
  userId: string
  amountPnc: number
  amountIdr: number
  method: string
  status: 'pending' | 'paid' | 'failed'
  createdAt: string
  purpose?: string
  paidAt?: string
}

export interface OrderTxRecord {
  id: string
  userId: string
  type: 'deposit'
  amountPnc: number
  note: string
  at: string
  ref: string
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

export interface OrderSettlementMongoDb {
  collection(name: string): MongoLikeCollection
  createCollection?(name: string): Promise<unknown>
}

const TX_OPTS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
}

export const ORDER_SETTLEMENT_COLLECTIONS = [
  KOLEKSI_IRISAN.orders,
  KOLEKSI_IRISAN.wallets,
  KOLEKSI_IRISAN.txs,
  KOLEKSI_IRISAN.settings,
] as const

export async function ensureOrderSettlementCollections(db: OrderSettlementMongoDb): Promise<void> {
  if (!db.createCollection) return
  for (const name of ORDER_SETTLEMENT_COLLECTIONS) {
    try {
      await db.createCollection(name)
    } catch (err) {
      const e = err as { code?: unknown; codeName?: unknown } | null
      if (e?.code !== 48 && e?.codeName !== 'NamespaceExists') throw err
    }
  }
}

function isTransactionsUnsupportedError(err: unknown): boolean {
  const e = err as { code?: unknown; codeName?: unknown; message?: unknown } | null
  if (e?.code === 20 || e?.codeName === 'IllegalOperation') return true
  const msg = typeof e?.message === 'string' ? e.message : ''
  return /replica set|transactions are not supported|mongos/i.test(msg)
}

class AlreadyPaidAbort extends Error {
  constructor() {
    super('already_paid')
  }
}

function toOrder(doc: Record<string, unknown>): OrderLike {
  return {
    id: String(doc.id ?? doc._id),
    userId: String(doc.userId),
    amountPnc: Number(doc.amountPnc),
    amountIdr: Number(doc.amountIdr),
    method: String(doc.method),
    status: doc.status as OrderLike['status'],
    createdAt: String(doc.createdAt),
    ...(typeof doc.purpose === 'string' ? { purpose: doc.purpose } : {}),
    ...(typeof doc.paidAt === 'string' ? { paidAt: doc.paidAt } : {}),
  }
}

export type SettleOrderResult =
  | {
      kind: 'settled'
      order: OrderLike
      balance?: number
      tx?: OrderTxRecord
      settingPatch?: Record<string, unknown>
    }
  | { kind: 'already_paid'; order: OrderLike }
  | { kind: 'not_found' }
  | { kind: 'error'; status: 503; error: string }

export async function settlePaymentOrderMongo(
  client: MongoLikeClient,
  db: OrderSettlementMongoDb,
  orderId: string,
  now = new Date(),
): Promise<SettleOrderResult> {
  const at = now.toISOString()
  const urutan = -now.getTime()
  const orders = db.collection(KOLEKSI_IRISAN.orders)
  const wallets = db.collection(KOLEKSI_IRISAN.wallets)
  const txs = db.collection(KOLEKSI_IRISAN.txs)
  const settingsCol = db.collection(KOLEKSI_IRISAN.settings)

  const session = client.startSession()
  try {
    let out: SettleOrderResult | null = null
    await session.withTransaction(async () => {
      const existingDoc = await orders.findOne({ _id: orderId }, { session })
      if (!existingDoc) {
        out = { kind: 'not_found' }
        return
      }
      const existing = toOrder(existingDoc)
      if (existing.status === 'paid') {
        out = { kind: 'already_paid', order: existing }
        return
      }

      const paidDoc = await orders.findOneAndUpdate(
        { _id: orderId, status: { $ne: 'paid' } },
        { $set: { status: 'paid', paidAt: at } },
        { session, returnDocument: 'after' },
      )
      if (!paidDoc) throw new AlreadyPaidAbort()
      const paidOrder = toOrder(paidDoc)

      if (paidOrder.purpose === 'clinical_calc_unlock') {
        const settingPatch = { clinicalCalcUnlocked: true }
        await settingsCol.updateOne(
          { _id: paidOrder.userId },
          { $set: { 'nilai.clinicalCalcUnlocked': true } },
          { session, upsert: true },
        )
        out = { kind: 'settled', order: paidOrder, settingPatch }
        return
      }

      if (paidOrder.purpose === 'chronic_lifetime') {
        const settingPatch = { chronicLifetime: true }
        await settingsCol.updateOne(
          { _id: paidOrder.userId },
          { $set: { 'nilai.chronicLifetime': true } },
          { session, upsert: true },
        )
        out = { kind: 'settled', order: paidOrder, settingPatch }
        return
      }

      if (paidOrder.purpose === 'chronic_monthly') {
        const sDoc = await settingsCol.findOne({ _id: paidOrder.userId }, { session })
        const curExpiry = (sDoc?.nilai as Record<string, unknown> | undefined)?.chronicSubExpires
        const nextExpiry = extendExpiry(curExpiry, now, 30)
        const settingPatch = { chronicSubExpires: nextExpiry }
        await settingsCol.updateOne(
          { _id: paidOrder.userId },
          { $set: { 'nilai.chronicSubExpires': nextExpiry } },
          { session, upsert: true },
        )
        out = { kind: 'settled', order: paidOrder, settingPatch }
        return
      }

      // Default top-up: credit wallet + insert immutable ledger row once.
      const priorTx = await txs.findOne({ ref: paidOrder.id }, { session })
      if (priorTx) {
        out = { kind: 'already_paid', order: paidOrder }
        return
      }
      const credited = await wallets.findOneAndUpdate(
        { _id: paidOrder.userId },
        { $inc: { saldo: paidOrder.amountPnc } },
        { session, upsert: true, returnDocument: 'after' },
      )
      const nextBal = typeof credited?.saldo === 'number' ? credited.saldo : paidOrder.amountPnc
      const txId = randomUUID()
      const tx: OrderTxRecord = {
        id: txId,
        userId: paidOrder.userId,
        type: 'deposit',
        amountPnc: paidOrder.amountPnc,
        note: `Top-up ${paidOrder.amountPnc} PNC via ${paidOrder.method}`,
        at,
        ref: paidOrder.id,
      }
      await txs.insertOne({ _id: txId, urutan, ...tx }, { session })
      out = { kind: 'settled', order: paidOrder, balance: nextBal, tx }
    }, TX_OPTS)

    return out ?? { kind: 'error', status: 503, error: 'order_settlement_failed' }
  } catch (err) {
    if (err instanceof AlreadyPaidAbort) {
      const existingDoc = await orders.findOne({ _id: orderId })
      if (existingDoc) return { kind: 'already_paid', order: toOrder(existingDoc) }
      return { kind: 'not_found' }
    }
    if (isTransactionsUnsupportedError(err)) {
      return { kind: 'error', status: 503, error: 'atomic_order_storage_required' }
    }
    return { kind: 'error', status: 503, error: 'order_settlement_failed' }
  } finally {
    await session.endSession()
  }
}

export async function failPaymentOrderMongo(
  client: MongoLikeClient,
  db: OrderSettlementMongoDb,
  orderId: string,
): Promise<'failed' | 'already_paid' | 'not_found' | 'error'> {
  const orders = db.collection(KOLEKSI_IRISAN.orders)
  const session = client.startSession()
  try {
    let status: 'failed' | 'already_paid' | 'not_found' = 'not_found'
    await session.withTransaction(async () => {
      const existingDoc = await orders.findOne({ _id: orderId }, { session })
      if (!existingDoc) {
        status = 'not_found'
        return
      }
      if (existingDoc.status === 'paid') {
        status = 'already_paid'
        return
      }
      await orders.findOneAndUpdate(
        { _id: orderId, status: { $ne: 'paid' } },
        { $set: { status: 'failed' } },
        { session },
      )
      status = 'failed'
    }, TX_OPTS)
    return status
  } catch {
    return 'error'
  } finally {
    await session.endSession()
  }
}

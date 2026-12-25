// Durable, multi-writer MongoDB ACID settlement for remaining financial &
// privilege decisions that previously executed non-atomically in memory:
//   1. POST /api/wallet/topups/decide         (manual bank-transfer approval)
//   2. POST /api/clinical-calculators/unlock-pnc (500 PNC permanent unlock)
//   3. POST /api/creator/subscribe            (subscriber debit + author/owner split)
//   4. POST /api/applications/decide          (pending -> granted/rejected + strStatus)
//
// All four execute inside a MongoDB replica-set transaction (`snapshot` read
// concern, `majority` write concern, `primary` read preference) against the
// canonical `KOLEKSI_IRISAN` collections. Standalone MongoDB (no replica set)
// fails closed with HTTP 503 — never falling back to non-atomic writes.

import { randomBytes } from 'node:crypto'
import { KOLEKSI_IRISAN } from '../../irisanPenyimpanan.js'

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

interface MongoLikeDb {
  collection(name: string): MongoLikeCollection
  createCollection?(name: string): Promise<unknown>
}

interface MongoLikeSession {
  withTransaction<T>(fn: () => Promise<T>, opts?: Record<string, unknown>): Promise<T>
  endSession(): Promise<void>
}

export interface MongoDecisionClient {
  startSession(): MongoLikeSession
}

export interface DecisionActor {
  id: string
  email: string
}

export interface LedgerTxDoc {
  id: string
  userId: string
  type: 'purchase' | 'deposit' | 'payout'
  amountPnc: number
  note: string
  at: string
  ref?: string
}

export interface AuditDoc {
  id: string
  userId: string
  userEmail: string
  action: string
  target: string
  at: string
}

export const DECISION_COLLECTIONS = [
  KOLEKSI_IRISAN.wallets,
  KOLEKSI_IRISAN.settings,
  KOLEKSI_IRISAN.txs,
  KOLEKSI_IRISAN.audit,
  KOLEKSI_IRISAN.manualTopups,
  KOLEKSI_IRISAN.applications,
  KOLEKSI_IRISAN.creatorSubs,
] as const

const TX_OPTS = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
}

function newId(): string {
  return randomBytes(12).toString('hex')
}

function isTransactionsUnsupportedError(err: unknown): boolean {
  const e = err as { code?: unknown; codeName?: unknown; message?: unknown } | null
  const msg = String(e?.message ?? '')
  return (
    e?.code === 20 ||
    e?.codeName === 'IllegalOperation' ||
    /Transaction numbers are only allowed on a replica set|does not support retryable|transactions are not supported/i.test(msg)
  )
}

function stripMongoMeta<T extends Record<string, unknown>>(doc: T): Record<string, unknown> {
  const { _id: _id, urutan: _urutan, ...rest } = doc
  return rest
}

function saldoOf(doc: Record<string, unknown> | null): number {
  const n = Number(doc?.saldo ?? 0)
  return Number.isFinite(n) ? n : 0
}

function nilaiOf(doc: Record<string, unknown> | null): Record<string, unknown> {
  const v = doc?.nilai
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

export async function ensureDecisionCollections(db: MongoLikeDb): Promise<void> {
  if (!db.createCollection) return
  for (const name of DECISION_COLLECTIONS) {
    try {
      await db.createCollection(name)
    } catch (err) {
      const e = err as { code?: unknown; codeName?: unknown } | null
      if (e?.code !== 48 && e?.codeName !== 'NamespaceExists') throw err
    }
  }
}

async function runTx<T>(
  client: MongoDecisionClient,
  fn: (session: MongoLikeSession) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; unsupported: boolean; err: unknown }> {
  const session = client.startSession()
  try {
    const value = await session.withTransaction(() => fn(session), TX_OPTS)
    return { ok: true, value }
  } catch (err) {
    return { ok: false, unsupported: isTransactionsUnsupportedError(err), err }
  } finally {
    await session.endSession()
  }
}

class AbortTx<T> extends Error {
  constructor(readonly result: T) {
    super('abort_tx')
  }
}

// ── 1. Manual bank-transfer top-up decision ──────────────────────────────────
export type DecideTopupOutcome =
  | { kind: 'ok'; request: Record<string, unknown>; balance: number; tx?: LedgerTxDoc; audit: AuditDoc }
  | { kind: 'not_found_or_decided' }
  | { kind: 'storage_unavailable' }

export async function decideManualTopupMongo(opts: {
  client: MongoDecisionClient
  db: MongoLikeDb
  actor: DecisionActor
  topupId: string
  approve: boolean
  now?: Date
}): Promise<DecideTopupOutcome> {
  const id = String(opts.topupId || '').trim()
  if (!id) return { kind: 'not_found_or_decided' }
  const nowIso = (opts.now ?? new Date()).toISOString()
  const nextStatus = opts.approve ? 'approved' : 'rejected'

  const out = await runTx(opts.client, async (session) => {
    const topups = opts.db.collection(KOLEKSI_IRISAN.manualTopups)
    const updated = await topups.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status: nextStatus, decidedAt: nowIso } },
      { returnDocument: 'after', session },
    )
    if (!updated) throw new AbortTx<DecideTopupOutcome>({ kind: 'not_found_or_decided' })

    const userId = String(updated.userId ?? '')
    const amountPnc = Number(updated.amountPnc ?? 0)
    const amountIdr = Number(updated.amountIdr ?? 0)
    const email = String(updated.email ?? '')
    if (!userId || !Number.isFinite(amountPnc) || amountPnc <= 0) {
      throw new AbortTx<DecideTopupOutcome>({ kind: 'storage_unavailable' })
    }

    const wallets = opts.db.collection(KOLEKSI_IRISAN.wallets)
    let nextBalance = 0
    let tx: LedgerTxDoc | undefined

    if (opts.approve) {
      const wDoc = await wallets.findOneAndUpdate(
        { _id: userId },
        { $inc: { saldo: amountPnc } },
        { upsert: true, returnDocument: 'after', session },
      )
      nextBalance = saldoOf(wDoc)
      tx = {
        id: newId(),
        userId,
        type: 'deposit',
        amountPnc,
        note: `Top-up manual disetujui (Rp${amountIdr.toLocaleString('id-ID')})`,
        at: nowIso,
        ref: `topup:${id}`,
      }
      await opts.db.collection(KOLEKSI_IRISAN.txs).insertOne({ _id: tx.id, urutan: 0, ...tx }, { session })
    } else {
      nextBalance = saldoOf(await wallets.findOne({ _id: userId }, { session }))
    }

    const audit: AuditDoc = {
      id: newId(),
      userId: opts.actor.id,
      userEmail: opts.actor.email,
      action: opts.approve ? 'wallet.topup_approve' : 'wallet.topup_reject',
      target: `${amountPnc} PNC · ${email} · ${id}`,
      at: nowIso,
    }
    await opts.db.collection(KOLEKSI_IRISAN.audit).insertOne({ _id: audit.id, urutan: 0, ...audit }, { session })

    return { kind: 'ok' as const, request: stripMongoMeta(updated), balance: nextBalance, tx, audit }
  })

  if (out.ok) return out.value
  if (out.err instanceof AbortTx) return out.err.result as DecideTopupOutcome
  if (out.unsupported) return { kind: 'storage_unavailable' }
  return { kind: 'storage_unavailable' }
}

// ── 2. Clinical Calculator permanent unlock ──────────────────────────────────
export type UnlockCalcOutcome =
  | { kind: 'ok'; unlocked: true; balance: number; replayed: boolean; tx?: LedgerTxDoc; audit?: AuditDoc }
  | { kind: 'insufficient_balance'; price: number; balance: number }
  | { kind: 'storage_unavailable' }

export async function unlockClinicalCalcMongo(opts: {
  client: MongoDecisionClient
  db: MongoLikeDb
  user: DecisionActor
  pricePnc: number
  now?: Date
}): Promise<UnlockCalcOutcome> {
  const price = Number(opts.pricePnc)
  if (!Number.isFinite(price) || price <= 0) return { kind: 'storage_unavailable' }
  const nowIso = (opts.now ?? new Date()).toISOString()

  const out = await runTx(opts.client, async (session) => {
    const settings = opts.db.collection(KOLEKSI_IRISAN.settings)
    const wallets = opts.db.collection(KOLEKSI_IRISAN.wallets)
    const sDoc = await settings.findOne({ _id: opts.user.id }, { session })
    if (nilaiOf(sDoc).clinicalCalcUnlocked === true) {
      const bal = saldoOf(await wallets.findOne({ _id: opts.user.id }, { session }))
      return { kind: 'ok' as const, unlocked: true as const, balance: bal, replayed: true }
    }

    const debited = await wallets.findOneAndUpdate(
      { _id: opts.user.id, saldo: { $gte: price } },
      { $inc: { saldo: -price } },
      { returnDocument: 'after', session },
    )
    if (!debited) {
      const bal = saldoOf(await wallets.findOne({ _id: opts.user.id }, { session }))
      throw new AbortTx<UnlockCalcOutcome>({ kind: 'insufficient_balance', price, balance: bal })
    }

    await settings.updateOne(
      { _id: opts.user.id },
      { $set: { 'nilai.clinicalCalcUnlocked': true } },
      { upsert: true, session },
    )

    const tx: LedgerTxDoc = {
      id: newId(),
      userId: opts.user.id,
      type: 'purchase',
      amountPnc: -price,
      note: `Buka akses Kalkulator Klinis (${price} PNC)`,
      at: nowIso,
      ref: `calc-unlock:${opts.user.id}`,
    }
    await opts.db.collection(KOLEKSI_IRISAN.txs).insertOne({ _id: tx.id, urutan: 0, ...tx }, { session })

    const audit: AuditDoc = {
      id: newId(),
      userId: opts.user.id,
      userEmail: opts.user.email,
      action: 'clinical_calc.unlock_pnc',
      target: `${price} PNC`,
      at: nowIso,
    }
    await opts.db.collection(KOLEKSI_IRISAN.audit).insertOne({ _id: audit.id, urutan: 0, ...audit }, { session })

    return { kind: 'ok' as const, unlocked: true as const, balance: saldoOf(debited), replayed: false, tx, audit }
  })

  if (out.ok) return out.value
  if (out.err instanceof AbortTx) return out.err.result as UnlockCalcOutcome
  return { kind: 'storage_unavailable' }
}

// ── 3. Creator subscription with revenue split ───────────────────────────────
export type SubscribeCreatorOutcome =
  | {
    kind: 'ok'
    balance: number
    expires: string
    authorCut: number
    adminCut: number
    txs: LedgerTxDoc[]
    audit: AuditDoc
    authorBalance?: number
    ownerBalance?: number
  }
  | { kind: 'author_not_found' }
  | { kind: 'already_subscribed'; expires: string }
  | { kind: 'insufficient_balance'; price: number; balance: number }
  | { kind: 'storage_unavailable' }

export async function subscribeCreatorMongo(opts: {
  client: MongoDecisionClient
  db: MongoLikeDb
  subscriber: DecisionActor
  authorEmail: string
  authorUserId: string | null
  ownerUserId: string | null
  pricePnc: number
  adminCutPnc: number
  days?: number
  now?: Date
}): Promise<SubscribeCreatorOutcome> {
  const price = Number(opts.pricePnc)
  const adminCut = Math.max(0, Math.min(Number(opts.adminCutPnc), price))
  const authorCut = price - adminCut
  const authorEmail = String(opts.authorEmail || '').trim().toLowerCase()
  const days = opts.days ?? 30
  if (!authorEmail || !Number.isFinite(price) || price <= 0 || !Number.isFinite(days) || days <= 0) {
    return { kind: 'storage_unavailable' }
  }
  // Without a creator account the author's share would leave the buyer and reach nobody.
  if (!opts.authorUserId) return { kind: 'author_not_found' }
  const now = opts.now ?? new Date()
  const nowIso = now.toISOString()
  const expires = new Date(now.getTime() + days * 86_400_000).toISOString()
  const subKey = `${opts.subscriber.id}\n${authorEmail}`
  const ref = `creator-sub:${opts.subscriber.id}:${authorEmail}:${now.getTime()}`

  const out = await runTx(opts.client, async (session) => {
    const wallets = opts.db.collection(KOLEKSI_IRISAN.wallets)
    const debited = await wallets.findOneAndUpdate(
      { _id: opts.subscriber.id, saldo: { $gte: price } },
      { $inc: { saldo: -price } },
      { returnDocument: 'after', session },
    )
    if (!debited) {
      const bal = saldoOf(await wallets.findOne({ _id: opts.subscriber.id }, { session }))
      throw new AbortTx<SubscribeCreatorOutcome>({ kind: 'insufficient_balance', price, balance: bal })
    }
    // Read after the wallet write: concurrent repeats conflict on the wallet, retry, and see the winner's row here.
    // Expiry restarts from "now", so charging an active subscriber again would sell them nothing.
    const active = await opts.db.collection(KOLEKSI_IRISAN.creatorSubs).findOne({ _id: subKey }, { session })
    if (active && Date.parse(String(active.expires)) > now.getTime()) {
      throw new AbortTx<SubscribeCreatorOutcome>({ kind: 'already_subscribed', expires: String(active.expires) })
    }

    const txs: LedgerTxDoc[] = []
    const buyerTx: LedgerTxDoc = {
      id: newId(),
      userId: opts.subscriber.id,
      type: 'purchase',
      amountPnc: -price,
      note: `Langganan kreator @${authorEmail}`,
      at: nowIso,
      ref,
    }
    txs.push(buyerTx)

    let authorBalance: number | undefined
    if (opts.authorUserId && authorCut > 0) {
      const aDoc = await wallets.findOneAndUpdate(
        { _id: opts.authorUserId },
        { $inc: { saldo: authorCut } },
        { upsert: true, returnDocument: 'after', session },
      )
      authorBalance = saldoOf(aDoc)
      txs.push({
        id: newId(),
        userId: opts.authorUserId,
        type: 'payout',
        amountPnc: authorCut,
        note: `Royalti langganan dari ${opts.subscriber.email}`,
        at: nowIso,
        ref,
      })
    }

    let ownerBalance: number | undefined
    if (opts.ownerUserId && adminCut > 0) {
      const oDoc = await wallets.findOneAndUpdate(
        { _id: opts.ownerUserId },
        { $inc: { saldo: adminCut } },
        { upsert: true, returnDocument: 'after', session },
      )
      ownerBalance = saldoOf(oDoc)
      txs.push({
        id: newId(),
        userId: opts.ownerUserId,
        type: 'deposit',
        amountPnc: adminCut,
        note: `Komisi platform langganan @${authorEmail}`,
        at: nowIso,
        ref,
      })
    }

    const txCol = opts.db.collection(KOLEKSI_IRISAN.txs)
    for (const tx of txs) {
      await txCol.insertOne({ _id: tx.id, urutan: 0, ...tx }, { session })
    }

    await opts.db.collection(KOLEKSI_IRISAN.creatorSubs).updateOne(
      { _id: subKey },
      { $set: { urutan: 0, subscriberId: opts.subscriber.id, authorEmail, at: nowIso, expires } },
      { upsert: true, session },
    )

    const audit: AuditDoc = {
      id: newId(),
      userId: opts.subscriber.id,
      userEmail: opts.subscriber.email,
      action: 'creator.subscribe',
      target: `${authorEmail} · ${price} PNC`,
      at: nowIso,
    }
    await opts.db.collection(KOLEKSI_IRISAN.audit).insertOne({ _id: audit.id, urutan: 0, ...audit }, { session })

    return {
      kind: 'ok' as const,
      balance: saldoOf(debited),
      expires,
      authorCut,
      adminCut,
      txs,
      audit,
      authorBalance,
      ownerBalance,
    }
  })

  if (out.ok) return out.value
  if (out.err instanceof AbortTx) return out.err.result as SubscribeCreatorOutcome
  return { kind: 'storage_unavailable' }
}

// ── 4. Professional onboarding application decision ──────────────────────────
export type DecideApplicationOutcome =
  | { kind: 'ok'; application: Record<string, unknown>; strVerifiedUserId?: string; audit: AuditDoc }
  | { kind: 'not_found' }
  | { kind: 'already_decided' }
  | { kind: 'storage_unavailable' }

export async function decideApplicationMongo(opts: {
  client: MongoDecisionClient
  db: MongoLikeDb
  actor: DecisionActor
  applicationId: string
  grant: boolean
  now?: Date
}): Promise<DecideApplicationOutcome> {
  const id = String(opts.applicationId || '').trim()
  if (!id) return { kind: 'not_found' }
  const nowIso = (opts.now ?? new Date()).toISOString()
  const nextStatus = opts.grant ? 'granted' : 'rejected'

  const out = await runTx(opts.client, async (session) => {
    const apps = opts.db.collection(KOLEKSI_IRISAN.applications)
    const updated = await apps.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status: nextStatus, decidedAt: nowIso } },
      { returnDocument: 'after', session },
    )
    if (!updated) {
      const existing = await apps.findOne({ _id: id }, { session })
      throw new AbortTx<DecideApplicationOutcome>(existing ? { kind: 'already_decided' } : { kind: 'not_found' })
    }

    const userId = String(updated.userId ?? '')
    const role = String(updated.role ?? '')
    const email = String(updated.email ?? '')
    if (opts.grant && userId) {
      await opts.db.collection(KOLEKSI_IRISAN.settings).updateOne(
        { _id: userId },
        { $set: { 'nilai.strStatus': 'verified' } },
        { upsert: true, session },
      )
    }

    const audit: AuditDoc = {
      id: newId(),
      userId: opts.actor.id,
      userEmail: opts.actor.email,
      action: opts.grant ? 'application.grant' : 'application.reject',
      target: `${role} · ${email} · ${id}`,
      at: nowIso,
    }
    await opts.db.collection(KOLEKSI_IRISAN.audit).insertOne({ _id: audit.id, urutan: 0, ...audit }, { session })

    return {
      kind: 'ok' as const,
      application: stripMongoMeta(updated),
      strVerifiedUserId: opts.grant && userId ? userId : undefined,
      audit,
    }
  })

  if (out.ok) return out.value
  if (out.err instanceof AbortTx) return out.err.result as DecideApplicationOutcome
  return { kind: 'storage_unavailable' }
}

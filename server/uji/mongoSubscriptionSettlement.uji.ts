// Real MongoDB replica-set ACID settlement verification (synthetic data only).
// Exercises idempotency, conflict rejection, concurrent double-spend prevention,
// overlap rejection, forced transaction rollback, cross-account isolation, and
// readback through an independent MongoClient.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import {
  KOLEKSI_STRUK_LANGGANAN,
  settleSubscriptionMongo,
} from '../src/domains/payments/mongoTransactionSettlement.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
assert.ok(uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\?replicaSet=[A-Za-z0-9_-]+$/.test(uri),
  'explicit loopback-only synthetic Mongo replicaSet URI required')

const dbName = `panacea_tx_test_${randomUUID().replaceAll('-', '')}`
const clientA = new MongoClient(uri)
const clientB = new MongoClient(uri)
const clientReader = new MongoClient(uri)

const user1 = { id: 'usr-synth-1', email: 'synth1@example.invalid' }
const user2 = { id: 'usr-synth-2', email: 'synth2@example.invalid' }
const now = new Date('2026-12-21T05:00:00Z')

try {
  await Promise.all([clientA.connect(), clientB.connect(), clientReader.connect()])
  const dbA = clientA.db(dbName)
  const dbB = clientB.db(dbName)
  const dbR = clientReader.db(dbName)

  // Pre-create collections before opening transactions (MongoDB requirement for implicit create under snapshot).
  for (const name of [
    KOLEKSI_IRISAN.wallets,
    KOLEKSI_IRISAN.settings,
    KOLEKSI_IRISAN.txs,
    KOLEKSI_IRISAN.audit,
    KOLEKSI_STRUK_LANGGANAN,
  ]) {
    await dbA.createCollection(name)
  }

  await dbA.collection(KOLEKSI_IRISAN.wallets).insertMany([
    { _id: user1.id, saldo: 100 } as never,
    { _id: user2.id, saldo: 60 } as never,
  ])

  // 1. Fail-closed when feature gate is disabled.
  const disabled = await settleSubscriptionMongo({
    client: clientA, db: dbA, user: user1, plan: 'plus',
    purchaseId: 'purchase_disabled_0001', tokenToIdr: 1000, enabled: false, now,
  })
  assert.equal(disabled.status, 503)
  assert.equal(disabled.body.error, 'atomic_subscription_storage_required')
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user1.id } as never))?.saldo, 100)

  // 2. Reject invalid purchaseId.
  const badId = await settleSubscriptionMongo({
    client: clientA, db: dbA, user: user1, plan: 'plus',
    purchaseId: 'short', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(badId.status, 400)
  assert.equal(badId.body.error, 'invalid_purchase_id')

  // 3. Happy path purchase (49 PNC Plus from 100 PNC wallet).
  const ok1 = await settleSubscriptionMongo({
    client: clientA, db: dbA, user: user1, plan: 'plus',
    purchaseId: 'purchase_happy_00001', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(ok1.status, 200)
  assert.equal(ok1.body.ok, true)
  assert.equal(ok1.body.balance, 51)
  assert.equal(ok1.body.tier, 'plus')

  // 4. Idempotent replay (same purchaseId + same plan) debits zero extra PNC.
  const replay = await settleSubscriptionMongo({
    client: clientB, db: dbB, user: user1, plan: 'plus',
    purchaseId: 'purchase_happy_00001', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(replay.status, 200)
  assert.deepEqual(replay.body, ok1.body)
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user1.id } as never))?.saldo, 51)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.txs).countDocuments({ userId: user1.id }), 1)
  assert.equal(await dbR.collection(KOLEKSI_STRUK_LANGGANAN).countDocuments({ userId: user1.id }), 1)
  const txDoc = await dbR.collection(KOLEKSI_IRISAN.txs).findOne({ userId: user1.id })
  const auditDoc = await dbR.collection(KOLEKSI_IRISAN.audit).findOne({ userId: user1.id })
  assert.equal(String(txDoc?._id), String(txDoc?.id), 'tx _id must equal tx id for irisanPenyimpanan parity')
  assert.equal(String(auditDoc?._id), String(auditDoc?.id), 'audit _id must equal audit id for irisanPenyimpanan parity')
  assert.ok(typeof txDoc?.urutan === 'number' && txDoc.urutan < 0, 'negative urutan keeps newest entries first')

  // 5. Conflicting replay (same purchaseId + different plan) returns 409.
  const conflict = await settleSubscriptionMongo({
    client: clientB, db: dbB, user: user1, plan: 'pro',
    purchaseId: 'purchase_happy_00001', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error, 'purchase_id_conflict')

  // 6. Concurrent double-spend across TWO independent clients on 51 PNC remaining balance (only 1 × 49 PNC can succeed).
  const [raceA, raceB] = await Promise.all([
    settleSubscriptionMongo({
      client: clientA, db: dbA, user: user1, plan: 'plus',
      purchaseId: 'purchase_race_alpha_1', tokenToIdr: 1000, enabled: true, now,
    }),
    settleSubscriptionMongo({
      client: clientB, db: dbB, user: user1, plan: 'plus',
      purchaseId: 'purchase_race_beta__2', tokenToIdr: 1000, enabled: true, now,
    }),
  ])
  const statuses = [raceA.status, raceB.status].sort()
  assert.deepEqual(statuses, [200, 402], `expected exactly one 200 and one 402, got ${statuses.join(',')}`)
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user1.id } as never))?.saldo, 2)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.txs).countDocuments({ userId: user1.id }), 2)
  assert.equal(await dbR.collection(KOLEKSI_STRUK_LANGGANAN).countDocuments({ userId: user1.id }), 2)

  // 7. True ACID rollback when failure occurs right before commit (all 5 collections remain untouched).
  const rolledBack = await settleSubscriptionMongo({
    client: clientA, db: dbA, user: user2, plan: 'plus',
    purchaseId: 'purchase_rollback_01', tokenToIdr: 1000, enabled: true, now,
    beforeCommit: () => { throw new Error('simulated_crash_before_commit') },
  })
  assert.equal(rolledBack.status, 503)
  assert.equal(rolledBack.body.error, 'subscription_commit_failed')
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user2.id } as never))?.saldo, 60)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.settings).findOne({ _id: user2.id } as never), null)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.txs).countDocuments({ userId: user2.id }), 0)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.audit).countDocuments({ userId: user2.id }), 0)
  assert.equal(await dbR.collection(KOLEKSI_STRUK_LANGGANAN).countDocuments({ userId: user2.id }), 0)

  // 8. Cross-account isolation: identical purchaseId succeeds independently for user2.
  const crossAcct = await settleSubscriptionMongo({
    client: clientB, db: dbB, user: user2, plan: 'plus',
    purchaseId: 'purchase_happy_00001', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(crossAcct.status, 200)
  assert.equal(crossAcct.body.balance, 11)

  // 9. Overlap guard: active Pro refuses Plus purchase with zero debit.
  await dbA.collection(KOLEKSI_IRISAN.settings).updateOne(
    { _id: user2.id } as never,
    { $set: { 'nilai.chronicSubExpires': '2027-02-01T00:00:00.000Z' } },
  )
  await dbA.collection(KOLEKSI_IRISAN.wallets).updateOne(
    { _id: user2.id } as never,
    { $set: { saldo: 100 } },
  )
  const overlap = await settleSubscriptionMongo({
    client: clientA, db: dbA, user: user2, plan: 'plus',
    purchaseId: 'purchase_overlap_001', tokenToIdr: 1000, enabled: true, now,
  })
  assert.equal(overlap.status, 409)
  assert.equal(overlap.body.error, 'pro_already_covers_plus')
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user2.id } as never))?.saldo, 100)

  console.log('mongoSubscriptionSettlement: real MongoDB replica-set ACID tests (9/9) passed')
} finally {
  await clientA.db(dbName).dropDatabase().catch(() => {})
  await Promise.all([clientA.close(), clientB.close(), clientReader.close()])
}

// Real MongoDB 7.0.43 replica-set multi-instance Midtrans webhook settlement test.
// Proves with TWO independent MongoClient instances:
//   1. 6 concurrent webhook fulfillments for the same order -> strictly 1 settles,
//      wallet credited strictly ONCE, immutable tx count === 1.
//   2. Delayed deny/cancel/expire webhook NEVER downgrades a paid order.
//   3. Fresh restart client reads paid status and exact balance.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import {
  ensureOrderSettlementCollections,
  failPaymentOrderMongo,
  settlePaymentOrderMongo,
} from '../src/domains/payments/orderSettlement.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
assert.ok(uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\?replicaSet=[A-Za-z0-9_-]+$/.test(uri),
  'explicit loopback-only synthetic Mongo replicaSet URI required')

const dbName = `panacea_ord_tx_${randomUUID().replaceAll('-', '')}`
const clientA = new MongoClient(uri)
const clientB = new MongoClient(uri)
const clientC = new MongoClient(uri)

let exitCode = 0
try {
  await Promise.all([clientA.connect(), clientB.connect(), clientC.connect()])
  const dbA = clientA.db(dbName)
  const dbB = clientB.db(dbName)
  const dbC = clientC.db(dbName)
  await ensureOrderSettlementCollections(dbA as never)

  const orderId = 'PMD-race-0001'
  const userId = 'usr-ord-1'
  await dbA.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: userId as never, saldo: 10 })
  await dbA.collection(KOLEKSI_IRISAN.orders).insertOne({
    _id: orderId as never,
    id: orderId,
    userId,
    amountPnc: 100,
    amountIdr: 100_000,
    method: 'QRIS',
    status: 'pending',
    purpose: 'topup',
    createdAt: '2026-12-21T00:00:00.000Z',
  })

  const race = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      settlePaymentOrderMongo(
        i % 2 === 0 ? clientA : clientB,
        (i % 2 === 0 ? dbA : dbB) as never,
        orderId,
      ),
    ),
  )
  assert.equal(race.filter((r) => r.kind === 'settled').length, 1, 'exactly 1 webhook may fulfill a paid order')
  assert.equal(race.filter((r) => r.kind === 'already_paid').length, 5, 'duplicate webhooks must replay already_paid')
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId as never }))?.saldo, 110)
  assert.equal(await dbC.collection(KOLEKSI_IRISAN.txs).countDocuments({ ref: orderId }), 1)
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.orders).findOne({ _id: orderId as never }))?.status, 'paid')

  // Delayed expire/cancel must never downgrade a paid order.
  const delayed = await failPaymentOrderMongo(clientB, dbB as never, orderId)
  assert.equal(delayed, 'already_paid')
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.orders).findOne({ _id: orderId as never }))?.status, 'paid')

  console.log('orderSettlementMongo: multi-instance webhook idempotency & no-downgrade passed')
} catch (err) {
  exitCode = 1
  console.error(err)
} finally {
  await clientA.db(dbName).dropDatabase().catch(() => {})
  await Promise.all([clientA.close(), clientB.close(), clientC.close()])
  process.exit(exitCode)
}

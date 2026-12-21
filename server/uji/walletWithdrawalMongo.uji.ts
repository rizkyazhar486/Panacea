// Real MongoDB 7.0.43 replica-set multi-instance withdrawal concurrency test.
// Proves with TWO independent MongoClient connections (Instance A & Instance B):
//   1. 6 concurrent full-balance withdrawals across two instances -> exactly 1
//      reserves, 5 fail with insufficient_funds, balance === 0 (never negative).
//   2. Same (userId, idempotencyKey) across instances reserves at most once.
//   3. Ambiguous outcome (`pending_reconciliation`) keeps funds held (NO auto-refund).
//   4. Fresh client restart (`clientC`) observes `pending_reconciliation` and
//      refuses duplicate settlement.
//   5. Two instances racing `confirm_failed_refund` refund strictly ONCE.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import {
  KOLEKSI_PENARIKAN,
  ensureWithdrawalCollections,
  finalizeWithdrawalMongo,
  readBalanceMongo,
  reserveWithdrawalMongo,
} from '../src/domains/payments/walletWithdrawal.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
assert.ok(uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\?replicaSet=[A-Za-z0-9_-]+$/.test(uri),
  'explicit loopback-only synthetic Mongo replicaSet URI required')

const dbName = `panacea_wd_tx_${randomUUID().replaceAll('-', '')}`
const clientA = new MongoClient(uri)
const clientB = new MongoClient(uri)
const clientC = new MongoClient(uri)

let exitCode = 0
try {
  await Promise.all([clientA.connect(), clientB.connect(), clientC.connect()])
  const dbA = clientA.db(dbName)
  const dbB = clientB.db(dbName)
  const dbC = clientC.db(dbName)
  await ensureWithdrawalCollections(dbA as never)

  const user = { id: 'usr-wd-1', email: 'wd@example.invalid' }
  await dbA.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: user.id as never, saldo: 100 })

  // 1. Six concurrent full-balance withdrawals across Instance A & Instance B.
  const race = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      reserveWithdrawalMongo(
        i % 2 === 0 ? clientA : clientB,
        (i % 2 === 0 ? dbA : dbB) as never,
        {
          user,
          amountPnc: 100,
          amountIdr: 100_000,
          bank: 'BCA',
          accountNumber: '1234567890',
          accountHolder: 'Synthetic Alice',
          idempotencyKey: `race_multi_${i}_0001`,
        },
      ),
    ),
  )
  const winners = race.filter((r) => r.kind === 'reserved')
  assert.equal(winners.length, 1, `expected exactly 1 winner across 2 instances, got ${winners.length}`)
  assert.equal(race.filter((r) => r.kind === 'error' && r.error === 'insufficient_funds').length, 5)
  assert.equal(await readBalanceMongo(dbC as never, user.id), 0)

  // 2. Ambiguous external timeout -> pending_reconciliation (NO auto-refund).
  const winId = winners[0]!.kind === 'reserved' ? winners[0]!.record.id : ''
  const held = await finalizeWithdrawalMongo(clientB, dbB as never, {
    withdrawalId: winId,
    actor: user,
    targetStatus: 'pending_reconciliation',
    reason: 'iris_create_timeout',
    allowedFrom: ['reserved'],
    auditAction: 'wallet.withdraw.pending_reconciliation',
    auditTarget: `${winId} timeout`,
  })
  assert.equal(held.kind, 'ok')
  assert.equal(held.kind === 'ok' ? held.record.status : '', 'pending_reconciliation')
  assert.equal(await readBalanceMongo(dbC as never, user.id), 0, 'timeout MUST NOT auto-refund')
  assert.equal(await dbC.collection(KOLEKSI_IRISAN.txs).countDocuments({ ref: `${winId}:refund` }), 0)

  // 3. Restart / replay with winning idempotency key sees pending_reconciliation (no duplicate debit).
  const winKey = winners[0]!.kind === 'reserved' ? winners[0]!.record.idempotencyKey : ''
  const replay = await reserveWithdrawalMongo(clientC, dbC as never, {
    user,
    amountPnc: 100,
    amountIdr: 100_000,
    bank: 'BCA',
    accountNumber: '1234567890',
    accountHolder: 'Synthetic Alice',
    idempotencyKey: winKey,
  })
  assert.equal(replay.kind, 'replay')
  assert.equal(replay.kind === 'replay' ? replay.record.status : '', 'pending_reconciliation')

  // 4. Same idempotencyKey raced across two instances with sufficient balance reserves ONCE.
  const user2 = { id: 'usr-wd-2', email: 'wd2@example.invalid' }
  await dbA.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: user2.id as never, saldo: 500 })
  const idemRace = await Promise.all([
    reserveWithdrawalMongo(clientA, dbA as never, {
      user: user2, amountPnc: 100, amountIdr: 100_000, bank: 'BNI', accountNumber: '111', accountHolder: 'Bob', idempotencyKey: 'shared_idem_key_0001',
    }),
    reserveWithdrawalMongo(clientB, dbB as never, {
      user: user2, amountPnc: 100, amountIdr: 100_000, bank: 'BNI', accountNumber: '111', accountHolder: 'Bob', idempotencyKey: 'shared_idem_key_0001',
    }),
  ])
  assert.equal(idemRace.filter((r) => r.kind === 'reserved').length, 1, 'same idempotency key reserves strictly once across instances')
  assert.equal(await readBalanceMongo(dbC as never, user2.id), 400)

  // Conflicting fingerprint -> 409.
  const mismatch = await reserveWithdrawalMongo(clientC, dbC as never, {
    user: user2, amountPnc: 200, amountIdr: 200_000, bank: 'BNI', accountNumber: '111', accountHolder: 'Bob', idempotencyKey: 'shared_idem_key_0001',
  })
  assert.equal(mismatch.kind, 'error')
  assert.equal(mismatch.kind === 'error' ? mismatch.error : '', 'idempotency_key_conflict')

  // 5. Concurrent owner reconciliation refunds strictly ONCE across two instances.
  const reconRace = await Promise.all([
    finalizeWithdrawalMongo(clientA, dbA as never, {
      withdrawalId: winId,
      actor: { id: 'owner-1', email: 'owner@example.invalid' },
      targetStatus: 'failed_refunded',
      reason: 'confirmed absent in Iris dashboard',
      reconciledBy: 'owner@example.invalid',
      allowedFrom: ['reserved', 'pending_reconciliation'],
      auditAction: 'wallet.withdraw.reconcile_refund',
      auditTarget: `${winId} refund`,
    }),
    finalizeWithdrawalMongo(clientB, dbB as never, {
      withdrawalId: winId,
      actor: { id: 'owner-1', email: 'owner@example.invalid' },
      targetStatus: 'failed_refunded',
      reason: 'confirmed absent in Iris dashboard',
      reconciledBy: 'owner@example.invalid',
      allowedFrom: ['reserved', 'pending_reconciliation'],
      auditAction: 'wallet.withdraw.reconcile_refund',
      auditTarget: `${winId} refund`,
    }),
  ])
  assert.equal(reconRace.filter((r) => r.kind === 'ok').length, 1)
  assert.equal(reconRace.filter((r) => r.kind === 'conflict').length, 1)
  assert.equal(await readBalanceMongo(dbC as never, user.id), 100)
  assert.equal(await dbC.collection(KOLEKSI_IRISAN.txs).countDocuments({ ref: `${winId}:refund` }), 1)
  assert.equal((await dbC.collection(KOLEKSI_PENARIKAN).findOne({ _id: winId as never }))?.status, 'failed_refunded')

  console.log('walletWithdrawalMongo: multi-instance TOCTOU, idempotency, timeout hold, restart & single-refund passed')
} catch (err) {
  exitCode = 1
  console.error(err)
} finally {
  await clientA.db(dbName).dropDatabase().catch(() => {})
  await Promise.all([clientA.close(), clientB.close(), clientC.close()])
  process.exit(exitCode)
}

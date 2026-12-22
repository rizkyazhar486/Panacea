// Real MongoDB replica-set concurrency tests for decisionSettlement.ts using
// TWO independent MongoClient connections (simulating two backend instances).
// Runs inside `.github/workflows/mongo-persistence.yml` when MONGODB_URI is set.
import assert from 'node:assert/strict'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import {
  decideApplicationMongo,
  decideManualTopupMongo,
  ensureDecisionCollections,
  subscribeCreatorMongo,
  unlockClinicalCalcMongo,
} from '../src/domains/payments/decisionSettlement.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
if (!uri) {
  throw new Error('PANACEA_TEST_MONGO_RS_URI is required to run decisionSettlementMongo.uji.ts')
}

const dbName = `panacea_dec_${Date.now()}`
const c1 = new MongoClient(uri)
const c2 = new MongoClient(uri)

try {
  await Promise.all([c1.connect(), c2.connect()])
  const db1 = c1.db(dbName)
  const db2 = c2.db(dbName)
  await ensureDecisionCollections(db1)

  const actor = { id: 'owner-1', email: 'owner@example.com' }

  // 1. 6 concurrent approvals across two clients for one manual top-up -> credit ONCE.
  await db1.collection(KOLEKSI_IRISAN.manualTopups).insertOne({
    _id: 'topup-race-1',
    urutan: 0,
    id: 'topup-race-1',
    userId: 'u-topup',
    email: 'buyer@example.com',
    name: 'Buyer',
    amountPnc: 250,
    amountIdr: 250_000,
    status: 'pending',
    at: new Date().toISOString(),
  })
  const topupRes = await Promise.all(
    [0, 1, 2, 3, 4, 5].map((i) => decideManualTopupMongo({
      client: i % 2 === 0 ? c1 : c2,
      db: i % 2 === 0 ? db1 : db2,
      actor,
      topupId: 'topup-race-1',
      approve: true,
    })),
  )
  assert.equal(topupRes.filter((r) => r.kind === 'ok').length, 1, 'exactly one top-up approval wins')
  assert.equal(topupRes.filter((r) => r.kind === 'not_found_or_decided').length, 5)
  assert.equal((await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'u-topup' }))?.saldo, 250)
  assert.equal(await db1.collection(KOLEKSI_IRISAN.txs).countDocuments({ ref: 'topup:topup-race-1' }), 1)

  // 2. 6 concurrent clinical calculator unlocks with balance for one -> debit ONCE.
  await db1.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: 'u-calc', saldo: 500 })
  const calcRes = await Promise.all(
    [0, 1, 2, 3, 4, 5].map((i) => unlockClinicalCalcMongo({
      client: i % 2 === 0 ? c1 : c2,
      db: i % 2 === 0 ? db1 : db2,
      user: { id: 'u-calc', email: 'calc@example.com' },
      pricePnc: 500,
    })),
  )
  assert.equal(calcRes.filter((r) => r.kind === 'ok').length, 6, 'all replays report unlocked')
  assert.equal(calcRes.filter((r) => r.kind === 'ok' && !r.replayed).length, 1, 'exactly one debit')
  assert.equal((await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'u-calc' }))?.saldo, 0)
  assert.equal((await db1.collection(KOLEKSI_IRISAN.settings).findOne({ _id: 'u-calc' }))?.nilai?.clinicalCalcUnlocked, true)

  // 3. 5 concurrent creator subscriptions with balance for one -> exact split conservation.
  await db1.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: 'u-sub', saldo: 100 })
  const subRes = await Promise.all(
    [0, 1, 2, 3, 4].map((i) => subscribeCreatorMongo({
      client: i % 2 === 0 ? c1 : c2,
      db: i % 2 === 0 ? db1 : db2,
      subscriber: { id: 'u-sub', email: 'sub@example.com' },
      authorEmail: 'doc@example.com',
      authorUserId: 'u-author',
      ownerUserId: 'owner-1',
      pricePnc: 100,
      adminCutPnc: 25,
    })),
  )
  assert.equal(subRes.filter((r) => r.kind === 'ok').length, 1, 'only one creator subscribe succeeds')
  assert.equal(subRes.filter((r) => r.kind === 'insufficient_balance').length, 4)
  assert.equal((await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'u-sub' }))?.saldo, 0)
  assert.equal((await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'u-author' }))?.saldo, 75)
  assert.equal((await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'owner-1' }))?.saldo, 25)

  // 3b. Funds for five, five concurrent repeats -> still charged ONCE; after expiry a renewal is charged again.
  await db1.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: 'u-rich', saldo: 500 })
  const richSub = (i: number, authorUserId: string | null, now?: Date) => subscribeCreatorMongo({
    client: i % 2 === 0 ? c1 : c2,
    db: i % 2 === 0 ? db1 : db2,
    subscriber: { id: 'u-rich', email: 'rich@example.com' },
    authorEmail: 'doc@example.com',
    authorUserId,
    ownerUserId: 'owner-1',
    pricePnc: 100,
    adminCutPnc: 25,
    now,
  })
  const richSaldo = async () => (await db1.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: 'u-rich' }))?.saldo
  assert.deepEqual(await richSub(0, null), { kind: 'author_not_found' })
  assert.equal(await richSaldo(), 500, 'a creator without an account never costs the buyer anything')
  const richRes = await Promise.all([0, 1, 2, 3, 4].map((i) => richSub(i, 'u-author')))
  assert.equal(richRes.filter((r) => r.kind === 'ok').length, 1)
  assert.equal(richRes.filter((r) => r.kind === 'already_subscribed').length, 4)
  assert.equal(await richSaldo(), 400, 'refused repeats roll their debit back')
  assert.equal((await richSub(1, 'u-author', new Date(Date.now() + 31 * 86_400_000))).kind, 'ok')
  assert.equal(await richSaldo(), 300)

  // 4. Concurrent grant vs reject on one application -> exactly one winner, consistent strStatus.
  await db1.collection(KOLEKSI_IRISAN.applications).insertOne({
    _id: 'app-race-1',
    urutan: 0,
    id: 'app-race-1',
    userId: 'u-doc',
    email: 'doc2@example.com',
    name: 'Dr Test',
    role: 'dokter',
    status: 'pending',
    at: new Date().toISOString(),
  })
  const appRes = await Promise.all(
    [true, false, true, false].map((grant, i) => decideApplicationMongo({
      client: i % 2 === 0 ? c1 : c2,
      db: i % 2 === 0 ? db1 : db2,
      actor,
      applicationId: 'app-race-1',
      grant,
    })),
  )
  assert.equal(appRes.filter((r) => r.kind === 'ok').length, 1, 'exactly one application decision wins')
  assert.equal(appRes.filter((r) => r.kind === 'already_decided').length, 3)
  const appDoc = await db1.collection(KOLEKSI_IRISAN.applications).findOne({ _id: 'app-race-1' })
  const sDoc = await db1.collection(KOLEKSI_IRISAN.settings).findOne({ _id: 'u-doc' })
  if (appDoc?.status === 'granted') {
    assert.equal(sDoc?.nilai?.strStatus, 'verified')
  } else {
    assert.equal(appDoc?.status, 'rejected')
    assert.notEqual(sDoc?.nilai?.strStatus, 'verified')
  }

  console.log('decisionSettlementMongo: PASS (all 4 multi-instance ACID race suites verified)')
} finally {
  await c1.db(dbName).dropDatabase().catch(() => {})
  await Promise.all([c1.close(), c2.close()])
}

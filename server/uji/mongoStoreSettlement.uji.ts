// Real MongoDB 7.0.43 replica-set end-to-end store.ts <-> ACID settlement test.
// Proves:
//   1. PNC_MONGO_SALES_ENABLED=0 stays fail-closed (503) even on a live replica set.
//   2. Pending debounced credit() flushes BEFORE the snapshot transaction opens.
//   3. settleSubscriptionDurable commits atomically and mirrors balance/settings/tx/audit.
//   4. Post-settlement flushStore() (simpanIrisan) does NOT overwrite committed values (zero split-brain).
//   5. A fresh child process restarting against the same replica-set DB reads back
//      exact balance/entitlement/tx and replays the same purchaseId with zero extra debit.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import { KOLEKSI_STRUK_LANGGANAN } from '../src/domains/payments/mongoTransactionSettlement.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
assert.ok(uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\?replicaSet=[A-Za-z0-9_-]+$/.test(uri),
  'explicit loopback-only synthetic Mongo replicaSet URI required')

const dbName = process.env.PANACEA_TEST_MONGO_DB || `panacea_store_tx_${randomUUID().replaceAll('-', '')}`
const user = {
  id: 'usr-store-tx-1',
  email: 'store-tx@example.invalid',
  name: 'Synthetic Tester',
  role: 'pasien' as const,
  createdAt: '2026-12-21T00:00:00.000Z',
}

process.env.MONGODB_URI = uri
process.env.MONGODB_DB = dbName
process.env.PANACEA_DATA_FILE = `${process.env.TMPDIR || '/tmp'}/panacea-store-tx-${process.pid}.json`
process.env.PNC_MONGO_SALES_ENABLED = '0'

const store = await import('../src/store.js')
const reader = new MongoClient(uri)

if (process.argv.includes('--child-verify')) {
  process.env.PNC_MONGO_SALES_ENABLED = '1'
  await store.initStore()
  assert.equal(store.modePenyimpanan(), 'mongo')
  assert.equal(store.balance(user.id), 51)
  assert.ok(typeof store.getSettings(user.id).longevitySubExpires === 'string')
  assert.equal(store.txsFor(user.id).filter((t) => t.ref === 'store_tx_happy_00001').length, 1)

  const replay = await store.settleSubscriptionDurable(user, 'plus', 'store_tx_happy_00001', 1000)
  assert.equal(replay.status, 200)
  assert.equal(replay.body.balance, 51)
  assert.equal(store.balance(user.id), 51)
  assert.equal(store.txsFor(user.id).filter((t) => t.ref === 'store_tx_happy_00001').length, 1)

  // Replay must NOT overwrite a newer balance if balance moved after the original receipt.
  store.credit(user.id, -10, 'purchase', 'synthetic later debit', 'later_debit_0001')
  assert.equal(store.balance(user.id), 41)
  await store.flushStore()
  const replayAfter = await store.settleSubscriptionDurable(user, 'plus', 'store_tx_happy_00001', 1000)
  assert.equal(replayAfter.status, 200)
  assert.equal(store.balance(user.id), 41, 'replay must never clobber newer balance')
  console.log('mongoStoreSettlement child restart verification passed')
  process.exit(0)
}

let exitCode = 0
try {
  await reader.connect()
  await store.initStore()
  assert.equal(store.modePenyimpanan(), 'mongo')

  // Seed 100 PNC using normal debounced credit().
  store.credit(user.id, 100, 'deposit', 'synthetic seed', 'seed_0001')

  // 1. Flag OFF stays fail-closed even with live Mongo replica set.
  const disabled = await store.settleSubscriptionDurable(user, 'plus', 'store_tx_off_000001', 1000)
  assert.equal(disabled.status, 503)
  assert.equal(disabled.body.error, 'atomic_subscription_storage_required')
  assert.equal(store.balance(user.id), 100)

  // 2. Flag ON flushes pending credit() first and settles atomically.
  process.env.PNC_MONGO_SALES_ENABLED = '1'
  const ok = await store.settleSubscriptionDurable(user, 'plus', 'store_tx_happy_00001', 1000)
  assert.equal(ok.status, 200)
  assert.equal(ok.body.balance, 51)
  assert.equal(store.balance(user.id), 51)
  assert.ok(typeof store.getSettings(user.id).longevitySubExpires === 'string')
  assert.equal(store.txsFor(user.id).filter((t) => t.ref === 'store_tx_happy_00001').length, 1)

  // 3. Subsequent normal simpanIrisan flush must NOT clobber committed Mongo docs.
  await store.flushStore()
  const dbR = reader.db(dbName)
  assert.equal((await dbR.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: user.id } as never))?.saldo, 51)
  const settingsDoc = await dbR.collection(KOLEKSI_IRISAN.settings).findOne({ _id: user.id } as never)
  assert.equal((settingsDoc?.nilai as Record<string, unknown>)?.longevitySubExpires, ok.body.expires)
  assert.equal(await dbR.collection(KOLEKSI_IRISAN.txs).countDocuments({ userId: user.id, ref: 'store_tx_happy_00001' }), 1)
  assert.equal(await dbR.collection(KOLEKSI_STRUK_LANGGANAN).countDocuments({ userId: user.id }), 1)

  // 4. Child-process restart verification against the exact same replica-set DB.
  execFileSync(
    process.execPath,
    ['--import', 'tsx', 'uji/mongoStoreSettlement.uji.ts', '--child-verify'],
    {
      env: { ...process.env, PANACEA_TEST_MONGO_DB: dbName, PNC_MONGO_SALES_ENABLED: '1' },
      stdio: 'inherit',
    },
  )

  console.log('mongoStoreSettlement: real MongoDB replica-set store bridge & restart test passed')
} catch (err) {
  exitCode = 1
  console.error(err)
} finally {
  await reader.db(dbName).dropDatabase().catch(() => {})
  await reader.close()
  process.exit(exitCode)
}

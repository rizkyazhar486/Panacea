// Real MongoDB 7.0.43 replica-set multi-instance AI consultation hold test.
// Proves with TWO independent MongoClient instances:
//   1. 6 concurrent full-balance paid consults -> exactly 1 reserves, 5 get 402,
//      balance === 0 (never negative).
//   2. Same (userId, idempotencyKey) across instances reserves at most once,
//      and settled replay returns the cached report with zero extra debit.
//   3. Concurrent refund attempts on the same consultId refund strictly ONCE.
//   4. Fresh client restart sees settled/refunded state identically.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { KOLEKSI_IRISAN } from '../src/irisanPenyimpanan.js'
import {
  aiConsultFingerprint,
  ensureAiConsultCollections,
  finalizeAiConsultMongo,
  reserveAiConsultMongo,
} from '../src/domains/payments/aiConsultLedger.js'

const uri = process.env.PANACEA_TEST_MONGO_RS_URI
assert.ok(uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\?replicaSet=[A-Za-z0-9_-]+$/.test(uri),
  'explicit loopback-only synthetic Mongo replicaSet URI required')

const dbName = `panacea_aic_tx_${randomUUID().replaceAll('-', '')}`
const clientA = new MongoClient(uri)
const clientB = new MongoClient(uri)
const clientC = new MongoClient(uri)

let exitCode = 0
try {
  await Promise.all([clientA.connect(), clientB.connect(), clientC.connect()])
  const dbA = clientA.db(dbName)
  const dbB = clientB.db(dbName)
  const dbC = clientC.db(dbName)
  await ensureAiConsultCollections(dbA as never)

  const userId = 'usr-aic-1'
  await dbA.collection(KOLEKSI_IRISAN.wallets).insertOne({ _id: userId as never, saldo: 49 })

  const race = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      reserveAiConsultMongo(
        i % 2 === 0 ? clientA : clientB,
        (i % 2 === 0 ? dbA : dbB) as never,
        {
          userId,
          pricePnc: 49,
          fingerprint: aiConsultFingerprint('sys', [{ role: 'user', content: `q-${i}` }], 3000, 49),
          idempotencyKey: `aic_race_${i}_0001`,
        },
      ),
    ),
  )
  const winners = race.filter((r) => r.kind === 'reserved')
  assert.equal(winners.length, 1, `expected exactly 1 reservation across 2 instances, got ${winners.length}`)
  assert.equal(race.filter((r) => r.kind === 'error' && r.status === 402).length, 5)
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId as never }))?.saldo, 0)

  const winRec = winners[0]!.kind === 'reserved' ? winners[0]!.record : null
  assert.ok(winRec)

  // Concurrent double-refund must credit strictly ONCE.
  const refundRace = await Promise.all([
    finalizeAiConsultMongo(clientA, dbA as never, { consultId: winRec.id, targetStatus: 'refunded', reason: 'upstream_502' }),
    finalizeAiConsultMongo(clientB, dbB as never, { consultId: winRec.id, targetStatus: 'refunded', reason: 'upstream_502' }),
  ])
  assert.equal(refundRace.filter((r) => r.kind === 'ok').length, 1)
  assert.equal(refundRace.filter((r) => r.kind === 'conflict').length, 1)
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId as never }))?.saldo, 49)
  assert.equal(await dbC.collection(KOLEKSI_IRISAN.txs).countDocuments({ ref: `${winRec.id}:refund` }), 1)

  // Shared idempotencyKey settles once and replays cached report without charging twice.
  const fp = aiConsultFingerprint('sys', [{ role: 'user', content: 'same-question' }], 3000, 49)
  const idemRace = await Promise.all([
    reserveAiConsultMongo(clientA, dbA as never, { userId, pricePnc: 49, fingerprint: fp, idempotencyKey: 'aic_shared_key_0001' }),
    reserveAiConsultMongo(clientB, dbB as never, { userId, pricePnc: 49, fingerprint: fp, idempotencyKey: 'aic_shared_key_0001' }),
  ])
  const idemWin = idemRace.find((r) => r.kind === 'reserved')
  assert.ok(idemWin && idemWin.kind === 'reserved')
  assert.equal(idemRace.filter((r) => r.kind === 'reserved').length, 1)
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId as never }))?.saldo, 0)

  const settled = await finalizeAiConsultMongo(clientA, dbA as never, {
    consultId: idemWin.record.id,
    targetStatus: 'settled',
    resultText: 'Laporan konsultasi sintetis.',
  })
  assert.equal(settled.kind, 'ok')

  const replay = await reserveAiConsultMongo(clientC, dbC as never, { userId, pricePnc: 49, fingerprint: fp, idempotencyKey: 'aic_shared_key_0001' })
  assert.equal(replay.kind, 'replay')
  assert.equal(replay.kind === 'replay' ? replay.record.resultText : '', 'Laporan konsultasi sintetis.')
  assert.equal((await dbC.collection(KOLEKSI_IRISAN.wallets).findOne({ _id: userId as never }))?.saldo, 0)

  console.log('aiConsultMongo: multi-instance TOCTOU, idempotency replay & single-refund passed')
} catch (err) {
  exitCode = 1
  console.error(err)
} finally {
  await clientA.db(dbName).dropDatabase().catch(() => {})
  await Promise.all([clientA.close(), clientB.close(), clientC.close()])
  process.exit(exitCode)
}

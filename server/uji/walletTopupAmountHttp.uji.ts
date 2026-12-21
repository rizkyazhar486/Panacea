// Real HTTP tests for wallet top-up amount validation, durable withdrawal
// reservation, TOCTOU concurrency, idempotency replay/conflict, ambiguous
// payout classification, and owner reconciliation RBAC + single-refund safety.
import assert from 'node:assert/strict'
import { isDefiniteCreateRejectionStatus } from '../src/iris.js'
import { startIsolatedServer } from './support/isolatedServer.ts'

// 0. Pure payout outcome classification: only unambiguous provider rejections may auto-refund.
for (const definite of [400, 401, 403, 404, 422]) {
  assert.equal(isDefiniteCreateRejectionStatus(definite), true, `HTTP ${definite} must be definite rejection`)
}
for (const uncertain of [408, 429, 500, 502, 503, 504]) {
  assert.equal(isDefiniteCreateRejectionStatus(uncertain), false, `HTTP ${uncertain} must NOT auto-refund`)
}

const ownerEmail = 'wallet-owner@localhost.test'
const running = await startIsolatedServer('wallet-topup-amount', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200)
    return r.body as { token: string }
  }
  const owner = await login(ownerEmail, 'pasien')
  const alice = await login('wallet-alice@localhost.test', 'pasien')
  const pending = async () => (await call('GET', '/api/wallet/topups', owner.token)).body.requests.length as number
  assert.equal(await pending(), 0)
  assert.equal((await call('POST', '/api/wallet/topup-request', undefined, { amountPnc: 25 })).status, 401)
  assert.equal((await call('POST', '/api/wallet/withdraw', undefined, { amountPnc: 25 })).status, 401)
  assert.equal((await call('GET', '/api/wallet/topups', alice.token)).status, 403)
  assert.equal((await call('GET', '/api/wallet/withdrawals', undefined)).status, 401)
  assert.equal((await call('GET', '/api/wallet/withdrawals', alice.token)).status, 403)
  assert.equal((await call('POST', '/api/wallet/withdrawals/wd-fake/reconcile', alice.token, { action: 'confirm_paid' })).status, 403)

  // JSON.stringify(Infinity) is null, so use Node 24's raw numeric JSON token
  // to genuinely exercise Express JSON parsing of 1e999 into Infinity.
  const rawJSON = (JSON as typeof JSON & { rawJSON(value: string): unknown }).rawJSON
  const badAmounts = [0, -5, 'abc', '', ' ', null, true, false, [], [25], {}, rawJSON('1e999'), rawJSON('-1e999'), Number.MAX_SAFE_INTEGER, 1e21]
  for (const bad of badAmounts) {
    const r = await call('POST', '/api/wallet/topup-request', alice.token, { amountPnc: bad })
    assert.equal(r.status, 400, `amount ${JSON.stringify(bad)}`)
    assert.deepEqual(r.body, { error: 'bad_amount' })
    const w = await call('POST', '/api/wallet/withdraw', alice.token, { amountPnc: bad, bank: 'BCA', accountNumber: '1', accountHolder: 'A' })
    assert.equal(w.status, 400)
    assert.deepEqual(w.body, { error: 'bad_amount' })
  }
  assert.equal(await pending(), 0, 'no request stored for refused amounts')
  await running.restart()
  assert.equal(await pending(), 0, 'refused requests must not appear after a persistence restart')

  // Reject malformed idempotency keys.
  assert.equal(
    (await call('POST', '/api/wallet/withdraw', alice.token, {
      amountPnc: 1, bank: 'BCA', accountNumber: '123', accountHolder: 'Alice', idempotencyKey: 'bad key!',
    })).status,
    400,
  )

  // Paired valid case differing only in the amount.
  const ok = await call('POST', '/api/wallet/topup-request', alice.token, { amountPnc: 25.9 })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.request.amountPnc, 25)
  assert.equal(await pending(), 1)
  await running.restart()
  const saved = await call('GET', '/api/wallet/topups', owner.token)
  assert.equal(saved.body.requests.length, 1)
  assert.equal(saved.body.requests[0].amountPnc, 25)

  // Approve Alice's 25 PNC request, then fire 5 concurrent full-balance withdrawals.
  const walletBefore = (await call('GET', '/api/wallet', alice.token)).body.balance as number
  const reqId = saved.body.requests[0].id as string
  const approved = await call('POST', '/api/wallet/topups/decide', owner.token, { id: reqId, approve: true })
  assert.equal(approved.status, 200)
  const fullBalance = walletBefore + 25
  assert.equal(approved.body.balance, fullBalance)

  const attempts = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      call('POST', '/api/wallet/withdraw', alice.token, {
        amountPnc: fullBalance,
        bank: 'BCA',
        accountNumber: '1234567890',
        accountHolder: 'Alice Test',
        idempotencyKey: `wd_race_key_${idx}_0001`,
      }),
    ),
  )
  const okRes = attempts.filter((r) => r.status === 200)
  const refusedCount = attempts.filter((r) => r.status === 409 || r.status === 400).length
  assert.equal(okRes.length, 1, `expected exactly 1 withdrawal to succeed, got statuses=${attempts.map((a) => a.status).join(',')}`)
  assert.equal(refusedCount, 4, `expected 4 concurrent withdrawals refused, got statuses=${attempts.map((a) => a.status).join(',')}`)
  const winningId = okRes[0]!.body.withdrawalId as string
  const winningKey = attempts[attempts.indexOf(okRes[0]!)] ? `wd_race_key_${attempts.indexOf(okRes[0]!)}_0001` : ''

  const walletAfter = await call('GET', '/api/wallet', alice.token)
  assert.equal(walletAfter.body.balance, 0, 'balance must never drop below zero')
  await running.restart()
  const walletAfterRestart = await call('GET', '/api/wallet', alice.token)
  assert.equal(walletAfterRestart.body.balance, 0, 'balance must remain 0 after restart')

  // Replay with same idempotency key after restart -> returns same withdrawalId, zero extra debit.
  const replay = await call('POST', '/api/wallet/withdraw', alice.token, {
    amountPnc: fullBalance,
    bank: 'BCA',
    accountNumber: '1234567890',
    accountHolder: 'Alice Test',
    idempotencyKey: winningKey,
  })
  assert.equal(replay.status, 200)
  assert.equal(replay.body.withdrawalId, winningId)
  assert.equal(replay.body.replayed, true)
  assert.equal(replay.body.balance, 0)

  // Same idempotency key with different bank/amount -> 409 conflict.
  const conflict = await call('POST', '/api/wallet/withdraw', alice.token, {
    amountPnc: 1,
    bank: 'BNI',
    accountNumber: '9999999999',
    accountHolder: 'Alice Test',
    idempotencyKey: winningKey,
  })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error, 'idempotency_key_conflict')

  // Owner reconciliation: refund requires mandatory reason; concurrent double-refunds refund strictly ONCE.
  const listRes = await call('GET', '/api/wallet/withdrawals', owner.token)
  assert.equal(listRes.status, 200)
  assert.equal(listRes.body.withdrawals.length, 1)
  assert.equal(listRes.body.withdrawals[0].id, winningId)

  assert.equal(
    (await call('POST', `/api/wallet/withdrawals/${winningId}/reconcile`, owner.token, { action: 'confirm_failed_refund' })).status,
    400,
    'refund without reason must be rejected',
  )
  const reconRace = await Promise.all([
    call('POST', `/api/wallet/withdrawals/${winningId}/reconcile`, owner.token, {
      action: 'confirm_failed_refund',
      reason: 'manual transfer not sent',
    }),
    call('POST', `/api/wallet/withdrawals/${winningId}/reconcile`, owner.token, {
      action: 'confirm_failed_refund',
      reason: 'manual transfer not sent',
    }),
  ])
  assert.equal(reconRace.filter((r) => r.status === 200).length, 1, 'exactly 1 reconcile refund may succeed')
  assert.equal(reconRace.filter((r) => r.status === 409).length, 1, 'duplicate reconcile refund must return 409')
  assert.equal((await call('GET', '/api/wallet', alice.token)).body.balance, fullBalance)
  await running.restart()
  assert.equal((await call('GET', '/api/wallet', alice.token)).body.balance, fullBalance)
  assert.equal(
    (await call('POST', `/api/wallet/withdrawals/${winningId}/reconcile`, owner.token, {
      action: 'confirm_paid',
    })).status,
    409,
    'already-refunded withdrawal cannot transition to processed',
  )

  console.log('wallet top-up amount, concurrent withdraw TOCTOU, idempotency & reconciliation HTTP: ok')
} finally {
  await running.stop()
}

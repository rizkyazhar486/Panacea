// Real HTTP tests: a creator subscription may only debit PNC when the creator has an account
// and the subscriber has no active subscription to that creator. Every refusal leaves all balances unchanged.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const ownerEmail = 'creator-owner@localhost.test'
const running = await startIsolatedServer('creator-subscribe', ownerEmail)
try {
  const { call } = running
  const login = async (email: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role: 'pasien', name: email })
    assert.equal(r.status, 200)
    return (r.body as { token: string }).token
  }
  const owner = await login(ownerEmail)
  const reader = await login('creator-reader@localhost.test')
  const author = await login('creator-author@localhost.test')
  const saldo = async (token: string) => (await call('GET', '/api/wallet', token)).body.balance as number
  const subscribe = (authorEmail: string) => call('POST', '/api/creator/subscribe', reader, { authorEmail })

  // Fund the reader with enough for three subscriptions, so a refusal below is never a balance refusal.
  const { price } = (await call('GET', '/api/creator/subs', reader)).body as { price: number }
  const req = await call('POST', '/api/wallet/topup-request', reader, { amountPnc: price * 3 })
  assert.equal(req.status, 200)
  assert.equal((await call('POST', '/api/wallet/topups/decide', owner, { id: req.body.request.id, approve: true })).status, 200)
  const awal = [await saldo(reader), await saldo(author), await saldo(owner)] as const

  // Refused: no account behind the address. Nothing is debited, no commission is paid, no subscription is stored.
  const unknown = await subscribe('no-such-creator@localhost.test')
  assert.equal(unknown.status, 404)
  assert.deepEqual(unknown.body, { error: 'author_not_found' })
  assert.deepEqual([await saldo(reader), await saldo(author), await saldo(owner)], awal)
  assert.deepEqual((await call('GET', '/api/creator/subs', reader)).body.authors, [])

  // Accepted: the same request, differing only in that the creator exists. PNC is conserved.
  const ok = await subscribe('creator-author@localhost.test')
  assert.equal(ok.status, 200)
  assert.equal(ok.body.authorCut + ok.body.adminCut, price)
  const setelah = [await saldo(reader), await saldo(author), await saldo(owner)] as const
  assert.deepEqual(setelah, [awal[0] - price, awal[1] + ok.body.authorCut, awal[2] + ok.body.adminCut])

  // Refused: already active. Five concurrent repeats and one after a restart never charge again.
  const ulang = await Promise.all(Array.from({ length: 5 }, () => subscribe('Creator-Author@localhost.test')))
  await running.restart()
  ulang.push(await subscribe('creator-author@localhost.test'))
  for (const r of ulang) {
    assert.equal(r.status, 409)
    assert.deepEqual(r.body, { error: 'already_subscribed', expires: ok.body.expires })
  }
  assert.deepEqual([await saldo(reader), await saldo(author), await saldo(owner)], setelah)
  assert.deepEqual((await call('GET', '/api/creator/subs', reader)).body.authors, ['creator-author@localhost.test'])

  console.log('creator subscribe HTTP: unknown creator refused, PNC conserved, no double charge: ok')
} finally {
  await running.stop()
}

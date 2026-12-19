// Plus / Pro subscriptions over real HTTP, paid from the PNC wallet.
// Money path: exact debit, refusal changes nothing, renewal stacks onto paid days, no cross-account grant,
// and the client can still not write the expiry itself. Synthetic accounts; top-ups use the owner-approval route.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'
import { decidePurchase, entitlementsFrom, extendExpiry, planPricePnc, SUBSCRIPTION_PLANS } from '../src/domains/payments/subscriptions.ts'

// --- pure rules ---------------------------------------------------------
const now = new Date('2027-01-10T00:00:00.000Z')
assert.equal(planPricePnc(SUBSCRIPTION_PLANS.plus, 1000), 49)
assert.equal(planPricePnc(SUBSCRIPTION_PLANS.pro, 1000), 199)
assert.equal(planPricePnc(SUBSCRIPTION_PLANS.plus, 0), undefined, 'zero rate is misconfiguration, not a free plan')
assert.equal(planPricePnc(SUBSCRIPTION_PLANS.plus, 3000), undefined, 'non-whole token price is refused, never rounded down')
assert.equal(extendExpiry(undefined, now, 30), '2027-02-09T00:00:00.000Z', 'no period: starts now')
assert.equal(extendExpiry('2027-01-01T00:00:00.000Z', now, 30), '2027-02-09T00:00:00.000Z', 'lapsed period: starts now')
assert.equal(extendExpiry('2027-01-20T00:00:00.000Z', now, 30), '2027-02-19T00:00:00.000Z', 'active period: paid days are kept')
assert.equal(extendExpiry('not-a-date', now, 30), '2027-02-09T00:00:00.000Z', 'garbage expiry: starts now')
assert.equal(entitlementsFrom({}, now).tier, 'free')
assert.equal(entitlementsFrom({ longevitySubExpires: '2027-01-11T00:00:00.000Z' }, now).tier, 'plus')
assert.equal(entitlementsFrom({ longevitySubExpires: '2027-01-09T00:00:00.000Z' }, now).tier, 'free', 'expired Plus is not Plus')
const proOnly = entitlementsFrom({ chronicSubExpires: '2027-01-11T00:00:00.000Z' }, now)
assert.equal(proOnly.tier, 'pro'); assert.equal(proOnly.plus.active, true, 'Pro includes Plus')
assert.equal(entitlementsFrom({ chronicLifetime: true }, now).pro.active, true)
assert.equal(entitlementsFrom({ chronicLifetime: 'true' }, now).pro.active, false, 'only a real boolean grants lifetime')
assert.deepEqual(decidePurchase({ plan: 'gold', balancePnc: 999, tokenToIdr: 1000, settings: {}, now }), { ok: false, status: 400, error: 'unknown_plan' })
assert.deepEqual(decidePurchase({ plan: 'plus', balancePnc: 48, tokenToIdr: 1000, settings: {}, now }), { ok: false, status: 402, error: 'insufficient_balance', pricePnc: 49, balance: 48 })
assert.deepEqual(decidePurchase({ plan: 'pro', balancePnc: 999, tokenToIdr: 1000, settings: { chronicLifetime: true }, now }), { ok: false, status: 409, error: 'lifetime_already_covers_pro' })
assert.equal(decidePurchase({ plan: 'plus', balancePnc: 49, tokenToIdr: 1000, settings: {}, now }).ok, true, 'exact balance is enough')

for (const settings of [{ chronicLifetime: true }, { chronicSubExpires: '2027-02-10T00:00:00.000Z' }, { chronicSubExpires: '2027-01-10T00:00:00.001Z' }]) {
  assert.deepEqual(decidePurchase({ plan: 'plus', balancePnc: 49, tokenToIdr: 1000, settings, now }),
    { ok: false, status: 409, error: 'pro_already_covers_plus' })
}
assert.equal(decidePurchase({ plan: 'plus', balancePnc: 49, tokenToIdr: 1000, settings: { chronicSubExpires: now.toISOString() }, now }).ok, true)

// Mirror the store's serialized settings limit. The expiry must fit before a debit.
for (const plan of ['plus','pro'] as const) {
  const input = { plan, balancePnc: 199, tokenToIdr: 1000, now }
  const empty = { memo:'', [SUBSCRIPTION_PLANS[plan].settingKey]:extendExpiry(undefined,now,30) }
  const exact = 'x'.repeat(256 * 1024 - JSON.stringify(empty).length)
  assert.equal(decidePurchase({ ...input, settings:{ memo:exact } }).ok,true)
  assert.deepEqual(decidePurchase({ ...input, settings:{ memo:exact+'x' } }),
    { ok:false, status:409, error:'subscription_settings_full' })
  assert.equal(decidePurchase({ ...input, settings:{ ...empty, memo:exact } }).ok,true)
}

// --- real HTTP ------------------------------------------------------------
const ownerEmail = 'subs-owner@localhost.test'
const running = await startIsolatedServer('subscriptions', ownerEmail)
try {
  const { call } = running
  const login = async (email: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role: 'pasien', name: email })
    assert.equal(r.status, 200, `login ${email}`)
    return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail)
  const buyer = await login('subs-buyer@localhost.test')
  const other = await login('subs-other@localhost.test')
  const me = async (t: string) => (await call('GET', '/api/subscriptions/me', t)).body
  const buy = (t: string, plan: unknown) => call('POST', '/api/subscriptions/purchase-pnc', t, { plan })
  const wallet = async (t: string) => JSON.stringify((await call('GET', '/api/wallet', t)).body)
  const topUp = async (t: string, amountPnc: number) => {
    const req = await call('POST', '/api/wallet/topup-request', t, { amountPnc })
    assert.equal(req.status, 200)
    const decided = await call('POST', '/api/wallet/topups/decide', owner.token, { id: req.body.request.id, approve: true })
    assert.equal(decided.status, 200); return decided.body.balance as number
  }
  const WELCOME_PNC = 25

  // 1. Anonymous callers are refused.
  assert.equal((await call('GET', '/api/subscriptions/me')).status, 401)
  assert.equal((await call('POST', '/api/subscriptions/purchase-pnc', undefined, { plan: 'plus' })).status, 401)

  // 2. A new account is free tier and sees the plan catalog with PNC prices.
  const start = await me(buyer.token)
  assert.equal(start.tier, 'free'); assert.equal(start.balance, WELCOME_PNC)
  assert.deepEqual(start.plans.map((p: { id: string; pricePnc: number }) => [p.id, p.pricePnc]), [['plus', 49], ['pro', 199]])

  // 3. The client still cannot grant itself a plan through settings (server-owned key).
  await call('PUT', '/api/settings', buyer.token, { longevitySubExpires: '2099-01-01T00:00:00.000Z', chronicLifetime: true })
  assert.equal((await me(buyer.token)).tier, 'free', 'self-written expiry is ignored')

  // 4. Unknown plan and short balance are refused and change nothing.
  const before = await wallet(buyer.token)
  assert.equal((await buy(buyer.token, 'gold')).status, 400)
  const short = await buy(buyer.token, 'plus')
  assert.equal(short.status, 402); assert.deepEqual(short.body, { error: 'insufficient_balance', pricePnc: 49, balance: WELCOME_PNC })
  assert.equal(await wallet(buyer.token), before, 'refusal writes no transaction')
  assert.equal((await me(buyer.token)).tier, 'free')

  // A valid settings record may have no room for a new entitlement.
  const full = await login('subs-full@localhost.test')
  await topUp(full.token, 199)
  const initial = (await call('GET', '/api/settings', full.token)).body.settings ?? {}
  const room = 256 * 1024 - JSON.stringify({ ...initial, memo:'' }).length
  const filled = await call('PUT','/api/settings',full.token,{ settings:{ memo:'x'.repeat(room) } })
  assert.equal(filled.status,200)
  const untouched = await wallet(full.token)
  for (const plan of ['plus','pro']) {
    const rejected = await buy(full.token,plan)
    assert.equal(rejected.status,409)
    assert.equal(rejected.body.error,'subscription_settings_full')
    assert.equal(await wallet(full.token), untouched)
    assert.equal((await me(full.token)).tier,'free')
  }

  // 5. Top up to exactly 49 PNC: Plus is bought once, the wallet is debited exactly, Plus is active ~30 days.
  assert.equal(await topUp(buyer.token, 49 - WELCOME_PNC), 49)
  const t0 = Date.now()
  const plus = await buy(buyer.token, 'plus')
  assert.equal(plus.status, 200); assert.equal(plus.body.balance, 0); assert.equal(plus.body.tier, 'plus')
  const firstExp = Date.parse(plus.body.expires)
  assert.ok(Math.abs(firstExp - (t0 + 30 * 86_400_000)) < 60_000, 'Plus runs 30 days from now')

  // 6. Renewing while active stacks onto the paid period instead of restarting it.
  await topUp(buyer.token, 49)
  const renew = await buy(buyer.token, 'plus')
  assert.equal(renew.status, 200)
  assert.equal(Date.parse(renew.body.expires) - firstExp, 30 * 86_400_000, 'second month starts where the first ends')

  // 7. Pro at 199 PNC: one short is refused, exact is accepted, Pro includes Plus.
  await topUp(buyer.token, 198)
  assert.equal((await buy(buyer.token, 'pro')).status, 402)
  await topUp(buyer.token, 1)
  const pro = await buy(buyer.token, 'pro')
  assert.equal(pro.status, 200); assert.equal(pro.body.tier, 'pro'); assert.equal(pro.body.plus.active, true); assert.equal(pro.body.balance, 0)

  const covered = await buy(buyer.token, 'plus')
  assert.equal(covered.status, 409)
  assert.equal(covered.body.error, 'pro_already_covers_plus')
  assert.deepEqual((await me(buyer.token)).plus, pro.body.plus)
  assert.equal((await me(buyer.token)).balance, 0)

  // 8. Nothing leaked to another account.
  const o = await me(other.token)
  assert.equal(o.tier, 'free'); assert.equal(o.balance, WELCOME_PNC)

  // 9. The entitlement survives a restart (persisted server-side, not in the browser).
  await running.restart()
  assert.equal((await me(buyer.token)).tier, 'pro')

  console.log('subscriptionsHttp: pure pricing/expiry rules, 401 anonymous, settings self-grant ignored, 400/402 refusals change nothing, exact debit, renewal stacks, Pro includes Plus, no cross-account grant, survives restart; passed')
} finally {
  await running.stop()
}

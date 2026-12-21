import assert from 'node:assert/strict'
import { reconcileSubscription } from '../finance/reconcile-subscription.mts'

const now = new Date('2026-01-01T00:00:00.000Z')
const purchaseId = 'synthetic-test-0001'
const intent = { userId: 'a', purchaseId, plan: 'plus' as const, tokenToIdr: 1000, now }
const before = { wallets: { a: 225, b: 40 }, settings: { b: {} }, txs: [{ id: 'old', userId: 'b', ref: purchaseId }] }
const expires = '2026-01-31T00:00:00.000Z'
const key = JSON.stringify(['a', purchaseId])
const receipt = { ok: true, plan: 'plus', purchaseId, expires, balance: 176, tier: 'plus',
  plus: { active: true, expires }, pro: { active: false, expires: null, lifetime: false } }
const tx = { id: 'tx', userId: 'a', ref: purchaseId, amountPnc: -49, type: 'purchase' }
const event = { id: 'event', userId: 'a', action: 'subscription.purchase',
  target: ['plus', 49, expires, purchaseId].join(' · ') }
const after = { wallets: { a: 176, b: 40 }, settings: { a: { longevitySubExpires: expires }, b: {} },
  txs: [tx, ...before.txs], audit: [event], subscriptionReceipts: { [key]: receipt } }
const original = structuredClone({ before, after })
const check = (patch: Partial<typeof after>) => reconcileSubscription(before, { ...after, ...patch }, intent)
assert.deepEqual(check({}), [])
assert.deepEqual(check({ wallets: { a: 127, b: 40 } }), ['wallet'])
assert.deepEqual(check({ wallets: { a: 176, b: 39 } }), ['wallet'])
assert.deepEqual(check({ txs: [tx, ...after.txs] }), ['debit'])
assert.deepEqual(check({ txs: [tx] }), ['debit'])
assert.deepEqual(check({ txs: [{ ...tx, id: 'old' }, ...before.txs] }), ['debit'])
assert.deepEqual(check({ txs: [{ ...tx, userId: 'b' }, ...before.txs] }), ['debit'])
assert.deepEqual(check({ audit: [] }), ['audit'])
assert.deepEqual(check({ audit: [event, event] }), ['audit'])
assert.deepEqual(check({ settings: { ...after.settings, a: { longevitySubExpires: now.toISOString() } } }), ['entitlement'])
assert.deepEqual(check({ subscriptionReceipts: {} }), ['receipt'])
assert.deepEqual(check({ subscriptionReceipts: { [key]: { ...receipt, balance: 225 } } }), ['receipt'])
assert.deepEqual(reconcileSubscription(after, after, intent), ['prior_intent'])
assert.deepEqual(reconcileSubscription(before, after, { ...intent, tokenToIdr: 0 }), ['purchase_disallowed'])
assert.deepEqual(reconcileSubscription(before, after, { ...intent, now: new Date(NaN) }), ['invalid_input'])
assert.deepEqual({ before, after }, original)
console.log('reconcile-subscription: ok')

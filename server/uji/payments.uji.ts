import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { activateChronic, createPayment, evaluatePaymentNotification, normalizeTopUpPnc, orderStatus, verifyPaymentSignature, visibleOrderStatus } from '../src/domains/payments/payments'
import { getSettings, saveSettings } from '../src/store'

const ownOrder = { userId: 'user-a', status: 'pending' as const }
const paidOrder = { userId: 'user-a', status: 'paid' as const }
const foreignOrder = { userId: 'user-b', status: 'failed' as const }

assert.equal(visibleOrderStatus(ownOrder, 'user-a'), 'pending')
assert.equal(visibleOrderStatus(paidOrder, 'user-a'), 'paid')
assert.equal(visibleOrderStatus(foreignOrder, 'user-a'), undefined)
assert.equal(visibleOrderStatus(undefined, 'user-a'), undefined)

assert.equal(normalizeTopUpPnc(1, 1000), 1)
assert.equal(normalizeTopUpPnc(12.9, 1000), 12)
assert.equal(normalizeTopUpPnc('25', 1000), 25)
for (const value of [true, false, [], [25], {}, null, undefined, '', ' ', '1e999']) {
  assert.equal(normalizeTopUpPnc(value, 1000), undefined)
}
for (let amount = 1; amount <= 1000; amount++) {
  assert.equal(normalizeTopUpPnc(String(amount), 1000), amount)
  assert.equal(normalizeTopUpPnc(amount + 0.9, 1000), amount, 'existing floor compatibility remains')
}
assert.equal(normalizeTopUpPnc(0, 1000), undefined)
assert.equal(normalizeTopUpPnc(-1, 1000), undefined)
assert.equal(normalizeTopUpPnc(Number.POSITIVE_INFINITY, 1000), undefined)
assert.equal(normalizeTopUpPnc(Number.NaN, 1000), undefined)
assert.equal(normalizeTopUpPnc(Number.MAX_SAFE_INTEGER, 1000), undefined)
assert.equal(normalizeTopUpPnc(100, 0), undefined)
assert.equal(normalizeTopUpPnc(100, Number.POSITIVE_INFINITY), undefined)

let statusCode = 200
let responseBody: unknown
const res = {
  status(code: number) { statusCode = code; return this },
  json(body: unknown) { responseBody = body; return this },
}

orderStatus({ headers: {}, cookies: {}, params: { orderId: 'PMD-unknown' } } as any, res as any)
assert.equal(statusCode, 401)
assert.deepEqual(responseBody, { error: 'unauthorized' })

const serverKey = 'test-midtrans-server-key'
const signedBody = {
  order_id: 'PMD-test-1',
  status_code: '200',
  gross_amount: '10000.00',
  signature_key: crypto
    .createHash('sha512')
    .update('PMD-test-1' + '200' + '10000.00' + serverKey)
    .digest('hex'),
}
assert.equal(verifyPaymentSignature(signedBody, serverKey), true)
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: signedBody.signature_key.toUpperCase() }, serverKey), true)
assert.equal(verifyPaymentSignature({ ...signedBody, gross_amount: '9999.00' }, serverKey), false)
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: signedBody.signature_key.slice(2) }, serverKey), false)
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: 'z'.repeat(128) }, serverKey), false)
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: '' }, serverKey), false)
// Empty/blank serverKey MUST fail closed even if a forged digest matches ''.
const emptyKeyDigest = crypto.createHash('sha512').update('PMD-test-1' + '200' + '10000.00' + '').digest('hex')
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: emptyKeyDigest }, ''), false)
assert.equal(verifyPaymentSignature({ ...signedBody, signature_key: emptyKeyDigest }, '   '), false)

// Prototype property names must never be accepted as fixed-price purposes.
let protoStatus = 200
let protoBody: unknown
await createPayment(
  { user: { id: 'user-proto', email: 'proto@example.invalid', name: 'Proto' }, body: { purpose: 'constructor', amountPnc: 0 } } as any,
  { status(c: number) { protoStatus = c; return this }, json(b: unknown) { protoBody = b; return this } } as any,
)
assert.equal(protoStatus, 400)
assert.deepEqual(protoBody, { error: 'invalid_amount' })

// Early renewal of chronic_monthly extends from existing expiry instead of losing paid days.
const renewalUser = 'user-renewal-test'
const baseNow = new Date('2026-12-21T00:00:00.000Z')
const existingExpiry = new Date('2027-01-10T00:00:00.000Z').toISOString()
saveSettings(renewalUser, { chronicSubExpires: existingExpiry })
activateChronic(renewalUser, 'chronic_monthly', baseNow)
const expectedExtended = new Date(Date.parse(existingExpiry) + 30 * 86400000).toISOString()
assert.equal(getSettings(renewalUser).chronicSubExpires, expectedExtended)

const pending = { amountIdr: 10000, status: 'pending' as const }
const paid = { amountIdr: 10000, status: 'paid' as const }

assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'settlement',
    status_code: '200',
    gross_amount: '10000.00',
    fraud_status: 'accept',
  }, pending),
  { action: 'fulfill' },
)

assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'capture',
    status_code: '200',
    gross_amount: '10000',
    fraud_status: 'ACCEPT',
  }, pending),
  { action: 'fulfill' },
)

// Some low-risk payment methods do not return fraud_status. Midtrans permits
// success evaluation without the field, provided the other success gates pass.
assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'settlement',
    status_code: '200',
    gross_amount: '10000.00',
  }, pending),
  { action: 'fulfill' },
)

assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'capture',
    status_code: '201',
    gross_amount: '10000.00',
    fraud_status: 'accept',
  }, pending),
  { action: 'reject', status: 409, error: 'invalid_status_code' },
)

assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'settlement',
    status_code: '200',
    gross_amount: '9999.00',
    fraud_status: 'accept',
  }, pending),
  { action: 'reject', status: 409, error: 'amount_mismatch' },
)

assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'settlement',
    status_code: '200',
    gross_amount: 'not-a-number',
    fraud_status: 'accept',
  }, pending),
  { action: 'reject', status: 409, error: 'amount_mismatch' },
)

for (const fraudStatus of ['challenge', 'deny']) {
  assert.deepEqual(
    evaluatePaymentNotification({
      transaction_status: 'capture',
      status_code: '200',
      gross_amount: '10000.00',
      fraud_status: fraudStatus,
    }, pending),
    { action: 'reject', status: 409, error: 'fraud_not_accepted' },
  )
}

// Idempotence and out-of-order safety: a repeated success is a no-op, and a
// delayed deny/cancel/expire must never downgrade a fulfilled order.
assert.deepEqual(
  evaluatePaymentNotification({
    transaction_status: 'settlement',
    status_code: '200',
    gross_amount: '10000.00',
    fraud_status: 'accept',
  }, paid),
  { action: 'ignore' },
)

for (const transactionStatus of ['deny', 'cancel', 'expire']) {
  assert.deepEqual(
    evaluatePaymentNotification({ transaction_status: transactionStatus }, paid),
    { action: 'ignore' },
  )
  assert.deepEqual(
    evaluatePaymentNotification({ transaction_status: transactionStatus }, pending),
    { action: 'fail' },
  )
}

assert.deepEqual(
  evaluatePaymentNotification({ transaction_status: 'pending' }, pending),
  { action: 'ignore' },
)

console.log('Payment ownership, amount normalization, constant-time signature, amount, fraud, idempotence, and out-of-order webhook boundaries verified.')

// Clinical Calculators paywall over real HTTP (free first 50, 500 PNC once, no double charge).
await import("./calculatorPaywallHttp.uji.js")

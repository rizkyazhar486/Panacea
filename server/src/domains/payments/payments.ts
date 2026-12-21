import type { Request, Response } from 'express'
import crypto from 'node:crypto'
// midtrans-client is CommonJS
import midtransClient from 'midtrans-client'
import { config, features } from '../../config.js'
import { currentUser } from '../../auth.js'
import {
  createOrder,
  failPaymentOrderDurable,
  flushStore,
  getOrder,
  getOrderDurable,
  getSettings,
  setOrderStatus,
  settlePaymentOrderDurable,
  getUser,
  saveSettings,
  isEarlyAdopter,
  EARLY_ADOPTER_DISCOUNT,
  CLINICAL_CALC_PRICE_IDR,
  type Order,
  type User,
} from '../../store.js'
import { notify } from '../push/push.js'
import { sendReceipt } from '../identity/email.js'
import { extendExpiry } from './subscriptions.js'

// Fixed-price purposes (IDR) — paid directly, not priced per-PNC.
const FIXED_PRICE: Record<string, number> = {
  chronic_monthly: 199000,
  chronic_lifetime: 19900000,
  clinical_calc_unlock: CLINICAL_CALC_PRICE_IDR,
}

// Activate a chronic subscription in the user's server-side settings.
export function activateChronic(userId: string, purpose: string, now = new Date()) {
  if (purpose === 'chronic_lifetime') saveSettings(userId, { chronicLifetime: true })
  else if (purpose === 'chronic_monthly') {
    const current = getSettings(userId).chronicSubExpires
    saveSettings(userId, { chronicSubExpires: extendExpiry(current, now, 30) })
  }
}

// Emit side-effect notifications ONLY after an atomic order transition from non-paid -> paid.
function notifyFulfilledOrder(order: { id: string; userId: string; amountPnc: number; amountIdr: number; method: string; purpose?: string }) {
  if (order.purpose === 'clinical_calc_unlock') {
    notify(order.userId, { title: 'Kalkulator Klinis terbuka ✅', body: 'Akses penuh ke 34 kalkulator klinis telah aktif.', url: './#/clinical-calculators' }, 'notifTransactions').catch(() => {})
  } else if (order.purpose && order.purpose.startsWith('chronic')) {
    notify(order.userId, { title: 'Subscription active ✅', body: 'Your Chronic & Longevity monitoring is now active.', url: './#/nutrition' }, 'notifTransactions').catch(() => {})
  } else {
    notify(order.userId, { title: 'Payment received ✅', body: `${order.amountPnc} PNC has been added to your balance.`, url: './#/billing' }, 'notifTransactions').catch(() => {})
    const payer = getUser(order.userId)
    if (payer) sendReceipt(payer.email, payer.name, order.amountPnc, order.amountIdr, order.method).catch(() => {})
  }
}

const snap = features.paymentsLive
  ? new (midtransClient as any).Snap({
      isProduction: config.midtrans.isProduction,
      serverKey: config.midtrans.serverKey,
      clientKey: config.midtrans.clientKey,
    })
  : null

// Map our UI method to Midtrans enabled_payments channels.
function channels(method: string): string[] {
  if (method === 'QRIS') return ['gopay', 'qris', 'shopeepay']
  if (method === 'Virtual Account') return ['bca_va', 'bni_va', 'bri_va', 'permata_va', 'echannel']
  return ['credit_card'] // Visa / Mastercard
}

/**
 * Preserve the existing integer-floor behavior for ordinary numeric top-ups,
 * but fail closed before persistence when coercion produces a non-finite value
 * or when the PNC/IDR multiplication would leave JavaScript's safe-integer
 * range. Fixed-price purchases bypass this helper because their IDR amount is
 * server-owned.
 */
export function normalizeTopUpPnc(value: unknown, tokenToIdr: number): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  if (typeof value === 'string' && value.trim() === '') return undefined
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric < 1) return undefined
  const pnc = Math.floor(numeric)
  if (!Number.isSafeInteger(pnc)) return undefined
  if (!Number.isFinite(tokenToIdr) || tokenToIdr <= 0) return undefined
  if (!Number.isSafeInteger(pnc * tokenToIdr)) return undefined
  return pnc
}

export async function createPayment(req: Request, res: Response) {
  const user = (req as Request & { user: User }).user
  const { amountPnc, method, purpose } = req.body as { amountPnc?: number; method?: string; purpose?: string }
  const isFixed = typeof purpose === 'string' && Object.hasOwn(FIXED_PRICE, purpose)
  const normalizedPnc = isFixed ? 0 : normalizeTopUpPnc(amountPnc, config.tokenToIdr)
  if (normalizedPnc === undefined) return res.status(400).json({ error: 'invalid_amount' })
  const pnc = normalizedPnc
  const baseIdr = isFixed ? FIXED_PRICE[purpose!] : pnc * config.tokenToIdr
  // Early-adopter promo: first 25 emails get 75% off everything (PNC still full).
  const early = isEarlyAdopter(user.id)
  const amountIdr = early ? Math.max(1000, Math.round(baseIdr * (1 - EARLY_ADOPTER_DISCOUNT))) : baseIdr
  const orderId = 'PMD-' + crypto.randomBytes(8).toString('hex')
  createOrder({ id: orderId, userId: user.id, amountPnc: pnc, amountIdr, method: method || 'QRIS', status: 'pending', createdAt: new Date().toISOString(), purpose: isFixed ? purpose! : 'topup' })
  // Flush order durably before handing the payment token to the client/gateway so
  // webhooks arriving on another instance can always locate and settle it atomically.
  await flushStore().catch(() => {})

  if (!snap) {
    // Mock mode: frontend calls /confirm to simulate a successful gateway callback.
    return res.json({ live: false, orderId, amountPnc: pnc, amountIdr, method, mock: true })
  }
  try {
    const fixedLabel: Record<string, string> = {
      chronic_lifetime: 'Pemantauan Kronis Lifetime',
      chronic_monthly: 'Pemantauan Kronis 30 hari',
      clinical_calc_unlock: 'Buka Kalkulator Klinis',
    }
    const itemName = (isFixed ? fixedLabel[purpose!] : `${pnc} PanaceaToken`) + (early ? ' (Diskon 75% Early Bird)' : '')
    // Single item priced at the (possibly discounted) total so Midtrans totals match.
    const item = { id: isFixed ? purpose! : 'PNC', price: amountIdr, quantity: 1, name: itemName }
    const tx = await snap.createTransaction({
      transaction_details: { order_id: orderId, gross_amount: amountIdr },
      enabled_payments: channels(method || 'QRIS'),
      customer_details: { email: user.email, first_name: user.name },
      item_details: [item],
    })
    res.json({ live: true, orderId, token: tx.token, redirectUrl: tx.redirect_url, clientKey: config.midtrans.clientKey })
  } catch {
    setOrderStatus(orderId, 'failed')
    res.status(502).json({ error: 'midtrans_error' })
  }
}

// Mock-only: simulate a successful payment callback (no real gateway).
export async function confirmPayment(req: Request, res: Response) {
  const user = (req as Request & { user: User }).user
  const { orderId } = req.body as { orderId?: string }
  const order = orderId ? await getOrderDurable(orderId) : undefined
  if (!order || order.userId !== user.id) return res.status(404).json({ error: 'order_not_found' })
  if (snap) return res.status(400).json({ error: 'use_real_gateway' })
  const settled = await settlePaymentOrderDurable(order.id)
  if (settled.kind === 'error') return res.status(settled.status).json({ error: settled.error })
  if (settled.kind === 'not_found') return res.status(404).json({ error: 'order_not_found' })
  if (settled.kind === 'settled') notifyFulfilledOrder(settled.order)
  res.json({ ok: true, status: 'paid' })
}

type PaymentNotificationOrder = Pick<Order, 'amountIdr' | 'status'>
export type PaymentNotificationDecision =
  | { action: 'fulfill' }
  | { action: 'fail' }
  | { action: 'ignore' }
  | { action: 'reject'; status: 400 | 409; error: 'invalid_status_code' | 'amount_mismatch' | 'fraud_not_accepted' }

/**
 * Pure webhook-state gate. Signature verification happens separately in the
 * HTTP handler; this function checks whether an authenticated notification is
 * actually safe to fulfill against the order Panacea created.
 *
 * Midtrans documents successful delivery as transaction_status settlement (or
 * capture for card), status_code 200, and fraud_status=accept when the field is
 * present. We additionally require the signed gross_amount to match the local
 * order amount, and never downgrade an already-paid order when delayed failure
 * notifications arrive out of order.
 */
export function evaluatePaymentNotification(
  body: Record<string, string>,
  order: PaymentNotificationOrder,
): PaymentNotificationDecision {
  const transactionStatus = String(body.transaction_status ?? '').trim().toLowerCase()
  const success = transactionStatus === 'settlement' || transactionStatus === 'capture'

  if (success) {
    if (String(body.status_code ?? '').trim() !== '200') {
      return { action: 'reject', status: 409, error: 'invalid_status_code' }
    }

    const grossAmount = Number(body.gross_amount)
    if (!Number.isFinite(grossAmount) || Math.abs(grossAmount - order.amountIdr) > 0.005) {
      return { action: 'reject', status: 409, error: 'amount_mismatch' }
    }

    const fraudStatus = String(body.fraud_status ?? '').trim().toLowerCase()
    if (fraudStatus && fraudStatus !== 'accept') {
      return { action: 'reject', status: 409, error: 'fraud_not_accepted' }
    }

    if (order.status === 'paid') return { action: 'ignore' }
    return { action: 'fulfill' }
  }

  if (['deny', 'cancel', 'expire'].includes(transactionStatus)) {
    // Midtrans notes notifications can arrive out of order. A delayed failure
    // event must never roll a fulfilled order back to failed.
    if (order.status === 'paid') return { action: 'ignore' }
    return { action: 'fail' }
  }

  return { action: 'ignore' }
}

/**
 * Verify Midtrans' documented SHA-512 notification signature without a
 * data-dependent string comparison. Invalid/malformed signatures fail closed
 * before timingSafeEqual, which requires equal-length buffers.
 */
export function verifyPaymentSignature(body: Record<string, string>, serverKey: string): boolean {
  if (typeof serverKey !== 'string' || serverKey.trim() === '') return false
  const provided = String(body.signature_key ?? '').trim()
  if (!/^[0-9a-f]{128}$/i.test(provided)) return false

  const expected = crypto
    .createHash('sha512')
    .update(String(body.order_id ?? '') + String(body.status_code ?? '') + String(body.gross_amount ?? '') + serverKey)
    .digest()
  const received = Buffer.from(provided, 'hex')
  return received.length === expected.length && crypto.timingSafeEqual(received, expected)
}

// Real Midtrans webhook (HTTP notification). Verifies signature and only then
// applies an atomic, idempotent state transition safe across multiple instances.
export async function paymentWebhook(req: Request, res: Response) {
  const body = req.body as Record<string, string>
  const { order_id } = body
  if (!order_id) return res.status(400).json({ error: 'bad_request' })
  if (!verifyPaymentSignature(body, config.midtrans.serverKey)) return res.status(403).json({ error: 'bad_signature' })

  const order = await getOrderDurable(order_id).catch(() => null)
  if (order === null) return res.status(503).json({ error: 'payment_storage_unavailable' })
  if (!order) return res.status(404).json({ error: 'order_not_found' })

  const decision = evaluatePaymentNotification(body, order)
  if (decision.action === 'reject') {
    return res.status(decision.status).json({ error: decision.error })
  }
  if (decision.action === 'fulfill') {
    const settled = await settlePaymentOrderDurable(order.id)
    if (settled.kind === 'error') return res.status(settled.status).json({ error: settled.error })
    if (settled.kind === 'not_found') return res.status(404).json({ error: 'order_not_found' })
    if (settled.kind === 'settled') notifyFulfilledOrder(settled.order)
  } else if (decision.action === 'fail') {
    const failed = await failPaymentOrderDurable(order.id)
    if (failed === 'error') return res.status(503).json({ error: 'payment_storage_unavailable' })
  }
  res.json({ ok: true })
}

export function visibleOrderStatus(order: Pick<Order, 'userId' | 'status'> | undefined, requesterUserId: string): Order['status'] | undefined {
  if (!order || order.userId !== requesterUserId) return undefined
  return order.status
}

export function orderStatus(req: Request, res: Response) {
  const user = currentUser(req)
  if (!user) return res.status(401).json({ error: 'unauthorized' })
  const status = visibleOrderStatus(getOrder(req.params.orderId), user.id)
  if (!status) return res.status(404).json({ error: 'order_not_found' })
  res.json({ status })
}

// Offline only. Compare two isolated synthetic snapshots bracketing one
// successful purchase (including concurrent retries of that same intent).
// Exclude unrelated writes, audit rotation and other purchases in this window.
// Never log snapshots, user identifiers, purchase IDs or raw validation errors.
import { isDeepStrictEqual as equal } from 'node:util'
import { decidePurchase, entitlementsFrom } from '../../server/src/domains/payments/subscriptions.ts'

type Row = Record<string, unknown>
type Snapshot = {
  wallets: Record<string, number>
  settings: Record<string, Row>
  txs: Row[]
  audit?: Row[]
  subscriptionReceipts?: Record<string, Row>
}
type Intent = {
  userId: string
  purchaseId: string
  plan: 'plus' | 'pro'
  tokenToIdr: number
  // Trusted fixture clock used by settleSubscription, never inferred from receipt.
  now: Date
}

export function reconcileSubscription(before: Snapshot, after: Snapshot, intent: Intent): string[] {
  try {
    const { userId, purchaseId, plan, tokenToIdr, now } = intent
    const key = JSON.stringify([userId, purchaseId])
    if (!userId || !/^[A-Za-z0-9_-]{16,96}$/.test(purchaseId) ||
        !Number.isFinite(now.getTime()) || !Object.hasOwn(before.wallets, userId) ||
        !Number.isSafeInteger(before.wallets[userId])) return ['invalid_input']
    const existing = before.subscriptionReceipts ?? {}
    if (Object.hasOwn(existing, key) ||
        before.txs.some(t => t.userId === userId && t.ref === purchaseId) ||
        before.audit?.some(a => a.userId === userId && a.action === 'subscription.purchase' &&
          String(a.target).endsWith(' · ' + purchaseId))) return ['prior_intent']

    const settings = before.settings[userId] ?? {}
    const balancePnc = before.wallets[userId]
    const decision = decidePurchase({ plan, tokenToIdr, balancePnc, settings, now })
    if (!decision.ok) return ['purchase_disallowed']
    const { pricePnc, newExpiry: expires } = decision
    const balance = balancePnc - pricePnc
    const updated = { ...settings, [decision.plan.settingKey]: expires }
    const receipt = { ok: true, plan, purchaseId, expires, ...entitlementsFrom(updated, now), balance }
    const failures: string[] = []
    if (!equal(after.wallets, { ...before.wallets, [userId]: balance })) failures.push('wallet')
    if (!equal(after.settings, { ...before.settings, [userId]: updated })) failures.push('entitlement')
    if (!equal(after.subscriptionReceipts, { ...existing, [key]: receipt })) failures.push('receipt')

    // Both canonical writers prepend. No dropped, reordered or duplicate history.
    const [tx, ...older] = after.txs
    if (!tx || !equal(older, before.txs) || tx.userId !== userId || tx.ref !== purchaseId ||
        tx.amountPnc !== -pricePnc || tx.type !== 'purchase' || !fresh(tx, before.txs)) failures.push('debit')
    const [event, ...history] = after.audit ?? []
    if (!event || !equal(history, before.audit ?? []) || event.userId !== userId ||
        event.action !== 'subscription.purchase' || !fresh(event, history) ||
        event.target !== [plan, pricePnc, expires, purchaseId].join(' · ')) failures.push('audit')
    return failures
  } catch {
    return ['invalid_input']
  }
}

function fresh(row: Row, history: Row[]) {
  return typeof row.id === 'string' && row.id.length > 0 && !history.some(old => old.id === row.id)
}

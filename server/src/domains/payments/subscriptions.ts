// Plus / Pro subscriptions — the one paid path for the two consumer plans that
// Pricing.tsx and the landing page already advertise.
//
// Before this module the "Subscribe" buttons granted the plan in the browser
// only: no money was collected, the wallet showed "(paid)" and the server
// silently dropped the entitlement because `longevitySubExpires` /
// `chronicSubExpires` are server-owned settings (store.ts
// SERVER_OWNED_SETTING_KEYS). Revenue was therefore impossible on this path.
//
// The repair reuses what already settles real money today instead of adding a
// new monetization system: the PanaceaToken (PNC) wallet, which is funded by a
// manual bank transfer that the owner approves (POST /api/wallet/topups/decide)
// or by the existing Midtrans order flow. A plan is bought by debiting the
// wallet server-side and writing the server-owned expiry. No new merchant.
//
// Pure functions here (no I/O, `now` injected) so they are testable offline.

export type PlanId = 'plus' | 'pro'

export interface SubscriptionPlan {
  id: PlanId
  name: string
  priceIdr: number
  days: number
  /** Server-owned settings key that stores this plan's expiry (ISO string). */
  settingKey: 'longevitySubExpires' | 'chronicSubExpires'
}

/** Prices mirror src/pages/finance/Pricing.tsx and the landing PricingSection. */
export const SUBSCRIPTION_PLANS: Readonly<Record<PlanId, SubscriptionPlan>> = Object.freeze({
  plus: { id: 'plus', name: 'Plus', priceIdr: 49_000, days: 30, settingKey: 'longevitySubExpires' },
  pro: { id: 'pro', name: 'Pro', priceIdr: 199_000, days: 30, settingKey: 'chronicSubExpires' },
})

export function isPlanId(value: unknown): value is PlanId {
  return value === 'plus' || value === 'pro'
}

/** Price in PNC for a plan; undefined when the IDR price does not divide into whole tokens. */
export function planPricePnc(plan: SubscriptionPlan, tokenToIdr: number): number | undefined {
  if (!Number.isFinite(tokenToIdr) || tokenToIdr <= 0) return undefined
  const pnc = plan.priceIdr / tokenToIdr
  return Number.isSafeInteger(pnc) && pnc > 0 ? pnc : undefined
}

function parseTime(iso: unknown): number | undefined {
  if (typeof iso !== 'string' || !iso) return undefined
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : undefined
}

/**
 * New expiry after buying `days` more. A renewal before the current period ends
 * extends from that end (the customer never loses paid days); a lapsed or
 * missing period starts from `now`.
 */
export function extendExpiry(currentIso: unknown, now: Date, days: number): string {
  const current = parseTime(currentIso)
  const base = current !== undefined && current > now.getTime() ? current : now.getTime()
  return new Date(base + days * 86_400_000).toISOString()
}

export interface Entitlements {
  plus: { active: boolean; expires: string | null }
  pro: { active: boolean; expires: string | null; lifetime: boolean }
  /** The highest active plan; Pro includes everything in Plus. */
  tier: 'free' | 'plus' | 'pro'
}

/** Entitlements from the server-owned settings blob. Pro (or chronic lifetime) implies Plus. */
export function entitlementsFrom(settings: Record<string, unknown>, now: Date): Entitlements {
  const t = now.getTime()
  const plusExp = parseTime(settings.longevitySubExpires)
  const proExp = parseTime(settings.chronicSubExpires)
  const lifetime = settings.chronicLifetime === true
  const proActive = lifetime || (proExp !== undefined && proExp > t)
  const plusActive = proActive || (plusExp !== undefined && plusExp > t)
  return {
    plus: { active: plusActive, expires: plusExp !== undefined ? new Date(plusExp).toISOString() : null },
    pro: { active: proActive, expires: proExp !== undefined ? new Date(proExp).toISOString() : null, lifetime },
    tier: proActive ? 'pro' : plusActive ? 'plus' : 'free',
  }
}

export type PurchaseDecision =
  | { ok: true; plan: SubscriptionPlan; pricePnc: number; newExpiry: string }
  | { ok: false; status: 400 | 402 | 409 | 500; error: 'subscription_settings_full' | 'pro_already_covers_plus' | 'unknown_plan' | 'insufficient_balance' | 'lifetime_already_covers_pro' | 'price_misconfigured'; pricePnc?: number; balance?: number }

/**
 * Decide a wallet-funded purchase. Never mutates: the caller debits and writes
 * the expiry only on `ok: true`, so a refusal changes nothing.
 */
export function decidePurchase(input: {
  plan: unknown
  balancePnc: number
  tokenToIdr: number
  settings: Record<string, unknown>
  now: Date
}): PurchaseDecision {
  if (!isPlanId(input.plan)) return { ok: false, status: 400, error: 'unknown_plan' }
  const plan = SUBSCRIPTION_PLANS[input.plan]
  const pricePnc = planPricePnc(plan, input.tokenToIdr)
  if (pricePnc === undefined) return { ok: false, status: 500, error: 'price_misconfigured' }
  // A lifetime chronic account already has Pro for life; charging it monthly would be taking money for nothing.
  if (plan.id === 'pro' && input.settings.chronicLifetime === true) {
    return { ok: false, status: 409, error: 'lifetime_already_covers_pro' }
  }
  // Do not sell overlapping access. A downgrade can be purchased after Pro expires.
  if (plan.id === 'plus' && entitlementsFrom(input.settings, input.now).pro.active) {
    return { ok: false, status: 409, error: 'pro_already_covers_plus' }
  }
  if (!(input.balancePnc >= pricePnc)) {
    return { ok: false, status: 402, error: 'insufficient_balance', pricePnc, balance: input.balancePnc }
  }
  const newExpiry = extendExpiry(input.settings[plan.settingKey], input.now, plan.days)
  // Match saveSettings before the route calls credit(). The wallet and
  // settings are separate writes. This guard cannot guarantee durability.
  if (JSON.stringify({ ...input.settings, [plan.settingKey]: newExpiry }).length > 256 * 1024) {
    return { ok: false, status: 409, error: 'subscription_settings_full' }
  }
  return { ok: true, plan, pricePnc, newExpiry }
}

// Explicit clicks only. Keep the same identifier across reloads and uncertain
// network outcomes. Web Locks prevents overlapping clicks across tabs.
export async function purchaseIntent<T>(
  accountId: string, plan: 'plus' | 'pro',
  send: (id: string) => Promise<{ purchaseId: string; ok: boolean; plan: string }>,
  readCurrent: () => Promise<T>,
): Promise<T> {
  const key = 'panacea:pnc:intent:' + accountId
  if (!navigator.locks) throw new Error('purchase_lock_unavailable')
  return navigator.locks.request(key, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('purchase_in_progress')
    const prior = localStorage.getItem(key)
    const id = prior === null ? crypto.randomUUID() : prior.slice(plan.length + 1)
    if (prior !== null && prior !== plan + ':' + id) throw new Error('purchase_pending')
    localStorage.setItem(key, plan + ':' + id)
    try {
      const receipt = await send(id)
      if (!receipt.ok || receipt.purchaseId !== id || receipt.plan !== plan) throw new Error('unconfirmed_purchase')
      // A replay may predate later purchases. Never apply its historical balance.
      const latest = await readCurrent()
      localStorage.removeItem(key)
      return latest
    } catch (e) {
      if (prior === null && e instanceof Error &&
          /^(insufficient_balance|pro_already_covers_plus|lifetime_already_covers_pro|subscription_settings_full|atomic_subscription_storage_required)$/.test(e.message)) {
        localStorage.removeItem(key)
      }
      throw e
    }
  })
}

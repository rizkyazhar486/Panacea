// One-shot, local-only UI transfer. The question is never serialized into
// navigation state, browser storage, URLs, telemetry or inference requests.
import { allowsPersonalHealthStorageScope, matchesPersonalHealthAccount, parsePersonalHealthStorageScope } from '../kernel/personalHealthStorageScope.ts'
type AccountContext = { id?: string; loggedAt?: string; patientId?: string; role?: string }
const valid = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.trim() === x
export function askDraftScope(account: AccountContext | null | undefined, patientId: string | undefined, selfOnly = false): string | null {
  if (!account || !valid(account.id) || !valid(account.loggedAt) || !valid(account.role) || !valid(account.patientId) || !valid(patientId) || patientId === 'none') return null
  if (selfOnly && account.patientId !== patientId) return null
  return JSON.stringify([account.id, account.loggedAt, account.role, account.patientId, patientId])
}

export const ASK_SESSION_KEY = 'panaceamed.session.v1'
/** Context continuity against the existing remembered and mounted identity. Not an authorization grant. */
export function matchesAskDraftSession(scope: string | null, rawSession: string | null, now: number): boolean {
  if (!scope) return false
  try {
    const [id, loggedAt, role, subject] = JSON.parse(scope)
    const remembered = parsePersonalHealthStorageScope(rawSession, now)
    if (!matchesPersonalHealthAccount(remembered, { id, patientId: subject }) || !allowsPersonalHealthStorageScope(remembered)) return false
    const account = JSON.parse(rawSession ?? 'null')?.account
    return valid(loggedAt) && valid(role) && account?.loggedAt === loggedAt && account?.role === role
  } catch { return false }
}
export function currentAskDraftSession(scope: string | null): boolean {
  try { return matchesAskDraftSession(scope, globalThis.localStorage.getItem(ASK_SESSION_KEY), Date.now()) }
  catch { return false }
}

const TTL_MS = 120_000
export function createAskDraftBuffer(now = Date.now, makeId = () => globalThis.crypto.randomUUID()) {
  let item: { scope: string; id: string; text: string; expires: number } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  function clear() { if (timer !== undefined) clearTimeout(timer); timer = undefined; item = null }
  return {
    clear,
    discardForScope(scope: string | null) { if (item && item.scope !== scope) clear() },
    begin(scope: string | null, raw: string): string | null {
      clear()
      const text = raw.trim()
      if (!scope || !text) return null
      try {
        const id = makeId()
        if (!valid(id)) return null
        item = { scope, id, text, expires: now() + TTL_MS }
        timer = setTimeout(clear, TTL_MS)
        return id
      } catch { clear(); return null }
    },
    take(scope: string | null, id: unknown): string | null {
      const pending = item
      clear()
      if (!pending || !scope || scope !== pending.scope || id !== pending.id || now() >= pending.expires) return null
      return pending.text
    },
  }
}
export const askDraftBuffer = createAskDraftBuffer()

// Older builds wrote this obsolete key. Delete, never read or recover it.
export function removeLegacyAskDraft(): void {
  try { globalThis.sessionStorage?.removeItem('pm_chat_draft') } catch { /* storage can be unavailable */ }
}

import type { Say } from './trustPack.ts'

// Real, harmless break-in attempts against our own server. Every attempt only reads, carries no session and no
// patient data, and must be refused. No answer is never counted as safe.

export interface Attack { id: string; title: Say; path: string; token?: string; refusedWith: readonly number[] }
export type Verdict = 'blocked' | 'leaked' | 'unanswered'

const base64url = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const claims = { uid: 'attacker', exp: 4102444800 }
/** A key that claims it needs no signature, and one with a made-up signature. */
const UNSIGNED = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(claims)}.`
const FORGED = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(claims)}.${'A'.repeat(43)}`

export const ATTACKS: readonly Attack[] = [
  { id: 'records', title: { id: 'Buka rekam medis tanpa masuk', en: 'Open a medical record without signing in' }, path: '/api/clinical/records/attack-test', refusedWith: [401, 403] },
  { id: 'forged', title: { id: 'Masuk dengan kunci palsu', en: 'Get in with a forged key' }, path: '/api/clinical', token: FORGED, refusedWith: [401, 403] },
  { id: 'unsigned', title: { id: 'Masuk dengan kunci tanpa tanda tangan', en: 'Get in with an unsigned key' }, path: '/api/clinical', token: UNSIGNED, refusedWith: [401, 403] },
  { id: 'users', title: { id: 'Ambil daftar semua pengguna', en: 'Take the list of all users' }, path: '/api/owner/users', refusedWith: [401, 403] },
  { id: 'audit', title: { id: 'Baca catatan siapa membuka apa', en: 'Read the log of who opened what' }, path: '/api/audit', refusedWith: [401, 403] },
  { id: 'watch', title: { id: 'Ambil data jam tangan orang lain', en: 'Take someone else’s watch data' }, path: '/api/health-profile', refusedWith: [401, 403] },
]

export function judge(attack: Attack, status: number | null): Verdict {
  if (status === null) return 'unanswered'
  if (attack.refusedWith.includes(status)) return 'blocked'
  return status >= 200 && status < 300 ? 'leaked' : 'unanswered'
}

/** Sends one attempt for real. The signed-in person's session is never attached. */
export async function attempt(attack: Attack, origin: string, send: typeof fetch = fetch): Promise<{ verdict: Verdict; status: number | null; ms: number }> {
  const started = performance.now()
  let status: number | null = null
  try {
    const reply = await send(origin + attack.path, {
      method: 'GET', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(60_000),
      headers: attack.token ? { Authorization: `Bearer ${attack.token}` } : {},
    })
    status = reply.status
  } catch { /* stays unanswered */ }
  return { verdict: judge(attack, status), status, ms: Math.round(performance.now() - started) }
}

/** Instagram-style profile field rules, kept pure so the same checks run in the UI and in tests. */
export const NAME_MIN = 2
export const NAME_MAX = 60
export const USERNAME_MIN = 3
export const USERNAME_MAX = 30

export type FieldResult = { readonly ok: true; readonly value: string } | { readonly ok: false; readonly reason: string }

const len = (s: string): number => [...s].length

/** Display name: any script, control characters removed, whitespace collapsed, 2-60 characters. */
export function sanitizeDisplayName(raw: unknown): FieldResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'Enter your name.' }
  const value = raw.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
  if (len(value) < NAME_MIN) return { ok: false, reason: `Name must be at least ${NAME_MIN} characters.` }
  if (len(value) > NAME_MAX) return { ok: false, reason: `Name can be at most ${NAME_MAX} characters.` }
  return { ok: true, value }
}

/** Username: optional leading @, lowercased; letters, digits, "." and "_"; 3-30; no leading/trailing/double ".". */
export function sanitizeUsername(raw: unknown): FieldResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'Enter a username.' }
  const value = raw.trim().replace(/^@+/, '').toLowerCase()
  if (value.length < USERNAME_MIN) return { ok: false, reason: `Username must be at least ${USERNAME_MIN} characters.` }
  if (value.length > USERNAME_MAX) return { ok: false, reason: `Username can be at most ${USERNAME_MAX} characters.` }
  if (!/^[a-z0-9._]+$/.test(value)) return { ok: false, reason: 'Use only letters, numbers, "." and "_".' }
  if (value.startsWith('.') || value.endsWith('.') || value.includes('..')) return { ok: false, reason: 'A "." cannot start, end or repeat in a username.' }
  return { ok: true, value }
}

/** Up to two initials from a display name; "?" when there is nothing to show (never a guessed identity). */
export function initialsOf(name: string): string {
  const parts = (typeof name === 'string' ? name : '').trim().split(/\s+/).filter(Boolean)
  const out = parts.slice(0, 2).map((p) => [...p][0]).join('').toUpperCase()
  return out || '?'
}

/** Optional avatar photo URL: blank, compressed data:image/* upload, or valid http(s):// image URL. */
export function validateAvatarUrl(raw: unknown): FieldResult {
  if (typeof raw !== 'string') return { ok: true, value: '' }
  const value = raw.trim()
  if (!value) return { ok: true, value: '' }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) {
    return { ok: true, value }
  }
  if (/\s/.test(value)) return { ok: false, reason: 'Avatar URL cannot contain spaces.' }
  try {
    const parsed = new URL(value)
    const validHost = parsed.hostname.includes('.') && !parsed.hostname.includes('..') && /[a-z]{2,}$/i.test(parsed.hostname)
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && validHost) {
      return { ok: true, value: parsed.toString() }
    }
  } catch { /* fall through */ }
  return { ok: false, reason: 'Enter a valid https:// or http:// image URL (or leave blank).' }
}

/** Required sex choice ('L' | 'P' | '-'). */
export function validateSexSelection(raw: unknown): FieldResult {
  if (raw === 'L' || raw === 'P' || raw === '-') return { ok: true, value: raw }
  return { ok: false, reason: 'Select Male, Female, or Not specified.' }
}

/** Required single-line / multi-line profile text field with safe control-character stripping. */
export function validateProfileTextField(raw: unknown, label: string, min: number, max: number): FieldResult {
  if (typeof raw !== 'string') return { ok: false, reason: `${label} is required.` }
  const value = raw.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
  const count = len(value)
  if (!count) return { ok: false, reason: `${label} is required.` }
  if (count < min) return { ok: false, reason: `${label} must be at least ${min} characters.` }
  if (count > max) return { ok: false, reason: `${label} can be at most ${max} characters.` }
  return { ok: true, value }
}

/** Required website / citation link: accepts https:// URL or bare domain (e.g. panaceamed.id). */
export function validateWebsiteLink(raw: unknown): FieldResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'Website / Citation Link is required.' }
  const value = raw.trim()
  if (!value) return { ok: false, reason: 'Website / Citation Link is required.' }
  if (/\s/.test(value)) return { ok: false, reason: 'Website link cannot contain spaces.' }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) {
    return { ok: false, reason: 'Use an http:// or https:// website URL.' }
  }
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`
  try {
    const parsed = new URL(candidate)
    const parts = parsed.hostname.split('.')
    const validTld = parts.length >= 2 && parts.every((part) => part.length > 0) && /^[a-z]{2,}$/i.test(parts[parts.length - 1]!)
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && validTld) {
      return { ok: true, value }
    }
  } catch { /* fall through */ }
  return { ok: false, reason: 'Enter a valid URL or domain (e.g. https://panaceamed.id).' }
}

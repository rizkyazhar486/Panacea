// Pure, deterministic sanitizers for personal-health habit toolkits (Nutrition, Sleep, Mind).
// Every persisted value is validated on read and write so corrupt, cross-day, cross-week or
// out-of-range storage entries never poison UI state. Empty is never guessed into a fake value.

export interface DreamEntry {
  readonly t: number
  readonly text: string
}

export interface DailyChecklistRecord {
  readonly day: string
  readonly items: Record<string, boolean>
}

export interface WeeklyPlantsRecord {
  readonly week: string
  readonly list: string[]
}

export interface LifeWinEntry {
  readonly id: string
  readonly text: string
  readonly date: string
}

const WAKE_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_ENTRY_TEXT = 2000
const MAX_PLANT_LABEL = 80
const MAX_DETOX_SEC = 7 * 86_400 // 7 days upper sanity bound for a single detox session
const MAX_REACTION_MS = 60_000

export function sanitizeDailyChecklist(
  raw: unknown,
  today: string,
  allowedKeys: readonly string[]
): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const obj = raw as Record<string, unknown>
  if (obj.day !== today || !obj.items || typeof obj.items !== 'object' || Array.isArray(obj.items)) return {}
  const allowed = new Set(allowedKeys)
  const items = obj.items as Record<string, unknown>
  const out: Record<string, boolean> = {}
  for (const key of Object.keys(items)) {
    if (allowed.has(key) && items[key] === true) out[key] = true
  }
  return out
}

export function sanitizeSugarStreakStart(raw: unknown, nowMs: number): number | null {
  if (!Number.isFinite(nowMs)) return null
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null
  // Reject implausible future timestamps (allow small clock skew of 5 minutes).
  if (raw > nowMs + 300_000) return null
  return Math.trunc(raw)
}

export function sanitizeWeeklyPlants(raw: unknown, weekKey: string, maxItems = 100): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  const obj = raw as Record<string, unknown>
  if (obj.week !== weekKey || !Array.isArray(obj.list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of obj.list) {
    if (typeof item !== 'string') continue
    const clean = item.trim().toLowerCase()
    if (!clean || clean.length > MAX_PLANT_LABEL || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= maxItems) break
  }
  return out
}

export function sanitizeWakeTimeList(raw: unknown, maxItems = 14): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !WAKE_TIME_PATTERN.test(item)) continue
    out.push(item)
  }
  return out.slice(-maxItems)
}

export function sanitizeDreamEntries(raw: unknown, maxItems = 100): DreamEntry[] {
  if (!Array.isArray(raw)) return []
  const out: DreamEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const obj = item as Record<string, unknown>
    if (typeof obj.t !== 'number' || !Number.isFinite(obj.t) || obj.t <= 0) continue
    if (typeof obj.text !== 'string') continue
    const text = obj.text.trim()
    if (!text || text.length > MAX_ENTRY_TEXT) continue
    out.push({ t: Math.trunc(obj.t), text })
    if (out.length >= maxItems) break
  }
  return out
}

export function sanitizeReactionBestMs(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > MAX_REACTION_MS) return null
  return Math.round(raw)
}

export function sanitizeStringList(raw: unknown, maxItems = 50): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const clean = item.trim()
    if (!clean || clean.length > 300) continue
    out.push(clean)
    if (out.length >= maxItems) break
  }
  return out
}

export function sanitizeDetoxSessions(raw: unknown, maxItems = 10): number[] {
  if (!Array.isArray(raw)) return []
  const out: number[] = []
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0 || item > MAX_DETOX_SEC) continue
    out.push(Math.trunc(item))
  }
  return out.slice(-maxItems)
}

export function sanitizeDayList(raw: unknown, maxItems = 400): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !DAY_KEY_PATTERN.test(item) || seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (out.length >= maxItems) break
  }
  return out
}

export function sanitizeLifeScores(
  raw: unknown,
  allowedIds: readonly string[]
): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const out: Record<string, number> = {}
  for (const id of allowedIds) {
    const value = obj[id]
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    out[id] = Math.min(10, Math.max(0, value))
  }
  return out
}

export function sanitizeWinEntries(raw: unknown, maxItems = 30): LifeWinEntry[] {
  if (!Array.isArray(raw)) return []
  const out: LifeWinEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const obj = item as Record<string, unknown>
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue
    if (typeof obj.text !== 'string') continue
    const text = obj.text.trim().slice(0, 120)
    if (!text) continue
    if (typeof obj.date !== 'string' || !DAY_KEY_PATTERN.test(obj.date)) continue
    out.push({ id: obj.id, text, date: obj.date })
  }
  return out.slice(-maxItems)
}

export function sanitizeNonNegativeCounter(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0
  return Math.floor(raw)
}

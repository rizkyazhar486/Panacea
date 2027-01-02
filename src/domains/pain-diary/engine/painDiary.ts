// A diary of where it hurts, one entry per place per day, kept on this device.
// It repeats only what the person tapped: no diagnosis, no score, no advice.

export const PAIN = ['mild', 'medium', 'bad'] as const
export const ONSET = ['sudden', 'slow'] as const
export type Pain = (typeof PAIN)[number]
export type Onset = (typeof ONSET)[number]
export interface PainEntry { day: string; region: string; side?: 'right' | 'left'; pain: Pain | 'none'; onset?: Onset }
/** Region of the single entry that says "nothing hurt today". An empty day stays unknown, never pain-free. */
export const WELL = 'well'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_ENTRIES = 400

const isEntry = (value: unknown): value is PainEntry => {
  const e = value as PainEntry
  return !!e && typeof e === 'object' && DAY.test(e.day) && typeof e.region === 'string' && (e.region === WELL ? e.pain === 'none' : PAIN.includes(e.pain as Pain))
    && (e.side === undefined || e.side === 'right' || e.side === 'left') && (e.onset === undefined || ONSET.includes(e.onset))
}

/** null means the saved diary is unreadable, so a caller must not overwrite it. */
export function parseDiary(raw: string | null): PainEntry[] | null {
  if (raw === null) return []
  try {
    const list: unknown = JSON.parse(raw)
    return Array.isArray(list) && list.every(isEntry) ? list : null
  } catch { return null }
}

export const samePlace = (a: Pick<PainEntry, 'region' | 'side'>, b: Pick<PainEntry, 'region' | 'side'>) => a.region === b.region && a.side === b.side

/** The latest answer for a place on a day replaces the earlier one; "nothing hurt" and a pain never share a day. */
export function addEntry(diary: readonly PainEntry[], entry: PainEntry): PainEntry[] {
  const replaces = (e: PainEntry) => samePlace(e, entry) || e.region === WELL || entry.region === WELL
  return [...diary.filter((e) => e.day !== entry.day || !replaces(e)), entry]
    .sort((a, b) => a.day.localeCompare(b.day)).slice(-MAX_ENTRIES)
}

export const daysOf = (diary: readonly PainEntry[]): string[] => [...new Set(diary.map((e) => e.day))].sort()

/** Newest days first, and whole days only, so the text stays small enough for one scannable code. */
export function storyForDoctor(diary: readonly PainEntry[], words: { title: string; place: (e: PainEntry) => string; pain: Record<Pain | 'none', string>; onset: Record<Onset, string>; end: string }, limit = 520): string {
  const lines = daysOf(diary).reverse().map((day) => `${day}: ${diary.filter((e) => e.day === day).map((e) => [words.place(e), words.pain[e.pain], e.onset && words.onset[e.onset]].filter(Boolean).join(', ')).join('; ')}`)
  let text = words.title
  for (const line of lines) {
    if (new TextEncoder().encode(`${text}\n${line}\n${words.end}`).length > limit) break
    text += `\n${line}`
  }
  return `${text}\n${words.end}`
}

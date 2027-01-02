// The only place that reads or writes the diary. One key per account, so a shared phone does not mix two people.
import { DAY_TAGS, type DayTag } from '../engine/bodyDetective'
import { addEntry, parseDiary, type PainEntry } from '../engine/painDiary'

export type DayNotes = Record<string, DayTag[]>

const keyFor = (owner: string) => `panacea.painDiary.v1:${owner}`
const notesKey = (owner: string) => `panacea.dayNotes.v1:${owner}`

export function readDiary(owner: string): PainEntry[] {
  try { return parseDiary(localStorage.getItem(keyFor(owner))) ?? [] } catch { return [] }
}

/** The saved diary, or null when the device refused or the old diary is unreadable (nothing is overwritten). */
export function saveEntry(owner: string, entry: PainEntry): PainEntry[] | null {
  try {
    const before = parseDiary(localStorage.getItem(keyFor(owner)))
    if (!before) return null
    const after = addEntry(before, entry)
    localStorage.setItem(keyFor(owner), JSON.stringify(after))
    return after
  } catch { return null }
}

export function clearDiary(owner: string): boolean {
  try { localStorage.removeItem(keyFor(owner)); localStorage.removeItem(notesKey(owner)); return true } catch { return false }
}

function parseNotes(raw: string | null): DayNotes | null {
  if (raw === null) return {}
  try {
    const all: unknown = JSON.parse(raw)
    if (!all || typeof all !== 'object' || Array.isArray(all)) return null
    return Object.values(all).every((tags) => Array.isArray(tags) && tags.every((tag) => DAY_TAGS.includes(tag))) ? all as DayNotes : null
  } catch { return null }
}

export function readNotes(owner: string): DayNotes {
  try { return parseNotes(localStorage.getItem(notesKey(owner))) ?? {} } catch { return {} }
}

/** Adds the tag to the day, or takes it off again. null when the device refused or the old notes are unreadable. */
export function toggleNote(owner: string, day: string, tag: DayTag): DayNotes | null {
  try {
    const notes = parseNotes(localStorage.getItem(notesKey(owner)))
    if (!notes) return null
    const before = notes[day] ?? []
    const after = { ...notes, [day]: before.includes(tag) ? before.filter((one) => one !== tag) : [...before, tag] }
    localStorage.setItem(notesKey(owner), JSON.stringify(after))
    return after
  } catch { return null }
}
